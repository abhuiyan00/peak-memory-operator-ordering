// Search methods: moves, budget-matched baselines, BRKGA, and ONE GA skeleton in which only the encoding and
// the crossover change (so differences between variants are differences between those, nothing else).
#pragma once
#include "experiments.hpp"
#include "hybrid.hpp"

struct Ind {
    std::vector<int> order, prof;  // prof and fit always belong to order
    Fit fit;
    std::vector<double> keys;      // only for key-encoded methods; decode_keys(keys) == order
};
inline bool better(const Ind& a, const Ind& b) { return cmp_fit(a.fit, b.fit) < 0; }

// ---------------------------------------------------------------- moves
// Take the op at position `from` and insert it at position `to`. Only the ops it jumps over can object.
// Returns false and leaves the order untouched if the result would be illegal (or from == to).
inline bool move_op(const Graph& g, std::vector<int>& o, int from, int to) {
    if (from == to) return false;
    int v = o[size_t(from)];
    if (to > from) {  // v moves later: it must not be an input of anything it jumps over
        for (int t = from + 1; t <= to; ++t) {
            const auto& p = g.pred[size_t(o[size_t(t)])];
            if (std::binary_search(p.begin(), p.end(), v)) return false;
        }
        std::rotate(o.begin() + from, o.begin() + from + 1, o.begin() + to + 1);
    } else {          // v moves earlier: nothing it jumps over may be one of its inputs
        const auto& p = g.pred[size_t(v)];
        for (int t = to; t < from; ++t)
            if (std::binary_search(p.begin(), p.end(), o[size_t(t)])) return false;
        std::rotate(o.begin() + to, o.begin() + from, o.begin() + from + 1);
    }
    return true;
}
// One random legal insertion (a few tries; false if none was found, e.g. on a chain).
inline bool random_insertion(const Graph& g, std::vector<int>& o, Rng& rng) {
    for (int tries = 0; tries < 20; ++tries)
        if (move_op(g, o, int(rng.below(uint32_t(g.n))), int(rng.below(uint32_t(g.n))))) return true;
    return false;
}

// Uniform precedence-preserving crossover (Bierwirth et al. 1996): repeatedly take, from a parent chosen by coin
// flip, that parent's first op not yet taken. Always legal.
inline std::vector<int> ppx(const Graph& g, const std::vector<int>& a, const std::vector<int>& b, Rng& rng) {
    std::vector<char> taken(size_t(g.n), 0);
    std::vector<int> child;
    child.reserve(size_t(g.n));
    size_t ia = 0, ib = 0;
    while (int(child.size()) < g.n) {
        const std::vector<int>& p = rng.below(2) ? a : b;
        size_t& i = &p == &a ? ia : ib;
        while (taken[size_t(p[i])]) ++i;
        taken[size_t(p[i])] = 1;
        child.push_back(p[i]);
    }
    return child;
}

// ---------------------------------------------------------------- baselines without a population
inline void random_search(Eval& e, Rng& rng, const Instance& in) {
    while (!e.done()) e.ev(random_order(in.g, rng));
}
inline void greedy_multistart(Eval& e, Rng& rng, const Instance& in) {  // list scheduler with random tie-breaks
    while (!e.done()) e.ev(order_greedy(in.g, true, &rng));
}
// Width-limited DP over done sets, widths 1, 2, 4, ... The DP work is charged before a result is used.
inline void beam_search(Eval& e, Rng&, const Instance& in) {
    std::vector<int> ops = order_stock(in.g);
    std::vector<char> none(size_t(in.g.n), 0);
    for (int width = 1; in.g.n <= 256 && !e.done(); width *= 2) {  // shortcut: the DP's Mask holds 256 ops; larger graphs get the heuristic order
        IdealDP dp;
        dp.build(in.g, none, ops, INT_MAX, 4000000, width);
        bool affordable = e.steps + dp.steps + in.g.n <= e.budget;
        e.charge(dp.steps);
        if (!affordable || !dp.complete) break;  // work spent, result not usable
        e.ev(dp.best_order());
        if (dp.max_layer < width) break;          // nothing was cut off: this was the exact DP
        if (width > (1 << 28)) break;
    }
    if (e.best == INT_MAX) { e.steps = 0; e.ev(in.ref_order); e.charge(e.budget); }  // budget below one beam pass: fall back to the heuristic order
}
// Restarted local search with random proposals. accept_equal lets it drift along plateaus.
// shortcut: restart after 10 n proposals without strict improvement, not tuned.
inline void local_search(Eval& e, Rng& rng, const Instance& in, bool insertion, bool accept_equal) {
    const Graph& g = in.g;
    while (!e.done()) {
        Ind cur;
        cur.order = random_order(g, rng);
        cur.fit = e.ev(cur.order, &cur.prof);
        if (cur.fit.peak == INT_MAX) break;
        for (int stale = 0; stale < 10 * g.n && !e.done(); ++stale) {
            int from = int(rng.below(uint32_t(g.n)));
            int to = insertion ? int(rng.below(uint32_t(g.n))) : from + (rng.below(2) ? 1 : -1);
            if (to < 0 || to >= g.n) continue;
            Ind cand;
            cand.order = cur.order;
            if (!move_op(g, cand.order, from, to)) continue;
            cand.fit = e.ev(cand.order, &cand.prof);
            if (cand.fit.peak == INT_MAX) break;
            int c = cmp_fit(cand.fit, cur.fit);
            if (c < 0) stale = -1;
            if (c < 0 || (c == 0 && accept_equal)) cur = std::move(cand);
        }
    }
}
// C3 without any EA: start from the best heuristic order and repeat the exact window step. When a step changes
// nothing, one random insertion that does not worsen the fitness moves the order along the plateau.
inline void lns_only(Eval& e, Rng& rng, const Instance& in, int k, bool peak_window) {
    Ind cur;
    cur.order = in.ref_order;
    cur.fit = e.ev(cur.order, &cur.prof);
    LnsStats st;
    while (!e.done() && cur.fit.peak != INT_MAX) {
        if (lns_step(e, rng, cur.order, cur.prof, cur.fit, k, peak_window, &st)) continue;
        Ind cand;
        cand.order = cur.order;
        if (!random_insertion(in.g, cand.order, rng)) { e.charge(1); continue; }
        cand.fit = e.ev(cand.order, &cand.prof);
        if (cand.fit.peak != INT_MAX && cmp_fit(cand.fit, cur.fit) <= 0) cur = std::move(cand);
    }
    report("lns_calls", double(st.calls));
    report("lns_gains", double(st.gains));
    report("lns_dp_steps", double(st.dp_steps));
}

// ---------------------------------------------------------------- BRKGA (external baseline)
// Biased random-key GA with the priority decoder: the encoding REGAL (ICLR 2020) used for this problem. REGAL's
// baseline "BRKGA 5K" runs 5,000 evaluations with "default hyperparameters consistent with Goncalves & Resende (2011)"
// (checked in the REGAL text, 2026-11-17); the numbers are not printed there. Elite 20 %, mutants 15 %, elite-key
// probability 0.7 are inside the Goncalves-Resende ranges as recalled - check their Table before citing the values.
inline std::vector<Ind> brkga(Eval& e, Rng& rng, const Instance& in, int pop, bool seeded) {
    const Graph& g = in.g;
    auto make = [&](std::vector<double> keys, Ind& out) {
        out.keys = std::move(keys);
        out.order = decode_keys(g, out.keys);
        out.fit = e.ev(out.order, &out.prof);
        return out.fit.peak != INT_MAX;
    };
    auto random_keys = [&]() { std::vector<double> k(size_t(g.n)); for (double& x : k) x = rng.real(); return k; };
    std::vector<Ind> P;
    for (int i = 0; i < pop; ++i) {
        Ind x;
        if (!make(seeded && i == 0 ? encode(g, in.ref_order) : random_keys(), x)) break;
        P.push_back(std::move(x));
    }
    int elite = std::max(1, pop / 5), mutants = std::max(1, pop * 15 / 100), gens = 0;
    while (!e.done() && int(P.size()) == pop) {
        std::stable_sort(P.begin(), P.end(), better);
        std::vector<Ind> next(P.begin(), P.begin() + elite);
        for (int i = elite; i < pop && !e.done(); ++i) {
            std::vector<double> k;
            if (i >= pop - mutants) k = random_keys();
            else {
                const Ind& a = P[rng.below(uint32_t(elite))];
                const Ind& b = P[size_t(elite) + rng.below(uint32_t(pop - elite))];
                k.resize(size_t(g.n));
                for (size_t v = 0; v < k.size(); ++v) k[v] = rng.real() < 0.7 ? a.keys[v] : b.keys[v];
            }
            Ind x;
            if (!make(std::move(k), x)) break;
            next.push_back(std::move(x));
        }
        for (size_t i = next.size(); i < size_t(pop); ++i) next.push_back(P[i]);  // budget ended mid-generation: keep the old ones
        P = std::move(next);
        ++gens;
    }
    std::stable_sort(P.begin(), P.end(), better);
    report("generations", gens);
    return P;
}

// ---------------------------------------------------------------- the GA skeleton
enum class Variant {
    KeysUniform,      // random keys + uniform crossover (REGAL-style encoding inside this skeleton)
    OrderPPX,         // orders + precedence-preserving crossover
    OrderPX,          // orders + PX-peak stitching (C2)
    OrderCopyBetter,  // control for C2: child = copy of the better parent (PX is elitist; is the gain just selection pressure?)
    OrderRandBlock,   // control for C2: same cut points, stretches chosen at random
};
struct GaConfig {
    int pop = 32;
    Variant variant = Variant::OrderPPX;
    double pm = 0.5;       // probability of one mutation after crossover (one random insertion / one resampled key)
    int lns_k = 0;         // C3: window width, 0 = off; applied to the best individual once per generation
    bool lns_peak = true;  // false = random window (control for C3)
    bool px_free = false;  // sensitivity accounting: an unmutated PX child is scored without charge
    bool seeded = false;   // put the best heuristic order into the first population
    bool charge_dups = false;  // a child equal to an order already present costs n, like a GOMEA no-op (section 6); off = the pilot's accounting
};
// Same initial sampler, binary tournament, mutation rate and (mu + lambda) truncation for every variant.
// Children equal to an order already present are dropped; on ties children outrank parents (neutral drift).
inline std::vector<Ind> ga(Eval& e, Rng& rng, const Instance& in, const GaConfig& cfg) {
    const Graph& g = in.g;
    const bool keys = cfg.variant == Variant::KeysUniform;
    Zobrist zb(g);
    std::vector<Ind> P;
    for (int i = 0; i < cfg.pop; ++i) {
        Ind x;
        x.order = cfg.seeded && i == 0 ? in.ref_order : random_order(g, rng);
        if (keys) x.keys = encode(g, x.order);
        x.fit = e.ev(x.order, &x.prof);
        if (x.fit.peak == INT_MAX) break;
        P.push_back(std::move(x));
    }
    auto tournament = [&]() -> const Ind& {
        const Ind& a = P[rng.below(uint32_t(P.size()))];
        const Ind& b = P[rng.below(uint32_t(P.size()))];
        return better(b, a) ? b : a;
    };
    i64 gens = 0, px_children = 0, px_blocks = 0, px_gains = 0, improvements = 0, lns_improvements = 0;
    LnsStats lns;
    while (!e.done() && !P.empty()) {
        std::vector<Ind> kids;
        bool scored = false;
        for (int c = 0; c < cfg.pop && !e.done(); ++c) {
            const Ind& a = tournament();
            const Ind& b = tournament();
            Ind x;
            bool mutated = rng.real() < cfg.pm;
            switch (cfg.variant) {
                case Variant::KeysUniform:
                    x.keys.resize(size_t(g.n));
                    for (size_t v = 0; v < x.keys.size(); ++v) x.keys[v] = rng.below(2) ? a.keys[v] : b.keys[v];
                    if (mutated) x.keys[rng.below(uint32_t(g.n))] = rng.real();
                    x.order = decode_keys(g, x.keys);
                    break;
                case Variant::OrderPPX: x.order = ppx(g, a.order, b.order, rng); break;
                case Variant::OrderCopyBetter: x.order = better(b, a) ? b.order : a.order; break;
                case Variant::OrderPX:
                case Variant::OrderRandBlock: {
                    PxResult r = px2(g, zb, a.order, a.prof, b.order, b.prof, cfg.variant == Variant::OrderRandBlock ? &rng : nullptr);
                    ++px_children; px_blocks += r.blocks; px_gains += r.peak < std::min(a.fit.peak, b.fit.peak);
                    x.order = std::move(r.child);
                    break;
                }
            }
            if (!keys && mutated) mutated = random_insertion(g, x.order, rng);
            auto same = [&](const Ind& y) { return y.order == x.order; };
            if (std::any_of(P.begin(), P.end(), same) || std::any_of(kids.begin(), kids.end(), same)) {
                if (cfg.charge_dups) e.charge(g.n);
                continue;
            }
            int before = e.best;
            x.fit = e.ev(x.order, &x.prof, !(cfg.px_free && cfg.variant == Variant::OrderPX && !mutated));
            if (x.fit.peak == INT_MAX) break;
            improvements += e.best < before;
            scored = true;
            kids.push_back(std::move(x));
        }
        if (!scored && !e.done()) {  // only duplicates (e.g. one legal order): score a fresh random order so the run ends
            Ind x;
            x.order = random_order(g, rng);
            if (keys) x.keys = encode(g, x.order);
            x.fit = e.ev(x.order, &x.prof);
            if (x.fit.peak != INT_MAX) kids.push_back(std::move(x));
        }
        kids.insert(kids.end(), std::make_move_iterator(P.begin()), std::make_move_iterator(P.end()));
        std::stable_sort(kids.begin(), kids.end(), better);
        if (int(kids.size()) > cfg.pop) kids.resize(size_t(cfg.pop));
        P = std::move(kids);
        if (cfg.lns_k > 0 && !e.done()) {
            int before = e.best;
            if (lns_step(e, rng, P[0].order, P[0].prof, P[0].fit, cfg.lns_k, cfg.lns_peak, &lns) && keys) P[0].keys = encode(g, P[0].order);
            improvements += e.best < before;
            lns_improvements += e.best < before;
        }
        ++gens;
    }
    std::stable_sort(P.begin(), P.end(), better);
    report("generations", double(gens));
    if (px_children) { report("px_mean_blocks", double(px_blocks) / double(px_children)); report("px_strict_gain_share", double(px_gains) / double(px_children)); }
    if (cfg.lns_k > 0) {
        report("lns_calls", double(lns.calls));
        report("lns_gains", double(lns.gains));
        report("lns_dp_steps", double(lns.dp_steps));
        report("lns_share_of_improvements", improvements ? double(lns_improvements) / double(improvements) : 0.0);
    }
    return P;
}

// ---------------------------------------------------------------- Method factories (names are what the charts key on)
inline Method make_ga(const std::string& name, GaConfig cfg, FitMode mode = FitMode::Peak) {
    return {name, mode, [cfg](Eval& e, Rng& r, const Instance& in) { ga(e, r, in, cfg); }};
}
inline Method make_brkga(const std::string& name, int pop, bool seeded = false) {
    return {name, FitMode::Peak, [pop, seeded](Eval& e, Rng& r, const Instance& in) { brkga(e, r, in, pop, seeded); }};
}
inline Method make_ls(const std::string& name, bool insertion, bool accept_equal, FitMode mode = FitMode::Peak) {
    return {name, mode, [insertion, accept_equal](Eval& e, Rng& r, const Instance& in) { local_search(e, r, in, insertion, accept_equal); }};
}
inline Method make_lns_only(const std::string& name, int k, bool peak_window) {
    return {name, FitMode::Peak, [k, peak_window](Eval& e, Rng& r, const Instance& in) { lns_only(e, r, in, k, peak_window); }};
}
