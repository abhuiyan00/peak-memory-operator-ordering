// Shared by every method: CHECK, random numbers, graph + generators, memory simulator,
// the single evaluation counter, key decoder, production-style heuristics, lower bound.
#pragma once
#include <algorithm>
#include <climits>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <string>
#include <utility>
#include <vector>

// Always on (assert() disappears under NDEBUG, and a silent wrong peak is the worst failure here).
#define CHECK(cond)                                                                      \
    do {                                                                                 \
        if (!(cond)) {                                                                   \
            std::fprintf(stderr, "CHECK failed: %s  (%s:%d)\n", #cond, __FILE__, __LINE__); \
            std::abort();                                                                \
        }                                                                                \
    } while (0)

using i64 = long long;

// ---------------------------------------------------------------- random numbers
// splitmix64 with own helpers: <random> distributions and std::shuffle give different results per library version.
struct Rng {
    uint64_t s;
    explicit Rng(uint64_t seed) : s(seed) {}
    uint64_t next() {
        uint64_t z = (s += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }
    uint32_t below(uint32_t k) {  // uniform in [0, k)
        CHECK(k > 0);
        return uint32_t(((next() >> 32) * uint64_t(k)) >> 32);
    }
    double real() { return double(next() >> 11) * (1.0 / 9007199254740992.0); }  // [0, 1)
    template <class T> void shuffle(std::vector<T>& v) {
        for (size_t i = v.size(); i > 1; --i) std::swap(v[i - 1], v[below(uint32_t(i))]);
    }
};
inline uint64_t hash_mix(uint64_t a, uint64_t b) { return Rng(a ^ (b + 0x9E3779B97F4A7C15ULL + (a << 6) + (a >> 2))).next(); }
inline uint64_t hash_str(const std::string& s) {  // FNV-1a; seeds come from names, so adding a method never shifts other seeds
    uint64_t h = 1469598103934665603ULL;
    for (unsigned char c : s) { h ^= c; h *= 1099511628211ULL; }
    return h;
}

// ---------------------------------------------------------------- graph
// Ops are numbered in creation order and every input has a smaller id, so 0..n-1 is a legal order (the "stock" order).
struct Graph {
    int n = 0;
    std::vector<std::string> name;
    std::vector<int> size;                     // size of the tensor each op outputs
    std::vector<std::vector<int>> pred, succ;  // producers of my inputs / consumers of my output
    int add(const std::string& nm, int sz, std::vector<int> preds) {
        std::sort(preds.begin(), preds.end());
        preds.erase(std::unique(preds.begin(), preds.end()), preds.end());  // a duplicate edge would break the consumer counters
        int v = n++;
        for (int u : preds) { CHECK(u >= 0 && u < v); succ[size_t(u)].push_back(v); }
        name.push_back(nm);
        size.push_back(sz);
        pred.push_back(std::move(preds));
        succ.emplace_back();
        return v;
    }
    uint64_t hash() const {
        uint64_t h = hash_mix(0x51ED, uint64_t(n));
        for (int v = 0; v < n; ++v) {
            h = hash_mix(h, uint64_t(size[size_t(v)]));
            for (int u : pred[size_t(v)]) h = hash_mix(h, uint64_t(u) * 1000003ULL + uint64_t(v));
        }
        return h;
    }
};

// The toy graph (the worked example of docs/experiment-design.md and the lab), written branch by branch the way model code would be.
inline Graph toy() {
    Graph g;
    int in = g.add("In", 4, {});
    int a1 = g.add("A1", 8, {in}), a2 = g.add("A2", 1, {a1});
    int b1 = g.add("B1", 6, {in}), b2 = g.add("B2", 2, {b1});
    int c1 = g.add("C1", 5, {in}), c2 = g.add("C2", 1, {c1});
    g.add("Mix", 3, {a2, b2, c2});
    return g;
}

// ---------------------------------------------------------------- generators
enum class SizeDist { Uniform, Skewed, Shapes };
inline const char* dist_name(SizeDist d) { return d == SizeDist::Uniform ? "uniform" : d == SizeDist::Skewed ? "skewed" : "shapes"; }

// frac = how deep the op sits (0 = input side, 1 = output side); only Shapes uses it.
inline int draw_size(Rng& r, SizeDist d, double frac) {
    if (d == SizeDist::Uniform) return 1 + int(r.below(9));  // 1..9
    if (d == SizeDist::Skewed) return 1 << r.below(7);       // 1, 2, 4, .., 64: a few big tensors dominate
    int stage = std::min(3, int(frac * 4.0));                // CNN-like funnel: spatial area /4 per stage, channels x2
    return (64 >> (2 * stage)) * (1 << stage) * (1 + int(r.below(2)));
}
inline std::string op_name(int v) { return "v" + std::to_string(v); }

// Test helper: any DAG, sizes 0..9, possibly several sources and sinks.
inline Graph random_dag(int n, double p, Rng& r) {
    Graph g;
    for (int i = 0; i < n; ++i) {
        std::vector<int> ps;
        for (int j = 0; j < i; ++j) if (r.real() < p) ps.push_back(j);
        g.add(op_name(i), int(r.below(10)), ps);
    }
    return g;
}

// Control family: no freedom at all.
inline Graph gen_chain(int n, SizeDist d, Rng& r) {
    CHECK(n >= 2);
    Graph g;
    for (int i = 0; i < n; ++i) g.add(op_name(i), draw_size(r, d, double(i) / double(n)), i ? std::vector<int>{i - 1} : std::vector<int>{});
    return g;
}

// One source, `branches` parallel chains, one sink: the toy graph generalised (strongly NP-hard family, Jin et al. 2023).
inline Graph gen_pumpkin(int n, int branches, SizeDist d, Rng& r) {
    CHECK(branches >= 1 && n >= branches + 2);
    Graph g;
    g.add(op_name(0), draw_size(r, d, 0.0), {});
    std::vector<int> ends;
    for (int b = 0; b < branches; ++b) {
        int len = (n - 2) / branches + (b < (n - 2) % branches ? 1 : 0), prev = 0;
        for (int i = 0; i < len; ++i) prev = g.add(op_name(g.n), draw_size(r, d, double(i + 1) / double(len + 1)), {prev});
        ends.push_back(prev);
    }
    g.add(op_name(g.n), draw_size(r, d, 1.0), ends);
    CHECK(g.n == n);
    return g;
}

// Layers of `width` ops; each op reads 1-2 ops of the previous layer, sometimes one from two layers back (skip edge).
inline Graph gen_layered(int n, int width, SizeDist d, Rng& r) {
    CHECK(width >= 1 && n >= 3);
    Graph g;
    g.add(op_name(0), draw_size(r, d, 0.0), {});
    std::vector<int> prev{0}, prev2;
    while (g.n < n - 1) {
        int w = std::min(width, n - 1 - g.n);
        std::vector<std::vector<int>> ps(size_t(w), std::vector<int>{});
        std::vector<char> used(prev.size(), 0);
        for (int i = 0; i < w; ++i) {
            int k = std::min(int(prev.size()), 1 + int(r.below(2)));
            while (int(ps[size_t(i)].size()) < k) {
                uint32_t j = r.below(uint32_t(prev.size()));
                if (std::find(ps[size_t(i)].begin(), ps[size_t(i)].end(), prev[j]) == ps[size_t(i)].end()) { ps[size_t(i)].push_back(prev[j]); used[j] = 1; }
            }
            if (!prev2.empty() && r.real() < 0.3) ps[size_t(i)].push_back(prev2[r.below(uint32_t(prev2.size()))]);
        }
        for (size_t j = 0; j < prev.size(); ++j)  // every op gets a consumer, otherwise it would stay in memory forever
            if (!used[j]) ps[r.below(uint32_t(w))].push_back(prev[j]);
        std::vector<int> cur;
        for (int i = 0; i < w; ++i) cur.push_back(g.add(op_name(g.n), draw_size(r, d, double(g.n) / double(n)), ps[size_t(i)]));
        prev2 = prev;
        prev = cur;
    }
    g.add(op_name(g.n), draw_size(r, d, 1.0), prev);
    CHECK(g.n == n);
    return g;
}

// Randomly wired network: Watts-Strogatz ring (k = 4, p = 0.75, the RandWire setting), edges directed from lower to higher id.
inline Graph gen_randwire(int n, SizeDist d, Rng& r) {
    int m = n - 2;
    CHECK(m >= 5);
    std::vector<std::vector<char>> adj(size_t(m), std::vector<char>(size_t(m), 0));
    auto link = [&](int a, int b) { adj[size_t(a)][size_t(b)] = adj[size_t(b)][size_t(a)] = 1; };
    for (int j = 1; j <= 2; ++j)
        for (int a = 0; a < m; ++a) {
            int b = (a + j) % m;
            if (r.real() < 0.75)  // rewire to a random other node (keep the ring edge if no free node is found quickly)
                for (int tries = 0; tries < 20; ++tries) {
                    int c = int(r.below(uint32_t(m)));
                    if (c != a && !adj[size_t(a)][size_t(c)]) { b = c; break; }
                }
            link(a, b);
        }
    Graph g;
    g.add(op_name(0), draw_size(r, d, 0.0), {});
    std::vector<int> open;  // interior ops without a consumer feed the sink
    for (int i = 0; i < m; ++i) {
        std::vector<int> ps;
        bool has_succ = false;
        for (int j = 0; j < m; ++j) {
            if (!adj[size_t(i)][size_t(j)]) continue;
            if (j < i) ps.push_back(j + 1); else has_succ = true;
        }
        if (ps.empty()) ps.push_back(0);
        int v = g.add(op_name(g.n), draw_size(r, d, double(i + 1) / double(n)), ps);
        if (!has_succ) open.push_back(v);
    }
    bool src_used = !g.succ[0].empty();
    CHECK(src_used);
    g.add(op_name(g.n), draw_size(r, d, 1.0), open);
    CHECK(g.n == n);
    return g;
}

// Stacked cells (NAS-style hourglass). Cells are joined through `joint` ops. joint = 1: one op consumes every cell
// output, so "cell finished" is a done set every order passes through and the graph decomposes. joint > 1: each cell
// output goes to one of several joint ops, the next cell can start early, and the decomposition disappears.
inline Graph gen_cells(int n, int cell, int joint, SizeDist d, Rng& r) {
    CHECK(cell >= 1 && joint >= 1 && n >= 3);
    Graph g;
    g.add(op_name(0), draw_size(r, d, 0.0), {});
    std::vector<int> prev{0};
    int left = n - 2;
    while (left > 0) {
        int m = std::min(cell, left);
        if (left - m > 0 && left - m < joint + 1) m = left;  // no room for joints plus another op: grow the last cell
        std::vector<std::vector<int>> ps(size_t(m), std::vector<int>{});
        std::vector<char> prev_used(prev.size(), 0), has_inner_succ(size_t(m), 0);
        for (int i = 0; i < m; ++i) {
            int pool = int(prev.size()) + i, k = std::min(pool, 1 + int(r.below(2)));
            std::vector<int> pick;
            while (int(pick.size()) < k) {
                int j = int(r.below(uint32_t(pool)));
                if (std::find(pick.begin(), pick.end(), j) == pick.end()) pick.push_back(j);
            }
            for (int j : pick) {
                if (j < int(prev.size())) { ps[size_t(i)].push_back(prev[size_t(j)]); prev_used[size_t(j)] = 1; }
                else { ps[size_t(i)].push_back(-(j - int(prev.size())) - 1); has_inner_succ[size_t(j - int(prev.size()))] = 1; }  // -(i)-1 = cell op i, id not known yet
            }
        }
        for (size_t j = 0; j < prev.size(); ++j)
            if (!prev_used[j]) ps[r.below(uint32_t(m))].push_back(prev[j]);
        std::vector<int> ids, outs;
        for (int i = 0; i < m; ++i) {
            for (int& p : ps[size_t(i)]) if (p < 0) p = ids[size_t(-p - 1)];
            ids.push_back(g.add(op_name(g.n), draw_size(r, d, double(g.n) / double(n)), ps[size_t(i)]));
        }
        for (int i = 0; i < m; ++i) if (!has_inner_succ[size_t(i)]) outs.push_back(ids[size_t(i)]);
        left -= m;
        if (left == 0) { prev = outs; break; }
        int jn = std::min(joint, int(outs.size()));
        std::vector<std::vector<int>> jp(size_t(jn), std::vector<int>{});
        for (size_t o = 0; o < outs.size(); ++o) jp[o < size_t(jn) ? o : size_t(r.below(uint32_t(jn)))].push_back(outs[o]);
        prev.clear();
        for (int j = 0; j < jn; ++j) prev.push_back(g.add(op_name(g.n), draw_size(r, d, double(g.n) / double(n)), jp[size_t(j)]));
        left -= jn;
    }
    g.add(op_name(g.n), draw_size(r, d, 1.0), prev);
    CHECK(g.n == n);
    return g;
}

// ---------------------------------------------------------------- memory simulator
// Non-aborting legality test: a permutation of all ops in which every op comes after its inputs.
inline bool is_legal(const Graph& g, const std::vector<int>& order) {
    if (int(order.size()) != g.n) return false;
    std::vector<char> done(size_t(g.n), 0);
    for (int v : order) {
        if (v < 0 || v >= g.n || done[size_t(v)]) return false;
        for (int u : g.pred[size_t(v)]) if (!done[size_t(u)]) return false;
        done[size_t(v)] = 1;
    }
    return true;
}

// profile[t] = memory in use while step t runs = tensors still needed + the new output.
// Inputs are freed after the step if it was their last consumer; graph outputs (ops without consumers) are never freed.
// Aborts on an illegal order: an illegal order would otherwise return a believable number.
inline int simulate(const Graph& g, const std::vector<int>& order, std::vector<int>* profile = nullptr) {
    CHECK(int(order.size()) == g.n);
    std::vector<int> left(size_t(g.n));
    std::vector<char> done(size_t(g.n), 0);
    for (int v = 0; v < g.n; ++v) left[size_t(v)] = int(g.succ[size_t(v)].size());
    if (profile) profile->assign(size_t(g.n), 0);
    int cur = 0, peak = 0;
    for (size_t t = 0; t < order.size(); ++t) {
        int v = order[t];
        CHECK(v >= 0 && v < g.n && !done[size_t(v)]);
        cur += g.size[size_t(v)];
        peak = std::max(peak, cur);
        if (profile) (*profile)[t] = cur;
        for (int u : g.pred[size_t(v)]) {
            CHECK(done[size_t(u)]);
            if (--left[size_t(u)] == 0) cur -= g.size[size_t(u)];
        }
        done[size_t(v)] = 1;
    }
    return peak;
}

// Every legal order (tests and the toy only: the count explodes).
inline std::vector<std::vector<int>> enumerate_orders(const Graph& g) {
    std::vector<std::vector<int>> out;
    std::vector<int> order, missing(size_t(g.n));
    for (int v = 0; v < g.n; ++v) missing[size_t(v)] = int(g.pred[size_t(v)].size());
    std::vector<char> done(size_t(g.n), 0);
    std::function<void()> rec = [&]() {
        if (int(order.size()) == g.n) { out.push_back(order); return; }
        for (int v = 0; v < g.n; ++v) {
            if (done[size_t(v)] || missing[size_t(v)] != 0) continue;
            done[size_t(v)] = 1; order.push_back(v);
            for (int w : g.succ[size_t(v)]) --missing[size_t(w)];
            rec();
            for (int w : g.succ[size_t(v)]) ++missing[size_t(w)];
            done[size_t(v)] = 0; order.pop_back();
        }
    };
    rec();
    return out;
}

// ---------------------------------------------------------------- fitness and the single evaluation counter
enum class FitMode { Peak, Lexi, PeakSum };
// key breaks ties between equal peaks: empty in Peak mode, the sorted-descending profile in Lexi mode (leximax),
// the profile sum in PeakSum mode (control for leximax). One comparison serves all three.
struct Fit { int peak = INT_MAX; std::vector<int> key; };
inline int cmp_fit(const Fit& a, const Fit& b) {  // < 0: a better
    if (a.peak != b.peak) return a.peak < b.peak ? -1 : 1;
    if (a.key < b.key) return -1;
    if (b.key < a.key) return 1;
    return 0;
}

// Every method spends its budget here and nowhere else. Cost unit: one step evaluation memory(D, v); a full
// evaluation costs n. best / trace always use the true peak, whatever fitness the search itself compares with.
struct Eval {
    const Graph& g;
    FitMode mode;
    i64 budget, steps = 0, steps_at_best = 0;
    int best = INT_MAX;
    std::vector<int> best_order;
    std::vector<std::pair<i64, int>> trace;  // (steps spent, best peak) at every improvement
    Eval(const Graph& g_, FitMode m, i64 budget_) : g(g_), mode(m), budget(budget_) {}
    bool done() const { return steps >= budget; }
    void charge(i64 s) { steps = std::min(budget, steps + s); }  // exact sub-solver work (DP transitions)
    // charged = false is only for the "recombination is free" sensitivity accounting.
    Fit ev(const std::vector<int>& order, std::vector<int>* profile = nullptr, bool charged = true) {
        Fit f;
        if (done()) return f;
        if (charged) {
            if (steps + g.n > budget) { steps = budget; return f; }
            steps += g.n;
        }
        std::vector<int> local;
        std::vector<int>& prof = profile ? *profile : local;
        f.peak = simulate(g, order, &prof);
        if (mode == FitMode::Lexi) { f.key = prof; std::sort(f.key.begin(), f.key.end(), std::greater<int>()); }
        if (mode == FitMode::PeakSum) { int sum = 0; for (int x : prof) sum += x; f.key.assign(1, sum); }
        if (f.peak < best) { best = f.peak; steps_at_best = steps; best_order = order; trace.emplace_back(steps, best); }
        return f;
    }
};

// ---------------------------------------------------------------- decoder, samplers, heuristics
// Priority decoder (REGAL / BRKGA style): repeatedly run the ready op with the highest key; ties go to the lower id.
// Always returns a legal order, and every legal order is reachable (see encode).
inline std::vector<int> decode_keys(const Graph& g, const std::vector<double>& key) {
    CHECK(int(key.size()) == g.n);
    std::vector<int> missing(size_t(g.n)), ready, order;
    for (int v = 0; v < g.n; ++v) { missing[size_t(v)] = int(g.pred[size_t(v)].size()); if (!missing[size_t(v)]) ready.push_back(v); }
    while (!ready.empty()) {
        size_t bi = 0;
        for (size_t i = 1; i < ready.size(); ++i) {
            double a = key[size_t(ready[i])], b = key[size_t(ready[bi])];
            if (a > b || (a == b && ready[i] < ready[bi])) bi = i;
        }
        int v = ready[bi];
        ready[bi] = ready.back(); ready.pop_back();
        order.push_back(v);
        for (int w : g.succ[size_t(v)]) if (--missing[size_t(w)] == 0) ready.push_back(w);
    }
    CHECK(int(order.size()) == g.n);
    return order;
}
// Keys that decode back to exactly this order (strictly decreasing along it).
inline std::vector<double> encode(const Graph& g, const std::vector<int>& order) {
    std::vector<double> key(size_t(g.n));
    for (size_t t = 0; t < order.size(); ++t) key[size_t(order[t])] = 1.0 - double(t + 1) / double(g.n + 1);
    return key;
}
// "Random keys" sampler: NOT uniform over legal orders (the exact DP has the uniform one for small graphs).
inline std::vector<int> random_order(const Graph& g, Rng& r) {
    std::vector<double> key(size_t(g.n));
    for (double& k : key) k = r.real();
    return decode_keys(g, key);
}

inline std::vector<int> order_stock(const Graph& g) {  // creation order
    std::vector<int> o(size_t(g.n));
    for (int v = 0; v < g.n; ++v) o[size_t(v)] = v;
    return o;
}
inline std::vector<int> order_bfs(const Graph& g) {  // layer by layer
    std::vector<int> missing(size_t(g.n)), order;
    for (int v = 0; v < g.n; ++v) { missing[size_t(v)] = int(g.pred[size_t(v)].size()); if (!missing[size_t(v)]) order.push_back(v); }
    for (size_t h = 0; h < order.size(); ++h)
        for (int w : g.succ[size_t(order[h])]) if (--missing[size_t(w)] == 0) order.push_back(w);
    return order;
}
// Reverse post-order of a depth-first walk from the sources (the RPO baseline of HMCOS; DFS of Inductor / XLA).
inline std::vector<int> order_dfs_rpo(const Graph& g) {
    std::vector<char> seen(size_t(g.n), 0);
    std::vector<int> post;
    std::function<void(int)> dfs = [&](int v) {
        seen[size_t(v)] = 1;
        for (int w : g.succ[size_t(v)]) if (!seen[size_t(w)]) dfs(w);
        post.push_back(v);
    };
    for (int v = 0; v < g.n; ++v) if (g.pred[size_t(v)].empty() && !seen[size_t(v)]) dfs(v);
    std::reverse(post.begin(), post.end());
    return post;
}
// Post-order from the outputs, operands first in id order (XLA post-order scheduler): finishes one operand subtree before the next.
inline std::vector<int> order_post_sinks(const Graph& g) {
    std::vector<char> seen(size_t(g.n), 0);
    std::vector<int> post;
    std::function<void(int)> dfs = [&](int v) {
        seen[size_t(v)] = 1;
        for (int u : g.pred[size_t(v)]) if (!seen[size_t(u)]) dfs(u);
        post.push_back(v);
    };
    for (int v = 0; v < g.n; ++v) if (g.succ[size_t(v)].empty() && !seen[size_t(v)]) dfs(v);
    return post;
}
// List scheduler. delta = true: run the ready op that grows memory least (output size minus what it frees), like
// Inductor LPMF / XLA list scheduler. delta = false: smallest output first (the original greedy rule of the worked example).
// Ties: smaller output, then lower id; with tie_rng a random tied op (randomised greedy multi-start).
inline std::vector<int> order_greedy(const Graph& g, bool delta, Rng* tie_rng = nullptr) {
    std::vector<int> missing(size_t(g.n)), left(size_t(g.n)), ready, order;
    for (int v = 0; v < g.n; ++v) {
        missing[size_t(v)] = int(g.pred[size_t(v)].size());
        left[size_t(v)] = int(g.succ[size_t(v)].size());
        if (!missing[size_t(v)]) ready.push_back(v);
    }
    auto score = [&](int v) {
        int s = g.size[size_t(v)];
        if (delta) for (int u : g.pred[size_t(v)]) if (left[size_t(u)] == 1) s -= g.size[size_t(u)];
        return s;
    };
    while (!ready.empty()) {
        std::sort(ready.begin(), ready.end());
        std::vector<size_t> tied;
        int bs = INT_MAX, bsize = INT_MAX;
        for (size_t i = 0; i < ready.size(); ++i) {
            int s = score(ready[i]), z = tie_rng ? 0 : g.size[size_t(ready[i])];
            if (s < bs || (s == bs && z < bsize)) { bs = s; bsize = z; tied.assign(1, i); }
            else if (s == bs && z == bsize) tied.push_back(i);
        }
        size_t bi = tie_rng ? tied[tie_rng->below(uint32_t(tied.size()))] : tied[0];
        int v = ready[bi];
        ready.erase(ready.begin() + std::ptrdiff_t(bi));
        order.push_back(v);
        for (int u : g.pred[size_t(v)]) --left[size_t(u)];
        for (int w : g.succ[size_t(v)]) if (--missing[size_t(w)] == 0) ready.push_back(w);
    }
    return order;
}

// Simple lower bound: while an op runs, all its inputs and its output are in memory; at the end all graph outputs are.
// Loose (toy: 12 against optimum 13), so a gap to this bound mixes bound slack with method quality.
inline int lower_bound(const Graph& g) {
    int lb = 0, outs = 0;
    for (int v = 0; v < g.n; ++v) {
        int s = g.size[size_t(v)];
        for (int u : g.pred[size_t(v)]) s += g.size[size_t(u)];
        lb = std::max(lb, s);
        if (g.succ[size_t(v)].empty()) outs += g.size[size_t(v)];
    }
    return std::max(lb, outs);
}
