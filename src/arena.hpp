// Arena size: the memory a static allocator needs when every tensor keeps one offset for its whole lifetime.
// The live peak (simulate) is a lower bound on it; fragmentation can push the arena above. Placement is the greedy
// planner of TFLite Micro (GreedyMemoryPlanner; Pisarchyk & Lee, arXiv 2001.03288): largest tensor first (ties:
// earlier start, then lower id), each at the lowest offset clear of every placed tensor whose lifetime overlaps.
#pragma once
#include "ea.hpp"

struct Arena {
    int size = 0;                         // max(offset + size) over all tensors
    std::vector<int> offset, start, end;  // per op: offset of its output and the steps [start, end] it is live
};

// Lifetimes as in simulate(): from the producer's step through the last consumer's step; graph outputs to the end.
inline Arena arena_plan(const Graph& g, const std::vector<int>& order) {
    CHECK(is_legal(g, order));
    Arena a;
    a.offset.assign(size_t(g.n), 0); a.start.assign(size_t(g.n), 0); a.end.assign(size_t(g.n), g.n - 1);
    for (size_t t = 0; t < order.size(); ++t) a.start[size_t(order[t])] = int(t);
    for (int v = 0; v < g.n; ++v)
        if (!g.succ[size_t(v)].empty()) {
            int last = 0;
            for (int w : g.succ[size_t(v)]) last = std::max(last, a.start[size_t(w)]);
            a.end[size_t(v)] = last;
        }
    std::vector<int> by = order_stock(g);
    std::sort(by.begin(), by.end(), [&](int x, int y) {
        if (g.size[size_t(x)] != g.size[size_t(y)]) return g.size[size_t(x)] > g.size[size_t(y)];
        if (a.start[size_t(x)] != a.start[size_t(y)]) return a.start[size_t(x)] < a.start[size_t(y)];
        return x < y;
    });
    std::vector<int> placed, clash;
    for (int v : by) {
        clash.clear();
        for (int u : placed)  // empty tensors occupy no address
            if (g.size[size_t(u)] > 0 && a.start[size_t(u)] <= a.end[size_t(v)] && a.start[size_t(v)] <= a.end[size_t(u)]) clash.push_back(u);
        std::sort(clash.begin(), clash.end(), [&](int x, int y) { return a.offset[size_t(x)] < a.offset[size_t(y)]; });
        int off = 0;
        for (int u : clash) {
            if (off + g.size[size_t(v)] <= a.offset[size_t(u)]) break;  // fits in the gap below u
            off = std::max(off, a.offset[size_t(u)] + g.size[size_t(u)]);
        }
        a.offset[size_t(v)] = off;
        a.size = std::max(a.size, off + g.size[size_t(v)]);
        placed.push_back(v);
    }
    return a;
}

// Arena-aware polish (not budgeted): random legal insertions; a move is kept only if the live peak does not rise
// and the arena falls. Returns the polished order; *accepted counts the kept moves.
inline std::vector<int> arena_polish(const Graph& g, std::vector<int> o, Rng& rng, int moves, int* accepted = nullptr) {
    int peak = simulate(g, o), arena = arena_plan(g, o).size;
    for (int it = 0; it < moves; ++it) {
        std::vector<int> c = o;
        if (!random_insertion(g, c, rng)) continue;
        int p = simulate(g, c);
        if (p > peak) continue;
        int a = arena_plan(g, c).size;
        if (a >= arena) continue;
        o = std::move(c); peak = p; arena = a;
        if (accepted) ++*accepted;
    }
    return o;
}
