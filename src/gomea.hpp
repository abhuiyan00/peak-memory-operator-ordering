// C4: linkage-aware gene-pool optimal mixing (GOMEA family) on implicit, always re-encoded random keys.
// The question it must answer honestly: do groups taken from the graph, or learned from the population, beat
// groups of the same sizes filled at random? (Guijt et al. 2022 found random often as good on real permutation problems.)
#pragma once
#include "ea.hpp"
#include <cmath>

using Matrix = std::vector<std::vector<double>>;

// Structural similarity 1 / (1 + hop distance in the undirected graph): producer-consumer pairs are strongest,
// because a tensor lives exactly from its producer to its last consumer.
inline Matrix dependency_structural(const Graph& g) {
    size_t n = size_t(g.n);
    Matrix s(n, std::vector<double>(n, 0.0));
    for (size_t src = 0; src < n; ++src) {
        std::vector<int> dist(n, -1), queue{int(src)};
        dist[src] = 0;
        for (size_t h = 0; h < queue.size(); ++h) {
            size_t v = size_t(queue[h]);
            for (const auto* nb : {&g.pred[v], &g.succ[v]})
                for (int w : *nb) if (dist[size_t(w)] < 0) { dist[size_t(w)] = dist[v] + 1; queue.push_back(w); }
        }
        for (size_t v = 0; v < n; ++v) if (v != src && dist[v] > 0) s[src][v] = 1.0 / (1.0 + dist[v]);
    }
    return s;
}
// pGOMEA learned dependency: (1 - entropy of "i before j") * (1 - mean squared distance of the keys), eqs. 1-3 of
// Bosman, Luong, Thierens (GECCO 2016), checked against the paper on 2026-11-17. Deviation: the keys are the normalised
// positions (deterministic re-encoding), not freshly sampled random keys as in the paper's re-encoding operator.
inline Matrix dependency_learned(const Graph& g, const std::vector<const std::vector<int>*>& orders) {
    size_t n = size_t(g.n), N = orders.size();
    std::vector<std::vector<double>> pos(N, std::vector<double>(n));
    for (size_t k = 0; k < N; ++k)
        for (size_t t = 0; t < n; ++t) pos[k][size_t((*orders[k])[t])] = n > 1 ? double(t) / double(n - 1) : 0.0;
    Matrix s(n, std::vector<double>(n, 0.0));
    for (size_t i = 0; i < n; ++i)
        for (size_t j = i + 1; j < n; ++j) {
            double before = 0, sq = 0;
            for (size_t k = 0; k < N; ++k) { before += pos[k][i] < pos[k][j]; double d = pos[k][i] - pos[k][j]; sq += d * d; }
            double p = before / double(N), h = 0;
            if (p > 0 && p < 1) h = -(p * std::log2(p) + (1 - p) * std::log2(1 - p));  // 0 log 0 = 0: never NaN
            s[i][j] = s[j][i] = std::clamp((1.0 - h) * (1.0 - sq / double(N)), 0.0, 1.0);
        }
    return s;
}

// Linkage tree (UPGMA, average linkage) as a family of subsets: all singletons, then every merge except the root.
// Ties are frequent (ops in a fixed relative order all score alike), so they are broken at random, never by index.
inline std::vector<std::vector<int>> upgma_fos(const Matrix& sim, Rng& rng) {
    size_t n = sim.size();
    std::vector<std::vector<int>> fos, cluster;
    for (size_t i = 0; i < n; ++i) { fos.push_back({int(i)}); cluster.push_back({int(i)}); }
    Matrix s = sim;
    std::vector<char> alive(n, 1);
    for (size_t merges = 0; merges + 1 < n; ++merges) {
        double best = -1;
        size_t bi = 0, bj = 0;
        uint32_t ties = 0;
        for (size_t i = 0; i < n; ++i)
            for (size_t j = i + 1; j < n; ++j) {
                if (!alive[i] || !alive[j]) continue;
                if (s[i][j] > best) { best = s[i][j]; bi = i; bj = j; ties = 1; }
                else if (s[i][j] == best && rng.below(++ties) == 0) { bi = i; bj = j; }  // reservoir: uniform among ties
            }
        double wi = double(cluster[bi].size()), wj = double(cluster[bj].size());
        for (size_t k = 0; k < n; ++k)
            if (alive[k] && k != bi && k != bj) s[bi][k] = s[k][bi] = (wi * s[bi][k] + wj * s[bj][k]) / (wi + wj);
        cluster[bi].insert(cluster[bi].end(), cluster[bj].begin(), cluster[bj].end());
        alive[bj] = 0;
        if (merges + 2 < n) fos.push_back(cluster[bi]);  // the last merge is the root: everything, useless for mixing
    }
    return fos;
}
// Size-matched random control: same tree shape and subset sizes, op labels permuted, so the contents mean nothing.
inline std::vector<std::vector<int>> permute_labels(const std::vector<std::vector<int>>& fos, int n, Rng& rng) {
    std::vector<int> perm(static_cast<size_t>(n));
    for (int i = 0; i < n; ++i) perm[size_t(i)] = i;
    rng.shuffle(perm);
    std::vector<std::vector<int>> out = fos;
    for (auto& f : out) for (int& v : f) v = perm[size_t(v)];
    return out;
}

enum class Fos { Univariate, Structural, Learned, RandomStruct, RandomLearned };
struct GomeaConfig {
    int pop = 32;
    Fos fos = Fos::Learned;
    int lns_k = 0;         // C3 on the best individual once per generation
    bool lns_peak = true;
    bool px = false;       // C2: after each generation every individual is stitched with a random mate
    bool seeded = false;
};

// Individuals are orders; an op's key is its position in the order (pGOMEA's re-encoding, applied always).
// Mixing a subset = give those ops the donor's positions and decode. A trial that decodes to the same order is
// counted as a no-op but still charged. shortcut: forced improvement is simplified (no stall counter): an individual
// that did not strictly improve repeats the pass with the best individual as donor and stops at the first gain.
inline std::vector<Ind> gomea(Eval& e, Rng& rng, const Instance& in, const GomeaConfig& cfg) {
    const Graph& g = in.g;
    size_t n = size_t(g.n);
    Zobrist zb(g);
    std::vector<Ind> P;
    for (int i = 0; i < cfg.pop; ++i) {
        Ind x;
        x.order = cfg.seeded && i == 0 ? in.ref_order : random_order(g, rng);
        x.fit = e.ev(x.order, &x.prof);
        if (x.fit.peak == INT_MAX) break;
        P.push_back(std::move(x));
    }
    std::vector<std::vector<int>> fos, structural;
    if (cfg.fos == Fos::Univariate) for (size_t v = 0; v < n; ++v) fos.push_back({int(v)});
    if (cfg.fos == Fos::Structural || cfg.fos == Fos::RandomStruct) {
        structural = upgma_fos(dependency_structural(g), rng);
        fos = cfg.fos == Fos::Structural ? structural : permute_labels(structural, g.n, rng);
    }
    i64 gens = 0, trials = 0, noops = 0, accepts = 0, px_tried = 0, px_kept = 0, improvements = 0, lns_improvements = 0;
    LnsStats lns;
    std::vector<std::vector<double>> K;  // K[i] = keys of P[i] (its positions), refreshed whenever P[i] changes
    for (const Ind& x : P) K.push_back(encode(g, x.order));
    // Receiver P[i] takes the donor's keys on `subset`. Returns true if it strictly improved.
    // Every trial costs one evaluation, also a no-op: building the candidate is the same work as building any other.
    auto trial = [&](size_t i, size_t d, const std::vector<int>& subset, bool strict_only) {
        if (e.steps + g.n > e.budget) { e.charge(g.n); return false; }
        std::vector<double> key = K[i];
        for (int v : subset) key[size_t(v)] = K[d][size_t(v)];
        Ind c;
        c.order = decode_keys(g, key);
        ++trials;
        if (c.order == P[i].order) { ++noops; e.charge(g.n); return false; }
        int before = e.best;
        c.fit = e.ev(c.order, &c.prof);
        if (c.fit.peak == INT_MAX) return false;
        improvements += e.best < before;
        int cmp = cmp_fit(c.fit, P[i].fit);
        if (cmp < 0 || (cmp == 0 && !strict_only)) { P[i] = std::move(c); K[i] = encode(g, P[i].order); ++accepts; }
        return cmp < 0;
    };
    while (!e.done() && P.size() >= 2) {
        if (cfg.fos == Fos::Learned || cfg.fos == Fos::RandomLearned) {
            std::vector<const std::vector<int>*> orders;
            for (const Ind& x : P) orders.push_back(&x.order);
            fos = upgma_fos(dependency_learned(g, orders), rng);
            if (cfg.fos == Fos::RandomLearned) fos = permute_labels(fos, g.n, rng);
        }
        i64 trials_before = trials - noops;
        for (size_t i = 0; i < P.size() && !e.done(); ++i) {
            std::vector<int> idx(fos.size());
            for (size_t k = 0; k < idx.size(); ++k) idx[k] = int(k);
            rng.shuffle(idx);
            bool improved = false;
            for (int k : idx) {
                if (e.done()) break;
                size_t d = rng.below(uint32_t(P.size() - 1));
                if (d >= i) ++d;  // a donor other than the receiver
                improved = trial(i, d, fos[size_t(k)], false) || improved;
            }
            size_t best = size_t(std::min_element(P.begin(), P.end(), better) - P.begin());
            if (!improved && best != i && better(P[best], P[i]))
                for (int k : idx) if (e.done() || trial(i, best, fos[size_t(k)], true)) break;
        }
        if (cfg.px && !e.done())
            for (size_t i = 0; i < P.size() && !e.done(); ++i) {
                size_t d = rng.below(uint32_t(P.size() - 1));
                if (d >= i) ++d;
                PxResult r = px2(g, zb, P[i].order, P[i].prof, P[d].order, P[d].prof);
                if (r.peak >= P[i].fit.peak) continue;  // known from the profiles without any evaluation: no gain for this individual
                ++px_tried;
                Ind c;
                c.order = std::move(r.child);
                int before = e.best;
                c.fit = e.ev(c.order, &c.prof);
                if (c.fit.peak == INT_MAX) break;
                improvements += e.best < before;
                if (better(c, P[i])) { P[i] = std::move(c); K[i] = encode(g, P[i].order); ++px_kept; }
            }
        if (cfg.lns_k > 0 && !e.done()) {
            size_t best = size_t(std::min_element(P.begin(), P.end(), better) - P.begin());
            int before = e.best;
            if (lns_step(e, rng, P[best].order, P[best].prof, P[best].fit, cfg.lns_k, cfg.lns_peak, &lns)) K[best] = encode(g, P[best].order);
            improvements += e.best < before;
            lns_improvements += e.best < before;
        }
        if (trials - noops == trials_before && !e.done()) {  // a whole generation of no-ops (converged, or one legal order): restart the worst
            size_t worst = size_t(std::max_element(P.begin(), P.end(), better) - P.begin());
            Ind x;
            x.order = random_order(g, rng);
            x.fit = e.ev(x.order, &x.prof);
            if (x.fit.peak != INT_MAX && !better(P[worst], x)) { P[worst] = std::move(x); K[worst] = encode(g, P[worst].order); }
        }
        ++gens;
    }
    std::stable_sort(P.begin(), P.end(), better);
    report("generations", double(gens));
    report("fos_size", double(fos.size()));
    report("gom_trials", double(trials));
    report("gom_noop_share", trials ? double(noops) / double(trials) : 0.0);
    report("gom_accept_share", trials > noops ? double(accepts) / double(trials - noops) : 0.0);
    if (cfg.px) { report("px_tried", double(px_tried)); report("px_kept", double(px_kept)); }
    if (cfg.lns_k > 0) {
        report("lns_calls", double(lns.calls));
        report("lns_gains", double(lns.gains));
        report("lns_dp_steps", double(lns.dp_steps));
        report("lns_share_of_improvements", improvements ? double(lns_improvements) / double(improvements) : 0.0);
    }
    return P;
}
inline Method make_gomea(const std::string& name, GomeaConfig cfg, FitMode mode = FitMode::Peak) {
    return {name, mode, [cfg](Eval& e, Rng& r, const Instance& in) { gomea(e, r, in, cfg); }};
}

// Empirical linkage for a max-type objective (exploratory, not budgeted). The classic additive pair test is
// degenerate here: a max is non-additive even for unrelated ops. Direction-flip test instead, with leximax fitness:
// ops i and j are linked in a background order x if moving i helps / hurts differently once j has been moved,
// i.e. cmp(f(x_i), f(x)) != cmp(f(x_ij), f(x_j)). Entry = share of backgrounds with a flip.
inline Matrix linkage_empirical(const Graph& g, int backgrounds, Rng& rng) {
    size_t n = size_t(g.n);
    Matrix flips(n, std::vector<double>(n, 0.0)), tested = flips;
    auto fit = [&](const std::vector<int>& o) {
        Fit f;
        std::vector<int> prof;
        f.peak = simulate(g, o, &prof);
        f.key = prof;
        std::sort(f.key.begin(), f.key.end(), std::greater<int>());
        return f;
    };
    auto moved = [&](std::vector<int> o, int op, int to) {  // empty if illegal
        int from = int(std::find(o.begin(), o.end(), op) - o.begin());
        if (!move_op(g, o, from, to)) o.clear();
        return o;
    };
    for (int b = 0; b < backgrounds; ++b) {
        std::vector<int> x = random_order(g, rng);
        if (b % 2) {  // half of the backgrounds are improved orders: linkage near good solutions is what a search would feel
            Fit fx = fit(x);
            for (int it = 0; it < 10 * g.n; ++it) {
                std::vector<int> c = x;
                if (!random_insertion(g, c, rng)) continue;
                Fit fc = fit(c);
                if (cmp_fit(fc, fx) <= 0) { x = c; fx = fc; }
            }
        }
        Fit fx = fit(x);
        std::vector<int> target(n, -1);  // one random legal alternative position per op
        std::vector<Fit> f_single(n);
        for (size_t v = 0; v < n; ++v)
            for (int tries = 0; tries < 20 && target[v] < 0; ++tries) {
                int to = int(rng.below(uint32_t(g.n)));
                std::vector<int> xi = moved(x, int(v), to);
                if (!xi.empty()) { target[v] = to; f_single[v] = fit(xi); }
            }
        for (size_t i = 0; i < n; ++i)
            for (size_t j = i + 1; j < n; ++j) {
                if (target[i] < 0 || target[j] < 0) continue;
                std::vector<int> xij = moved(moved(x, int(j), target[j]), int(i), target[i]);
                if (xij.empty()) continue;
                tested[i][j] += 1;
                flips[i][j] += cmp_fit(f_single[i], fx) != cmp_fit(fit(xij), f_single[j]);
            }
    }
    for (size_t i = 0; i < n; ++i)
        for (size_t j = i + 1; j < n; ++j) flips[i][j] = flips[j][i] = tested[i][j] > 0 ? flips[i][j] / tested[i][j] : 0.0;
    return flips;
}
