// Building blocks shared by the GA and GOMEA skeletons.
//   C2  PX-peak: stitch orders at done sets they share (two-parent and multi-parent)
//   C3  exact window step: re-solve k consecutive steps exactly
// Both rest on one fact: memory of a step depends only on (done set, op). Between two done sets that both parents
// pass through, either parent's stretch can be used, and the stretches do not influence each other.
#pragma once
#include "core.hpp"
#include "exact.hpp"
#include <unordered_map>

// One fixed random 64-bit number per op; the XOR over a set identifies the set (collisions are practically impossible,
// and a collision would produce an illegal child, which the simulator's legality CHECK turns into an abort).
struct Zobrist {
    std::vector<uint64_t> z;
    explicit Zobrist(const Graph& g) : z(size_t(g.n)) {
        Rng r(hash_mix(g.hash(), 0x5A0B));  // from the graph, never from a run's random stream
        for (auto& x : z) x = r.next();
    }
    // h[t] = id of the set of the first t ops, t = 0..n
    std::vector<uint64_t> prefix(const std::vector<int>& order) const {
        std::vector<uint64_t> h(order.size() + 1, 0);
        for (size_t t = 0; t < order.size(); ++t) h[t + 1] = h[t] ^ z[size_t(order[t])];
        return h;
    }
};

struct PxResult {
    std::vector<int> child;
    int blocks = 0;  // stretches between shared done sets (1 = parents only share start and end)
    int peak = 0;    // known without simulating: the highest chosen stretch
};

// Two-parent PX-peak. pa / pb are the parents' memory profiles. The child takes, stretch by stretch, the parent
// stretch with the lower maximum (ties: lower sum, then parent a). It is the best of all 2^blocks splices and never
// worse than the better parent. random_blocks != nullptr: pick stretches at random instead (control).
inline PxResult px2(const Graph& g, const Zobrist& zb, const std::vector<int>& a, const std::vector<int>& pa, const std::vector<int>& b,
                    const std::vector<int>& pb, Rng* random_blocks = nullptr) {
    std::vector<uint64_t> ha = zb.prefix(a), hb = zb.prefix(b);
    PxResult r;
    r.child.reserve(size_t(g.n));
    size_t lo = 0;
    for (size_t t = 1; t <= size_t(g.n); ++t) {
        if (ha[t] != hb[t]) continue;  // t = n always matches
        int ma = 0, mb = 0, sa = 0, sb = 0;
        for (size_t i = lo; i < t; ++i) { ma = std::max(ma, pa[i]); mb = std::max(mb, pb[i]); sa += pa[i]; sb += pb[i]; }
        bool take_a = random_blocks ? random_blocks->below(2) == 0 : (ma < mb || (ma == mb && sa <= sb));
        const std::vector<int>& src = take_a ? a : b;
        r.child.insert(r.child.end(), src.begin() + std::ptrdiff_t(lo), src.begin() + std::ptrdiff_t(t));
        r.peak = std::max(r.peak, take_a ? ma : mb);
        ++r.blocks;
        lo = t;
    }
    return r;
}

// Multi-parent PX-peak: the parents' paths form a layered graph of done sets; the child is its min-bottleneck
// path (lowest possible highest step). Never worse than the best parent. Cost O(parents * n).
inline PxResult pxk(const Graph& g, const Zobrist& zb, const std::vector<const std::vector<int>*>& orders, const std::vector<const std::vector<int>*>& profiles) {
    CHECK(!orders.empty() && orders.size() == profiles.size());
    size_t n = size_t(g.n), K = orders.size();
    std::vector<std::vector<uint64_t>> h;
    for (const auto* o : orders) h.push_back(zb.prefix(*o));
    struct Node { int best, parent, op; };
    std::vector<Node> nodes;
    std::vector<std::unordered_map<uint64_t, int>> id(n + 1);
    auto get = [&](size_t t, uint64_t key) {
        auto it = id[t].find(key);
        if (it != id[t].end()) return it->second;
        int i = int(nodes.size());
        id[t][key] = i;
        nodes.push_back({INT_MAX, -1, -1});
        return i;
    };
    nodes[size_t(get(0, 0))].best = 0;
    for (size_t t = 0; t < n; ++t)
        for (size_t p = 0; p < K; ++p) {
            int from = get(t, h[p][t]), to = get(t + 1, h[p][t + 1]);
            int cand = std::max(nodes[size_t(from)].best, (*profiles[p])[t]);
            if (cand < nodes[size_t(to)].best) nodes[size_t(to)] = {cand, from, (*orders[p])[t]};
        }
    PxResult r;
    int at = get(n, h[0][n]);
    r.peak = nodes[size_t(at)].best;
    for (; nodes[size_t(at)].parent >= 0; at = nodes[size_t(at)].parent) r.child.push_back(nodes[size_t(at)].op);
    std::reverse(r.child.begin(), r.child.end());
    return r;
}

struct LnsStats { i64 calls = 0, gains = 0, dp_steps = 0; };

// One exact window step of width k on (order, prof, fit), which must be consistent with each other.
// peak_window = true: the window is centred on a step at the current peak (a random one if several tie);
// false: the window is placed at random (control). The window is re-solved exactly, asking for a strictly lower
// window maximum; the rest of the profile cannot change, so the peak never rises and leximax always improves.
// Cost: the DP transitions are charged to e, and an accepted order is re-evaluated through e.ev (another n steps).
// Returns true if the order changed.
inline bool lns_step(Eval& e, Rng& rng, std::vector<int>& order, std::vector<int>& prof, Fit& fit, int k, bool peak_window, LnsStats* st = nullptr) {
    const Graph& g = e.g;
    k = std::min(k, g.n);
    CHECK(k >= 1 && int(prof.size()) == g.n);
    int lo;
    if (peak_window) {
        std::vector<int> at;
        for (int t = 0; t < g.n; ++t) if (prof[size_t(t)] == fit.peak) at.push_back(t);
        CHECK(!at.empty());
        lo = std::clamp(at[rng.below(uint32_t(at.size()))] - k / 2, 0, g.n - k);
    } else {
        lo = int(rng.below(uint32_t(g.n - k + 1)));
    }
    int win_max = *std::max_element(prof.begin() + lo, prof.begin() + lo + k);
    i64 steps = 0;
    std::vector<int> cand = solve_window(g, order, lo, lo + k, &steps, 200000, win_max - 1);
    steps = std::max<i64>(steps, 1);  // a call is never free
    e.charge(steps);
    if (st) { ++st->calls; st->dp_steps += steps; }
    if (cand == order) return false;
    std::vector<int> new_prof;
    Fit f = e.ev(cand, &new_prof);
    if (f.peak == INT_MAX) return false;  // budget ran out before the new order could be scored
    order.swap(cand);
    prof.swap(new_prof);
    fit = f;
    if (st) ++st->gains;
    return true;
}
