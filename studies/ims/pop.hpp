// Population sizing and linkage from lifetime overlap. Shared by studies/ims, studies/overlap-linkage and
// studies/confirm-ims-overlap.
//   - GomPop / GaPop: one GOMEA / GA population that runs one generation at a time. They copy gomea() of
//     src/gomea.hpp (without PX-peak) and ga() of src/ea.hpp (random keys only) step for step; the selftest checks
//     that a single population of size 32 gives the same best order, peak and step count as the originals.
//   - Population schemes: fixed size; restart on stall; interleaved multistart (IMS: Harik & Lobo 1999, as used for
//     GOMEA by Bosman et al. 2016): sizes p0, 2 p0, 4 p0, ...; population i+1 runs one generation per c generations of
//     population i; a population dies when a larger one has a better mean peak, when its best has not improved for
//     `stall` generations, or when all its orders are identical.
//   - Linkage sources for GOMEA, among them hypothesis 3 of the design doc: groups from lifetime overlap.
#pragma once
#include "../permutations/perm.hpp"
#include <memory>

// ---------------------------------------------------------------- linkage sources
// U single ops; S graph distance; L learned (pGOMEA); O size product over unordered pairs (static);
// Op share of sampled random orders in which both tensors are live at the peak step; Opu the same over unordered
// pairs only; Od the same as Opu, measured in the current population each generation. Added after the mechanism check
// (studies/overlap-linkage, res/mech.csv): Su graph distance over unordered pairs only; Un 1 for every unordered pair
// (the mask alone, ties broken at random by UPGMA). R* = the same tree with op labels permuted (size-matched random control).
enum class Link { U, S, RS, L, R, O, RO, Op, ROp, Opu, ROpu, Od, ROd, Su, RSu, Un, RUn };
inline const char* link_name(Link k) {
    static const char* n[] = {"U", "S", "RS", "L", "R", "O", "RO", "Op", "ROp", "Opu", "ROpu", "Od", "ROd", "Su", "RSu", "Un", "RUn"};
    return n[int(k)];
}
inline bool link_random(Link k) {
    return k == Link::RS || k == Link::R || k == Link::RO || k == Link::ROp || k == Link::ROpu || k == Link::ROd || k == Link::RSu || k == Link::RUn;
}
inline bool link_dynamic(Link k) { return k == Link::L || k == Link::R || k == Link::Od || k == Link::ROd; }

using CharMat = std::vector<std::vector<char>>;
inline CharMat comparable_pairs(const Graph& g) {  // [i][j] = 1 if one is an ancestor of the other
    std::vector<Bits> anc = ancestor_bits(g);
    CharMat c(size_t(g.n), std::vector<char>(size_t(g.n), 0));
    for (int i = 0; i < g.n; ++i)
        for (int j = 0; j < g.n; ++j) c[size_t(i)][size_t(j)] = i != j && (has_bit(anc[size_t(j)], i) || has_bit(anc[size_t(i)], j));
    return c;
}
// O: unordered pairs only, weight size(i) * size(j), scaled to a maximum of 1.
inline Matrix sim_overlap_static(const Graph& g, const CharMat& cmp) {
    size_t n = size_t(g.n);
    Matrix s(n, std::vector<double>(n, 0.0));
    double mx = 0;
    for (size_t i = 0; i < n; ++i)
        for (size_t j = 0; j < n; ++j)
            if (i != j && !cmp[i][j]) { s[i][j] = double(g.size[i]) * double(g.size[j]); mx = std::max(mx, s[i][j]); }
    if (mx > 0) for (auto& r : s) for (double& x : r) x /= mx;
    return s;
}
// Su (structural = true): graph-distance similarity with comparable pairs set to 0; Un: 1 for every unordered pair.
inline Matrix sim_unordered(const Graph& g, const CharMat& cmp, bool structural) {
    Matrix s = structural ? dependency_structural(g) : Matrix(size_t(g.n), std::vector<double>(size_t(g.n), 1.0));
    for (size_t i = 0; i < s.size(); ++i)
        for (size_t j = 0; j < s.size(); ++j) if (i == j || cmp[i][j]) s[i][j] = 0;
    return s;
}
// Tensors live during step t of `order` (as in simulate: produced at or before t, and freed after a step >= t,
// graph outputs never freed). Their sizes add up to the memory of step t.
inline std::vector<int> live_at(const Graph& g, const std::vector<int>& order, const std::vector<int>& pos, int t) {
    std::vector<int> live;
    for (int s = 0; s <= t; ++s) {
        int v = order[size_t(s)];
        int last = g.succ[size_t(v)].empty() ? g.n : 0;
        for (int w : g.succ[size_t(v)]) last = std::max(last, pos[size_t(w)]);
        if (last >= t) live.push_back(v);
    }
    return live;
}
// Peak co-residence: per order, every pair live together at a peak step gets 1 / (number of peak steps); averaged
// over the orders. cmp given: comparable pairs are set to 0 (unordered pairs only).
inline Matrix sim_peak_corres(const Graph& g, const std::vector<const std::vector<int>*>& orders, const CharMat* cmp) {
    size_t n = size_t(g.n);
    Matrix s(n, std::vector<double>(n, 0.0));
    std::vector<int> pos(n), prof;
    for (const auto* o : orders) {
        for (size_t t = 0; t < n; ++t) pos[size_t((*o)[t])] = int(t);
        int pk = simulate(g, *o, &prof);
        std::vector<int> at;
        for (size_t t = 0; t < n; ++t) if (prof[t] == pk) at.push_back(int(t));
        double w = 1.0 / double(at.size() * orders.size());
        for (int t : at) {
            std::vector<int> live = live_at(g, *o, pos, t);
            for (size_t a = 0; a < live.size(); ++a)
                for (size_t b = a + 1; b < live.size(); ++b) { s[size_t(live[a])][size_t(live[b])] += w; s[size_t(live[b])][size_t(live[a])] += w; }
        }
    }
    if (cmp) for (size_t i = 0; i < n; ++i) for (size_t j = 0; j < n; ++j) if ((*cmp)[i][j]) s[i][j] = 0;
    return s;
}

struct LinkCfg {
    Link kind = Link::U;
    int max_subset = 0;  // > 0: drop FOS subsets larger than this (truncated tree; singletons always stay)
    int samples = 64;    // random orders for Op / Opu, scored through Eval (charged)
};
inline std::vector<std::vector<int>> truncate_fos(std::vector<std::vector<int>> fos, int max_subset) {
    if (max_subset > 0) fos.erase(std::remove_if(fos.begin(), fos.end(), [&](const std::vector<int>& f) { return int(f.size()) > max_subset; }), fos.end());
    return fos;
}
// Per run: the comparable-pair matrix and the static FOS (built once, shared by every population of the run).
struct LinkCtx {
    LinkCfg cfg;
    CharMat cmp;
    std::vector<std::vector<int>> fixed;
    bool built = false;
};
inline void link_build_static(LinkCtx& lk, Eval& e, Rng& rng, const Graph& g) {
    if (lk.built) return;
    lk.built = true;
    const Link k = lk.cfg.kind;
    if (k == Link::O || k == Link::RO || k == Link::Opu || k == Link::ROpu || k == Link::Od || k == Link::ROd || k == Link::Su || k == Link::RSu ||
        k == Link::Un || k == Link::RUn)
        lk.cmp = comparable_pairs(g);
    if (k == Link::U) { for (int v = 0; v < g.n; ++v) lk.fixed.push_back({v}); return; }
    Matrix sim;
    if (k == Link::S || k == Link::RS) sim = dependency_structural(g);
    else if (k == Link::O || k == Link::RO) sim = sim_overlap_static(g, lk.cmp);
    else if (k == Link::Su || k == Link::RSu || k == Link::Un || k == Link::RUn) sim = sim_unordered(g, lk.cmp, k == Link::Su || k == Link::RSu);
    else if (k == Link::Op || k == Link::ROp || k == Link::Opu || k == Link::ROpu) {
        std::vector<std::vector<int>> sample;
        for (int s = 0; s < lk.cfg.samples && !e.done(); ++s) { sample.push_back(random_order(g, rng)); e.ev(sample.back()); }
        std::vector<const std::vector<int>*> ptr;
        for (const auto& o : sample) ptr.push_back(&o);
        sim = sim_peak_corres(g, ptr, (k == Link::Opu || k == Link::ROpu) ? &lk.cmp : nullptr);
    } else return;  // dynamic sources build their FOS per generation
    lk.fixed = upgma_fos(sim, rng);
    if (link_random(k)) lk.fixed = permute_labels(lk.fixed, g.n, rng);
    lk.fixed = truncate_fos(lk.fixed, lk.cfg.max_subset);
}
inline std::vector<std::vector<int>> link_dynamic_fos(LinkCtx& lk, Rng& rng, const Graph& g, const std::vector<const std::vector<int>*>& orders) {
    const Link k = lk.cfg.kind;
    std::vector<std::vector<int>> fos = upgma_fos(k == Link::L || k == Link::R ? dependency_learned(g, orders) : sim_peak_corres(g, orders, &lk.cmp), rng);
    if (link_random(k)) fos = permute_labels(fos, g.n, rng);
    return truncate_fos(fos, lk.cfg.max_subset);
}

// ---------------------------------------------------------------- one GOMEA population (gomea() without PX-peak)
struct GomCfg { int lns_k = 0; bool lns_peak = false; bool seeded = false; };
struct GomPop {
    Eval* e = nullptr;
    const Instance* in = nullptr;
    GomCfg cfg;
    LinkCtx* lk = nullptr;
    std::vector<Ind> P;
    std::vector<std::vector<double>> K;
    std::vector<std::vector<int>> fos;
    i64 gens = 0, trials = 0, noops = 0, accepts = 0;
    LnsStats lns;
    Fit best_fit;
    int stall = 0;

    // Same order of random draws as gomea(): the population first, then the static FOS.
    void init(Eval& e_, Rng& rng, const Instance& in_, int size, const GomCfg& c, LinkCtx& lk_) {
        e = &e_; in = &in_; cfg = c; lk = &lk_;
        const Graph& g = in->g;
        for (int i = 0; i < size; ++i) {
            Ind x;
            x.order = cfg.seeded && i == 0 ? in->ref_order : random_order(g, rng);
            x.fit = e->ev(x.order, &x.prof);
            if (x.fit.peak == INT_MAX) break;
            P.push_back(std::move(x));
        }
        link_build_static(*lk, *e, rng, g);
        fos = lk->fixed;
        for (const Ind& x : P) K.push_back(encode(g, x.order));
        if (!P.empty()) best_fit = std::min_element(P.begin(), P.end(), better)->fit;
    }
    bool ok() const { return P.size() >= 2; }
    bool trial(size_t i, size_t d, const std::vector<int>& subset, bool strict_only) {
        const Graph& g = in->g;
        if (e->steps + g.n > e->budget) { e->charge(g.n); return false; }
        std::vector<double> key = K[i];
        for (int v : subset) key[size_t(v)] = K[d][size_t(v)];
        Ind c;
        c.order = decode_keys(g, key);
        ++trials;
        if (c.order == P[i].order) { ++noops; e->charge(g.n); return false; }
        c.fit = e->ev(c.order, &c.prof);
        if (c.fit.peak == INT_MAX) return false;
        int cmp = cmp_fit(c.fit, P[i].fit);
        if (cmp < 0 || (cmp == 0 && !strict_only)) { P[i] = std::move(c); K[i] = encode(g, P[i].order); ++accepts; }
        return cmp < 0;
    }
    void generation(Rng& rng) {
        const Graph& g = in->g;
        if (link_dynamic(lk->cfg.kind)) {
            std::vector<const std::vector<int>*> orders;
            for (const Ind& x : P) orders.push_back(&x.order);
            fos = link_dynamic_fos(*lk, rng, g, orders);
        }
        i64 trials_before = trials - noops;
        for (size_t i = 0; i < P.size() && !e->done(); ++i) {
            std::vector<int> idx(fos.size());
            for (size_t k = 0; k < idx.size(); ++k) idx[k] = int(k);
            rng.shuffle(idx);
            bool improved = false;
            for (int k : idx) {
                if (e->done()) break;
                size_t d = rng.below(uint32_t(P.size() - 1));
                if (d >= i) ++d;
                improved = trial(i, d, fos[size_t(k)], false) || improved;
            }
            size_t best = size_t(std::min_element(P.begin(), P.end(), better) - P.begin());
            if (!improved && best != i && better(P[best], P[i]))
                for (int k : idx) if (e->done() || trial(i, best, fos[size_t(k)], true)) break;
        }
        if (cfg.lns_k > 0 && !e->done()) {
            size_t best = size_t(std::min_element(P.begin(), P.end(), better) - P.begin());
            if (lns_step(*e, rng, P[best].order, P[best].prof, P[best].fit, cfg.lns_k, cfg.lns_peak, &lns)) K[best] = encode(g, P[best].order);
        }
        if (trials - noops == trials_before && !e->done()) {
            size_t worst = size_t(std::max_element(P.begin(), P.end(), better) - P.begin());
            Ind x;
            x.order = random_order(g, rng);
            x.fit = e->ev(x.order, &x.prof);
            if (x.fit.peak != INT_MAX && !better(P[worst], x)) { P[worst] = std::move(x); K[worst] = encode(g, P[worst].order); }
        }
        ++gens;
        track();
    }
    void track() {
        const Fit& b = std::min_element(P.begin(), P.end(), better)->fit;
        if (cmp_fit(b, best_fit) < 0) { best_fit = b; stall = 0; } else ++stall;
    }
    double mean_peak() const { double s = 0; for (const Ind& x : P) s += x.fit.peak; return s / double(P.size()); }
    bool identical() const { for (const Ind& x : P) if (x.order != P[0].order) return false; return true; }
    void release() { P.clear(); P.shrink_to_fit(); K.clear(); K.shrink_to_fit(); }
};

// ---------------------------------------------------------------- one GA population (ga() with random keys)
struct GaPop {
    Eval* e = nullptr;
    const Instance* in = nullptr;
    GaConfig cfg;
    int size = 0;
    std::vector<Ind> P;
    i64 gens = 0;
    LnsStats lns;
    Fit best_fit;
    int stall = 0;

    void init(Eval& e_, Rng& rng, const Instance& in_, int size_, const GaConfig& c) {
        e = &e_; in = &in_; cfg = c; size = size_;
        CHECK(cfg.variant == Variant::KeysUniform);
        const Graph& g = in->g;
        for (int i = 0; i < size; ++i) {
            Ind x;
            x.order = cfg.seeded && i == 0 ? in->ref_order : random_order(g, rng);
            x.keys = encode(g, x.order);
            x.fit = e->ev(x.order, &x.prof);
            if (x.fit.peak == INT_MAX) break;
            P.push_back(std::move(x));
        }
        if (!P.empty()) best_fit = std::min_element(P.begin(), P.end(), better)->fit;
    }
    bool ok() const { return !P.empty(); }
    void generation(Rng& rng) {
        const Graph& g = in->g;
        auto tournament = [&]() -> const Ind& {
            const Ind& a = P[rng.below(uint32_t(P.size()))];
            const Ind& b = P[rng.below(uint32_t(P.size()))];
            return better(b, a) ? b : a;
        };
        std::vector<Ind> kids;
        bool scored = false;
        for (int c = 0; c < size && !e->done(); ++c) {
            const Ind& a = tournament();
            const Ind& b = tournament();
            Ind x;
            bool mutated = rng.real() < cfg.pm;
            x.keys.resize(size_t(g.n));
            for (size_t v = 0; v < x.keys.size(); ++v) x.keys[v] = rng.below(2) ? a.keys[v] : b.keys[v];
            if (mutated) x.keys[rng.below(uint32_t(g.n))] = rng.real();
            x.order = decode_keys(g, x.keys);
            auto same = [&](const Ind& y) { return y.order == x.order; };
            if (std::any_of(P.begin(), P.end(), same) || std::any_of(kids.begin(), kids.end(), same)) {
                if (cfg.charge_dups) e->charge(g.n);
                continue;
            }
            x.fit = e->ev(x.order, &x.prof);
            if (x.fit.peak == INT_MAX) break;
            scored = true;
            kids.push_back(std::move(x));
        }
        if (!scored && !e->done()) {
            Ind x;
            x.order = random_order(g, rng);
            x.keys = encode(g, x.order);
            x.fit = e->ev(x.order, &x.prof);
            if (x.fit.peak != INT_MAX) kids.push_back(std::move(x));
        }
        kids.insert(kids.end(), std::make_move_iterator(P.begin()), std::make_move_iterator(P.end()));
        std::stable_sort(kids.begin(), kids.end(), better);
        if (int(kids.size()) > size) kids.resize(size_t(size));
        P = std::move(kids);
        if (cfg.lns_k > 0 && !e->done())
            if (lns_step(*e, rng, P[0].order, P[0].prof, P[0].fit, cfg.lns_k, cfg.lns_peak, &lns)) P[0].keys = encode(g, P[0].order);
        ++gens;
        const Fit& b = P[0].fit;
        if (cmp_fit(b, best_fit) < 0) { best_fit = b; stall = 0; } else ++stall;
    }
    double mean_peak() const { double s = 0; for (const Ind& x : P) s += x.fit.peak; return s / double(P.size()); }
    bool identical() const { for (const Ind& x : P) if (x.order != P[0].order) return false; return true; }
    void release() { P.clear(); P.shrink_to_fit(); }
};

// ---------------------------------------------------------------- population schemes
enum class Scheme { Fixed, Restart, Ims };
struct SchemeCfg {
    Scheme kind = Scheme::Fixed;
    int size = 32;     // Fixed / Restart: population size; Ims: base size p0
    int c = 4;         // Ims: generations of population i per generation of population i + 1
    int stall = 10;    // Restart / Ims: generations without a better best before a population dies (0 = never)
    int max_pops = 12; // Ims: at most this many sizes p0 .. p0 * 2^(max_pops - 1); then the scheme starts over
};
// make(size) -> std::unique_ptr<Pop>, already initialised. Reports generations (all populations), pops, max_pop.
template <class Pop, class Make>
inline void run_scheme(Eval& e, Rng& rng, const SchemeCfg& sc, Make make) {
    i64 gens = 0, pops = 0;
    int max_pop = 0;
    auto dead = [&](const Pop& p) { return !p.ok() || (sc.stall > 0 && p.stall >= sc.stall) || p.identical(); };
    if (sc.kind == Scheme::Fixed) {
        std::unique_ptr<Pop> p = make(sc.size);
        ++pops; max_pop = int(p->P.size());
        while (!e.done() && p->ok()) { p->generation(rng); ++gens; }
    } else if (sc.kind == Scheme::Restart) {
        while (!e.done()) {
            std::unique_ptr<Pop> p = make(sc.size);
            ++pops; max_pop = std::max(max_pop, int(p->P.size()));
            if (!p->ok()) break;
            while (!e.done() && !dead(*p)) { p->generation(rng); ++gens; }
        }
    } else {
        std::vector<std::unique_ptr<Pop>> P;
        std::vector<i64> cnt;
        std::vector<char> alive;
        std::function<void(size_t)> tick = [&](size_t i) {
            if (e.done() || int(i) >= sc.max_pops) return;
            if (i == P.size()) {
                P.push_back(make(sc.size << i));
                cnt.push_back(0);
                alive.push_back(P.back()->ok());
                ++pops; max_pop = std::max(max_pop, int(P.back()->P.size()));
                if (!alive.back()) P.back()->release();
            }
            if (!alive[i]) { tick(i + 1); return; }
            P[i]->generation(rng);
            ++gens; ++cnt[i];
            if (dead(*P[i])) { alive[i] = 0; P[i]->release(); }
            else
                for (size_t j = 0; j < i; ++j)
                    if (alive[j] && P[i]->mean_peak() < P[j]->mean_peak()) { alive[j] = 0; P[j]->release(); }
            if (cnt[i] % sc.c == 0) tick(i + 1);
        };
        while (!e.done()) {
            i64 before = gens;
            tick(0);
            if (gens == before && !e.done()) { P.clear(); cnt.clear(); alive.clear(); }  // every size used up: start over
        }
    }
    report("generations", double(gens));
    report("pops", double(pops));
    report("max_pop", double(max_pop));
}

// ---------------------------------------------------------------- configs
inline Cfg gom_cfg(const std::string& name, const LinkCfg& lc, const GomCfg& gc, const SchemeCfg& sc, FitMode m = FitMode::PeakSum) {
    return {name, std::string("gom") + link_name(lc.kind), m == FitMode::PeakSum ? "sum" : m == FitMode::Lexi ? "lexi" : "peak",
            gc.lns_k ? "wr" : "w0", gc.seeded ? "s6" : "s0", m, [lc, gc, sc](Eval& e, Rng& r, const Instance& in) {
                LinkCtx lk;
                lk.cfg = lc;
                run_scheme<GomPop>(e, r, sc, [&](int size) {
                    auto p = std::make_unique<GomPop>();
                    p->init(e, r, in, size, gc, lk);
                    return p;
                });
            }};
}
inline Cfg ga_cfg(const std::string& name, const GaConfig& gc, const SchemeCfg& sc, FitMode m = FitMode::PeakSum) {
    return {name, "ga", m == FitMode::PeakSum ? "sum" : "peak", gc.lns_k ? "wr" : "w0", gc.seeded ? "s6" : "s0", m,
            [gc, sc](Eval& e, Rng& r, const Instance& in) {
                run_scheme<GaPop>(e, r, sc, [&](int size) {
                    auto p = std::make_unique<GaPop>();
                    p->init(e, r, in, size, gc);
                    return p;
                });
            }};
}
inline GaConfig ga_keys(bool window, bool seeded) {
    GaConfig c;
    c.variant = Variant::KeysUniform; c.pop = 32; c.lns_k = window ? 10 : 0; c.lns_peak = false; c.seeded = seeded; c.charge_dups = true;
    return c;
}
inline GomCfg gom_ctx(bool window, bool seeded) { GomCfg c; c.lns_k = window ? 10 : 0; c.lns_peak = false; c.seeded = seeded; return c; }
inline SchemeCfg fixed(int size) { SchemeCfg s; s.kind = Scheme::Fixed; s.size = size; return s; }
inline SchemeCfg restart(int size, int stall) { SchemeCfg s; s.kind = Scheme::Restart; s.size = size; s.stall = stall; return s; }
inline SchemeCfg ims(int p0 = 8, int c = 4, int stall = 10) { SchemeCfg s; s.kind = Scheme::Ims; s.size = p0; s.c = c; s.stall = stall; return s; }

// ---------------------------------------------------------------- selftest helpers
// A single population of size 32 must reproduce gomea() / ga(): same best order, peak and steps.
inline void check_reproduces_src(const GInst& G) {
    const Instance& in0 = G.in;
    Instance in = in0;
    in.ref_order = G.best6;
    const struct { Link l; Fos f; } links[] = {{Link::U, Fos::Univariate}, {Link::S, Fos::Structural}, {Link::RS, Fos::RandomStruct},
                                              {Link::L, Fos::Learned}, {Link::R, Fos::RandomLearned}};
    for (bool ctx : {false, true})
        for (const auto& L : links)
            for (uint64_t seed : {1u, 2u}) {
                i64 budget = i64(150) * in.g.n * in.g.n;
                GomeaConfig oc; oc.pop = 32; oc.fos = L.f; oc.lns_k = ctx ? 10 : 0; oc.lns_peak = false; oc.seeded = ctx;
                Eval ea(in.g, FitMode::PeakSum, budget);
                Rng ra(seed);
                gomea(ea, ra, in, oc);
                LinkCfg lc; lc.kind = L.l;
                Cfg c = gom_cfg("x", lc, gom_ctx(ctx, ctx), fixed(32));
                Eval eb(in.g, FitMode::PeakSum, budget);
                Rng rb(seed);
                c.run(eb, rb, in);
                CHECK(ea.best == eb.best && ea.steps == eb.steps && ea.best_order == eb.best_order);
            }
    for (bool ctx : {false, true})
        for (bool dups : {false, true})
            for (uint64_t seed : {1u, 2u}) {
                i64 budget = i64(150) * in.g.n * in.g.n;
                GaConfig gc = ga_keys(ctx, ctx);
                gc.charge_dups = dups;
                Eval ea(in.g, FitMode::PeakSum, budget);
                Rng ra(seed);
                ga(ea, ra, in, gc);
                Cfg c = ga_cfg("x", gc, fixed(32));
                Eval eb(in.g, FitMode::PeakSum, budget);
                Rng rb(seed);
                c.run(eb, rb, in);
                CHECK(ea.best == eb.best && ea.steps == eb.steps && ea.best_order == eb.best_order);
            }
}
// live_at must add up to the simulated memory of every step.
inline void check_live_at(const Graph& g, Rng& rng) {
    for (int r = 0; r < 5; ++r) {
        std::vector<int> o = random_order(g, rng), prof, pos(size_t(g.n));
        simulate(g, o, &prof);
        for (int t = 0; t < g.n; ++t) pos[size_t(o[size_t(t)])] = t;
        for (int t = 0; t < g.n; ++t) {
            int s = 0;
            for (int v : live_at(g, o, pos, t)) s += g.size[size_t(v)];
            CHECK(s == prof[size_t(t)]);
        }
    }
}
