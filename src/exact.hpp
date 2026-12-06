// One dynamic program over done sets ("ideals") serves four uses: exact optimum, exact window re-solve (LNS),
// beam search (width-limited), and uniform sampling of legal orders.
// Key fact: memory of a step depends only on (done set, op), so the best order is a min-bottleneck path
// through the layered graph of done sets.
#pragma once
#include "core.hpp"
#include <unordered_map>

struct Mask {  // set of up to 256 segment-local op indices
    uint64_t w[4] = {0, 0, 0, 0};
    bool test(int i) const { return (w[i >> 6] >> (i & 63)) & 1ULL; }
    void set(int i) { w[i >> 6] |= uint64_t{1} << (i & 63); }
    bool operator==(const Mask& o) const { return w[0] == o.w[0] && w[1] == o.w[1] && w[2] == o.w[2] && w[3] == o.w[3]; }
};
struct MaskHash {
    size_t operator()(const Mask& m) const { return size_t(hash_mix(hash_mix(m.w[0], m.w[1]), hash_mix(m.w[2], m.w[3]))); }
};

struct IdealDP {
    struct State {
        Mask m;
        int live = 0;       // memory held between steps in this done set
        int best = 0;       // lowest possible "highest step so far" on a path from the start
        int parent = -1;    // index in the previous layer
        int op = -1;        // local op that led here
        double paths = 0;   // number of ways to finish from here (count_paths)
    };
    const Graph* g = nullptr;
    std::vector<int> ops, loc;                 // segment ops (global ids); global id -> local index or -1
    std::vector<char> done0;                   // ops finished before the segment starts
    std::vector<std::vector<State>> layer;     // layer[t] = done sets with t segment ops finished
    std::vector<std::unordered_map<Mask, int, MaskHash>> index;
    bool complete = false;                     // false only if the state cap stopped the search
    i64 states = 0, steps = 0;                 // steps = transitions examined = cost in step evaluations
    int max_layer = 0;

    std::vector<Mask> pmask;                   // inputs of each segment op that lie inside the segment

    bool ready(const Mask& m, int i) const {
        if (m.test(i)) return false;
        const Mask& p = pmask[size_t(i)];
        return !((p.w[0] & ~m.w[0]) | (p.w[1] & ~m.w[1]) | (p.w[2] & ~m.w[2]) | (p.w[3] & ~m.w[3]));
    }
    bool is_done(const Mask& m, int v) const { int l = loc[size_t(v)]; return l >= 0 ? m.test(l) : bool(done0[size_t(v)]); }
    // Running local op i on top of m: memory during the step, and memory held afterwards.
    void step(const State& s, int i, int& during, int& after) const {
        int v = ops[size_t(i)];
        during = s.live + g->size[size_t(v)];
        after = during;
        for (int u : g->pred[size_t(v)]) {
            bool last = true;
            for (int w : g->succ[size_t(u)]) if (w != v && !is_done(s.m, w)) { last = false; break; }
            if (last) after -= g->size[size_t(u)];
        }
    }

    // ub: steps above ub are not allowed. cap: stop after this many states. beam > 0: keep only the best `beam`
    // done sets per layer (then the result is a heuristic, not exact).
    void build(const Graph& g_, const std::vector<char>& done0_, const std::vector<int>& ops_, int ub, i64 cap, int beam) {
        g = &g_; ops = ops_; done0 = done0_;
        int k = int(ops.size());
        CHECK(k <= 256);  // Mask width
        loc.assign(size_t(g->n), -1);
        for (int i = 0; i < k; ++i) { CHECK(!done0[size_t(ops[size_t(i)])]); loc[size_t(ops[size_t(i)])] = i; }
        pmask.assign(size_t(k), Mask{});
        for (int i = 0; i < k; ++i)
            for (int u : g->pred[size_t(ops[size_t(i)])]) {
                if (loc[size_t(u)] >= 0) pmask[size_t(i)].set(loc[size_t(u)]);
                else CHECK(done0[size_t(u)]);  // an input outside the segment must already be done
            }
        layer.assign(size_t(k) + 1, {});
        index.assign(size_t(k) + 1, {});
        State s0;
        for (int u = 0; u < g->n; ++u) {
            if (!done0[size_t(u)]) continue;
            bool needed = g->succ[size_t(u)].empty();
            for (int w : g->succ[size_t(u)]) needed = needed || !done0[size_t(w)];
            if (needed) s0.live += g->size[size_t(u)];
        }
        layer[0].push_back(s0);
        index[0][s0.m] = 0;
        states = 1; steps = 0; max_layer = 1; complete = true;
        for (int t = 0; t < k; ++t) {
            auto& next = layer[size_t(t) + 1];
            auto& idx = index[size_t(t) + 1];
            for (int si = 0; si < int(layer[size_t(t)].size()); ++si) {
                const State s = layer[size_t(t)][size_t(si)];
                for (int i = 0; i < k; ++i) {
                    if (!ready(s.m, i)) continue;
                    ++steps;
                    int during, after;
                    step(s, i, during, after);
                    if (during > ub) continue;
                    State c;
                    c.m = s.m; c.m.set(i);
                    c.live = after; c.best = std::max(s.best, during); c.parent = si; c.op = i;
                    auto it = idx.find(c.m);
                    if (it == idx.end()) { idx[c.m] = int(next.size()); next.push_back(c); ++states; }
                    else if (c.best < next[size_t(it->second)].best) { c.paths = 0; next[size_t(it->second)] = c; }
                }
                if (states > cap) { complete = false; return; }
            }
            if (beam > 0 && int(next.size()) > beam) {
                std::stable_sort(next.begin(), next.end(), [](const State& a, const State& b) { return a.best != b.best ? a.best < b.best : a.live < b.live; });
                next.resize(size_t(beam));
                idx.clear();
                for (int j = 0; j < int(next.size()); ++j) idx[next[size_t(j)].m] = j;
            }
            max_layer = std::max(max_layer, int(next.size()));
            if (next.empty()) return;  // nothing fits under ub
        }
    }
    int best() const { return complete && !layer.back().empty() ? layer.back()[0].best : INT_MAX; }
    std::vector<int> best_order() const {
        std::vector<int> o;
        int si = 0;
        for (size_t t = layer.size() - 1; t > 0; --t) {
            const State& s = layer[t][size_t(si)];
            o.push_back(ops[size_t(s.op)]);
            si = s.parent;
        }
        std::reverse(o.begin(), o.end());
        return o;
    }
    // Needs a build with ub = INT_MAX and beam = 0, so that every legal order of the segment is a path.
    void count_paths() {
        CHECK(complete && !layer.back().empty());
        int k = int(ops.size());
        layer.back()[0].paths = 1;
        for (int t = k - 1; t >= 0; --t)
            for (State& s : layer[size_t(t)]) {
                s.paths = 0;
                for (int i = 0; i < k; ++i) {
                    if (!ready(s.m, i)) continue;
                    Mask c = s.m; c.set(i);
                    s.paths += layer[size_t(t) + 1][size_t(index[size_t(t) + 1].at(c))].paths;
                }
            }
    }
    double n_orders() const { return layer[0][0].paths; }
    // Uniform over all legal orders of the segment.
    std::vector<int> sample(Rng& r) const {
        int k = int(ops.size()), si = 0;
        std::vector<int> o;
        for (int t = 0; t < k; ++t) {
            const State& s = layer[size_t(t)][size_t(si)];
            double x = r.real() * s.paths;
            int pick = -1, pick_child = -1;
            for (int i = 0; i < k; ++i) {
                if (!ready(s.m, i)) continue;
                Mask c = s.m; c.set(i);
                int ci = index[size_t(t) + 1].at(c);
                pick = i; pick_child = ci;  // the last ready op also absorbs rounding
                x -= layer[size_t(t) + 1][size_t(ci)].paths;
                if (x < 0) break;
            }
            o.push_back(ops[size_t(pick)]);
            si = pick_child;
        }
        return o;
    }
};

// Ancestor sets as bit rows (any n): anc[v] has bit u set if u is a strict ancestor of v.
using Bits = std::vector<uint64_t>;
inline std::vector<Bits> ancestor_bits(const Graph& g) {
    const size_t words = size_t(g.n + 63) / 64;
    std::vector<Bits> anc(size_t(g.n), Bits(words, 0));
    for (int v = 0; v < g.n; ++v)
        for (int u : g.pred[size_t(v)]) {
            for (size_t q = 0; q < words; ++q) anc[size_t(v)][q] |= anc[size_t(u)][q];
            anc[size_t(v)][size_t(u) >> 6] |= uint64_t{1} << (u & 63);
        }
    return anc;
}
inline bool has_bit(const Bits& b, int i) { return (b[size_t(i) >> 6] >> (i & 63)) & 1ULL; }

// Prefix lengths t (in creation order) such that every legal order runs ops 0..t-1 before all others.
// At such a done set the problem splits into independent parts.
inline std::vector<int> forced_cuts(const Graph& g) {
    std::vector<Bits> anc = ancestor_bits(g);
    std::vector<int> first_missing(size_t(g.n));  // smallest id that is not an ancestor of v
    for (int v = 0; v < g.n; ++v) {
        int f = 0;
        while (f < v && has_bit(anc[size_t(v)], f)) ++f;
        first_missing[size_t(v)] = f;
    }
    std::vector<int> cuts{0};
    int suffix_min = INT_MAX;
    std::vector<char> ok(size_t(g.n) + 1, 0);
    for (int t = g.n - 1; t >= 1; --t) {
        suffix_min = std::min(suffix_min, first_missing[size_t(t)]);
        ok[size_t(t)] = suffix_min >= t;  // every op from t on has all of 0..t-1 as ancestors
    }
    for (int t = 1; t < g.n; ++t) if (ok[size_t(t)]) cuts.push_back(t);
    cuts.push_back(g.n);
    return cuts;
}

struct ExactResult {
    int opt = -1;       // INT_MAX: nothing fits under ub; -1: state cap hit
    bool exact = false;
    std::vector<int> order;
    i64 states = 0, steps = 0;
    int max_layer = 0;
};
// Exact minimum peak. ub (e.g. the best heuristic peak) prunes; use_cuts splits at forced cuts.
inline ExactResult exact_opt(const Graph& g, int ub = INT_MAX, bool use_cuts = true, i64 cap = 2000000) {
    ExactResult r;
    r.exact = true;
    r.opt = 0;
    std::vector<int> cuts = use_cuts ? forced_cuts(g) : std::vector<int>{0, g.n};
    std::vector<char> done(size_t(g.n), 0);
    for (size_t c = 0; c + 1 < cuts.size(); ++c) {
        std::vector<int> ops;
        for (int v = cuts[c]; v < cuts[c + 1]; ++v) ops.push_back(v);
        if (ops.size() > 256) { r.exact = false; r.opt = -1; r.order.clear(); return r; }  // wider than Mask: treated like the state cap
        IdealDP dp;
        dp.build(g, done, ops, ub, cap - r.states, 0);
        r.states += dp.states; r.steps += dp.steps; r.max_layer = std::max(r.max_layer, dp.max_layer);
        if (!dp.complete) { r.exact = false; r.opt = -1; r.order.clear(); return r; }
        if (dp.best() == INT_MAX) { r.opt = INT_MAX; r.order.clear(); return r; }
        r.opt = std::max(r.opt, dp.best());
        for (int v : dp.best_order()) r.order.push_back(v);
        for (int v : ops) done[size_t(v)] = 1;
    }
    return r;
}

// Re-order positions [lo, hi) of a legal order optimally, keeping the done sets at both ends fixed.
// The profile outside the window cannot change, so the overall peak never rises. steps: DP work done.
// ub: only arrangements whose window steps all stay <= ub are searched (pass the current window maximum to prune
// safely, or maximum - 1 to ask "is there something strictly better?"); if none exists the order comes back unchanged.
inline std::vector<int> solve_window(const Graph& g, const std::vector<int>& order, int lo, int hi, i64* steps = nullptr, i64 cap = 200000, int ub = INT_MAX) {
    CHECK(0 <= lo && lo < hi && hi <= g.n);
    std::vector<char> done(size_t(g.n), 0);
    for (int t = 0; t < lo; ++t) done[size_t(order[size_t(t)])] = 1;
    std::vector<int> ops(order.begin() + lo, order.begin() + hi);
    IdealDP dp;
    dp.build(g, done, ops, ub, cap, 0);
    if (steps) *steps = dp.steps;
    if (dp.best() == INT_MAX) return order;  // cap hit or nothing under ub: keep what we have
    std::vector<int> out = order, best = dp.best_order();
    std::copy(best.begin(), best.end(), out.begin() + lo);
    return out;
}

// ---------------------------------------------------------------- certified lower bounds (minimum cuts)
constexpr i64 CUT_INF = i64(1) << 50;

// Maximum flow by Dinic's algorithm. Arcs 2k (forward) and 2k + 1 (residual) form a pair.
struct MaxFlow {
    struct Arc { int to; i64 cap; };
    std::vector<Arc> arc;
    std::vector<std::vector<int>> out;
    std::vector<int> level, next;
    explicit MaxFlow(int nodes) : out(size_t(nodes)), level(size_t(nodes)), next(size_t(nodes)) {}
    int add(int a, int b, i64 cap) {
        out[size_t(a)].push_back(int(arc.size())); arc.push_back({b, cap});
        out[size_t(b)].push_back(int(arc.size())); arc.push_back({a, 0});
        return int(arc.size()) - 2;
    }
    i64 push(int v, int t, i64 f) {
        if (v == t) return f;
        for (int& i = next[size_t(v)]; i < int(out[size_t(v)].size()); ++i) {
            int id = out[size_t(v)][size_t(i)];
            Arc& a = arc[size_t(id)];
            if (a.cap <= 0 || level[size_t(a.to)] != level[size_t(v)] + 1) continue;
            i64 got = push(a.to, t, std::min(f, a.cap));
            if (got > 0) { a.cap -= got; arc[size_t(id ^ 1)].cap += got; return got; }
        }
        return 0;
    }
    i64 run(int s, int t) {
        i64 flow = 0;
        for (;;) {
            std::fill(level.begin(), level.end(), -1);
            std::vector<int> q{s};
            level[size_t(s)] = 0;
            for (size_t h = 0; h < q.size(); ++h)
                for (int id : out[size_t(q[h])]) {
                    const Arc& a = arc[size_t(id)];
                    if (a.cap > 0 && level[size_t(a.to)] < 0) { level[size_t(a.to)] = level[size_t(q[h])] + 1; q.push_back(a.to); }
                }
            if (level[size_t(t)] < 0) return flow;
            std::fill(next.begin(), next.end(), 0);
            while (i64 f = push(s, t, CUT_INF)) flow += f;
        }
    }
};

// Lowest memory held between steps over done sets X with must ⊆ X and no banned op in X. Held memory = outputs of
// done ops that a later op still reads, plus graph outputs. One minimum s-t cut ("minimum-weight closure"), source
// side = X: arc v -> v' (size v) is cut when v is done and a consumer is not (v' -> w is infinite); w -> v (infinite)
// keeps X closed under inputs; a done graph output pays v -> t (size v). must / banned set s -> v / v -> t infinite.
struct LiveCut {
    int n, s, t;
    MaxFlow f;
    std::vector<i64> cap0;
    std::vector<int> src, snk;  // per op: arc s -> v, arc v -> t
    explicit LiveCut(const Graph& g) : n(g.n), s(2 * g.n), t(2 * g.n + 1), f(2 * g.n + 2) {
        for (int v = 0; v < n; ++v) {
            f.add(v, n + v, g.size[size_t(v)]);
            for (int w : g.succ[size_t(v)]) { f.add(n + v, w, CUT_INF); f.add(w, v, CUT_INF); }
            src.push_back(f.add(s, v, 0));
            snk.push_back(f.add(v, t, g.succ[size_t(v)].empty() ? g.size[size_t(v)] : 0));
        }
        for (const auto& a : f.arc) cap0.push_back(a.cap);
    }
    i64 min_held(const std::vector<char>& must, const std::vector<char>& banned) {
        for (size_t i = 0; i < cap0.size(); ++i) f.arc[i].cap = cap0[i];
        for (int v = 0; v < n; ++v) {
            if (must[size_t(v)]) f.arc[size_t(src[size_t(v)])].cap = CUT_INF;
            if (banned[size_t(v)]) f.arc[size_t(snk[size_t(v)])].cap += CUT_INF;
        }
        i64 m = f.run(s, t);
        CHECK(m < CUT_INF);  // must and banned contradict each other: a caller bug
        return m;
    }
};

// Lower bounds on the optimum peak that need no search (Fomin, Koryabkin, Sheludko, arXiv 2610.23328):
//   cut: max over v of size(v) + least held memory over done sets with all of v's ancestors and none of its
//        descendants (the classical event-cut bound);
//   fwd: every order leaves a done set R through some ready op v, so peak >= max_R min_{v ready at R} size(v) +
//        least held(X) with ancestors(v) ⊆ X ⊆ R. Computed greedily - admit the ready op with the lowest value and
//        record the largest value seen - which is exact because the values only fall as R grows;
//   rev: the mirror image: the last op v of a done set T, X between T \ {v} and the non-descendants of v.
// cut <= fwd, cut <= rev, max(fwd, rev) <= optimum (checked by t29). Cost: n x (ready ops) minimum cuts per pass.
struct CutBounds { int cut = 0, fwd = 0, rev = 0; };
inline CutBounds cut_bounds(const Graph& g) {
    const int n = g.n;
    CutBounds b;
    if (n == 0) return b;
    LiveCut lc(g);
    std::vector<Bits> anc = ancestor_bits(g);
    std::vector<std::vector<char>> A(size_t(n), std::vector<char>(size_t(n), 0)), D = A;  // ancestors; descendants and self
    for (int v = 0; v < n; ++v) {
        D[size_t(v)][size_t(v)] = 1;
        for (int u = 0; u < n; ++u) if (has_bit(anc[size_t(v)], u)) { A[size_t(v)][size_t(u)] = 1; D[size_t(u)][size_t(v)] = 1; }
    }
    auto value = [&](int v, const std::vector<char>& must, const std::vector<char>& banned) { return int(g.size[size_t(v)] + lc.min_held(must, banned)); };
    for (int v = 0; v < n; ++v) b.cut = std::max(b.cut, value(v, A[size_t(v)], D[size_t(v)]));
    {   // forward: grow R from nothing
        std::vector<char> outside(size_t(n), 1);  // complement of R
        std::vector<int> missing(static_cast<size_t>(n)), ready;
        for (int v = 0; v < n; ++v) { missing[size_t(v)] = int(g.pred[size_t(v)].size()); if (!missing[size_t(v)]) ready.push_back(v); }
        while (!ready.empty()) {
            size_t bi = 0;
            int bv = INT_MAX;
            for (size_t i = 0; i < ready.size(); ++i) { int x = value(ready[i], A[size_t(ready[i])], outside); if (x < bv) { bv = x; bi = i; } }
            b.fwd = std::max(b.fwd, bv);
            int v = ready[bi];
            ready.erase(ready.begin() + std::ptrdiff_t(bi));
            outside[size_t(v)] = 0;
            for (int w : g.succ[size_t(v)]) if (--missing[size_t(w)] == 0) ready.push_back(w);
        }
    }
    {   // reverse: shrink T from everything
        std::vector<char> in_t(size_t(n), 1);
        std::vector<int> left(static_cast<size_t>(n)), last;  // last: ops of T that no op of T reads
        for (int v = 0; v < n; ++v) { left[size_t(v)] = int(g.succ[size_t(v)].size()); if (!left[size_t(v)]) last.push_back(v); }
        while (!last.empty()) {
            size_t bi = 0;
            int bv = INT_MAX;
            for (size_t i = 0; i < last.size(); ++i) {
                int v = last[i];
                in_t[size_t(v)] = 0;  // must = T \ {v}
                int x = value(v, in_t, D[size_t(v)]);
                in_t[size_t(v)] = 1;
                if (x < bv) { bv = x; bi = i; }
            }
            b.rev = std::max(b.rev, bv);
            int v = last[bi];
            last.erase(last.begin() + std::ptrdiff_t(bi));
            in_t[size_t(v)] = 0;
            for (int u : g.pred[size_t(v)]) if (--left[size_t(u)] == 0) last.push_back(u);
        }
    }
    return b;
}
