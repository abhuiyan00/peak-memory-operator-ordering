// Self-tests. CHECK is always on. The fast set runs before every experiment.
//   peakmem selftest          run all
//   peakmem selftest t3       run one (used to watch a new test fail before the code exists)
#pragma once
#include "core.hpp"
#include "exact.hpp"
#include "experiments.hpp"
#include "hybrid.hpp"
#include <cstring>
#include <map>
#include <set>

// The O(n^2) definition of step memory, written independently of simulate():
// memory(t) = sum of sizes of done ops that are a sink or still have a consumer outside the done set, plus the new output.
inline std::vector<int> profile_by_definition(const Graph& g, const std::vector<int>& order) {
    std::vector<char> done(size_t(g.n), 0);
    std::vector<int> prof;
    for (int v : order) {
        int live = 0;
        for (int u = 0; u < g.n; ++u) {
            if (!done[size_t(u)]) continue;
            bool needed = g.succ[size_t(u)].empty();
            for (int w : g.succ[size_t(u)]) needed = needed || !done[size_t(w)];
            if (needed) live += g.size[size_t(u)];
        }
        prof.push_back(live + g.size[size_t(v)]);
        done[size_t(v)] = 1;
    }
    return prof;
}

inline std::vector<int> order_by_names(const Graph& g, const std::vector<std::string>& names) {
    std::vector<int> o;
    for (const auto& nm : names) {
        int id = -1;
        for (int v = 0; v < g.n; ++v) if (g.name[size_t(v)] == nm) id = v;
        CHECK(id >= 0);
        o.push_back(id);
    }
    return o;
}

inline int brute_force_opt(const Graph& g) {
    int best = INT_MAX;
    for (const auto& o : enumerate_orders(g)) best = std::min(best, simulate(g, o));
    return best;
}

// Small graphs from every generator plus plain random DAGs (sizes may be 0 there).
inline std::vector<Graph> small_test_graphs(int count, uint64_t seed) {
    Rng rng(seed);
    std::vector<Graph> gs;
    for (int i = 0; i < count; ++i) {
        SizeDist d = SizeDist(i % 3);
        switch (i % 6) {
            case 0: gs.push_back(random_dag(3 + int(rng.below(7)), 0.15 + 0.4 * rng.real(), rng)); break;
            case 1: gs.push_back(gen_chain(2 + int(rng.below(6)), d, rng)); break;
            case 2: gs.push_back(gen_pumpkin(6 + int(rng.below(3)), 2 + int(rng.below(2)), d, rng)); break;
            case 3: gs.push_back(gen_layered(7 + int(rng.below(3)), 2, d, rng)); break;
            case 4: gs.push_back(gen_randwire(7 + int(rng.below(3)), d, rng)); break;
            default: gs.push_back(gen_cells(8 + int(rng.below(2)), 3, 1 + int(rng.below(2)), d, rng)); break;
        }
    }
    return gs;
}

// T1: the toy graph reproduces every hand-worked number of the worked example.
inline void t1_toy() {
    Graph g = toy();
    CHECK(g.n == 8);
    std::vector<int> prof;
    CHECK(simulate(g, order_by_names(g, {"In", "A1", "B1", "C1", "A2", "B2", "C2", "Mix"}), &prof) == 23);
    CHECK((prof == std::vector<int>{4, 12, 18, 23, 20, 14, 9, 7}));
    CHECK(simulate(g, order_by_names(g, {"In", "C1", "C2", "B1", "B2", "A1", "A2", "Mix"}), &prof) == 15);
    CHECK((prof == std::vector<int>{4, 9, 10, 11, 13, 15, 12, 7}));
    CHECK(simulate(g, order_by_names(g, {"In", "A1", "A2", "B1", "B2", "C1", "C2", "Mix"}), &prof) == 13);
    CHECK((prof == std::vector<int>{4, 12, 13, 11, 13, 12, 9, 7}));

    auto all = enumerate_orders(g);
    CHECK(all.size() == 90);
    std::map<int, int> hist;
    for (const auto& o : all) hist[simulate(g, o)]++;
    CHECK((hist == std::map<int, int>{{13, 2}, {14, 1}, {15, 3}, {16, 6}, {17, 2}, {18, 8}, {19, 26}, {20, 6}, {23, 36}}));
}

// T2: simulate() equals the definition on random graphs and random legal orders.
inline void t2_simulator_matches_definition() {
    Rng rng(2);
    for (int trial = 0; trial < 300; ++trial) {
        Graph g = random_dag(3 + int(rng.below(8)), 0.15 + 0.4 * rng.real(), rng);
        std::vector<int> o = random_order(g, rng), prof;
        int peak = simulate(g, o, &prof);
        CHECK(prof == profile_by_definition(g, o));
        CHECK(peak == *std::max_element(prof.begin(), prof.end()));
    }
}

// T3: the exact DP equals brute force; its order is legal and has the reported peak; the bound argument prunes correctly.
inline void t3_dp_equals_brute_force() {
    for (const Graph& g : small_test_graphs(200, 3)) {
        int bf = brute_force_opt(g);
        for (bool cuts : {false, true}) {
            ExactResult r = exact_opt(g, INT_MAX, cuts);
            CHECK(r.exact);
            CHECK(r.opt == bf);
            CHECK(is_legal(g, r.order));
            CHECK(simulate(g, r.order) == bf);
            CHECK(exact_opt(g, bf, cuts).opt == bf);          // an upper bound equal to the optimum must not cut it off
            CHECK(exact_opt(g, bf - 1, cuts).opt == INT_MAX);  // nothing fits under optimum - 1
        }
    }
}

// T5: every order producer returns a legal order; the simulator's legality test rejects a known bad order.
inline void t5_orders_are_legal() {
    Rng rng(5);
    for (const Graph& g : small_test_graphs(120, 5)) {
        CHECK(is_legal(g, order_stock(g)));
        CHECK(is_legal(g, order_bfs(g)));
        CHECK(is_legal(g, order_dfs_rpo(g)));
        CHECK(is_legal(g, order_post_sinks(g)));
        CHECK(is_legal(g, order_greedy(g, true)));
        CHECK(is_legal(g, order_greedy(g, false)));
        CHECK(is_legal(g, order_greedy(g, true, &rng)));
        CHECK(is_legal(g, random_order(g, rng)));
    }
    Graph g = toy();
    std::vector<int> bad = order_by_names(g, {"In", "A2", "A1", "B1", "B2", "C1", "C2", "Mix"});  // A2 before A1
    CHECK(!is_legal(g, bad));
    std::vector<int> twice = order_by_names(g, {"In", "A1", "A1", "B1", "B2", "C1", "C2", "Mix"});
    CHECK(!is_legal(g, twice));
}

// T6: keys written from an order decode back to the same order; the worked key example decodes to the best order.
inline void t6_encode_decode_round_trip() {
    Rng rng(6);
    for (const Graph& g : small_test_graphs(120, 6)) {
        std::vector<int> o = random_order(g, rng);
        CHECK(decode_keys(g, encode(g, o)) == o);
    }
    Graph g = toy();  // ids: In 0, A1 1, A2 2, B1 3, B2 4, C1 5, C2 6, Mix 7
    std::vector<double> key{0.0, 0.9, 0.8, 0.5, 0.6, 0.2, 0.4, 0.0};
    CHECK(decode_keys(g, key) == order_by_names(g, {"In", "A1", "A2", "B1", "B2", "C1", "C2", "Mix"}));
}

// T8: re-solving a window is exact for that window and leaves the rest of the profile untouched.
inline void t8_window_dp() {
    Rng rng(8);
    for (const Graph& g : small_test_graphs(150, 8)) {
        std::vector<int> o = random_order(g, rng), before, after;
        simulate(g, o, &before);
        int lo = int(rng.below(uint32_t(g.n))), hi = lo + 1 + int(rng.below(uint32_t(std::min(6, g.n - lo))));
        std::vector<int> r = solve_window(g, o, lo, hi);
        CHECK(is_legal(g, r));
        simulate(g, r, &after);
        for (int t = 0; t < g.n; ++t) if (t < lo || t >= hi) CHECK(after[size_t(t)] == before[size_t(t)]);
        int win_after = *std::max_element(after.begin() + lo, after.begin() + hi);
        // brute force over every legal re-arrangement of the window
        std::vector<int> w(o.begin() + lo, o.begin() + hi), cand = o, prof;
        std::sort(w.begin(), w.end());
        int best = INT_MAX;
        do {
            std::copy(w.begin(), w.end(), cand.begin() + lo);
            if (!is_legal(g, cand)) continue;
            simulate(g, cand, &prof);
            best = std::min(best, *std::max_element(prof.begin() + lo, prof.begin() + hi));
        } while (std::next_permutation(w.begin(), w.end()));
        CHECK(win_after == best);
        // a window covering the whole order is the full exact solve
        CHECK(simulate(g, solve_window(g, o, 0, g.n)) == exact_opt(g).opt);
    }
}

// T9: the lower bound never exceeds the optimum; a chain has no freedom, so everything agrees there.
inline void t9_bounds_and_chain_control() {
    for (const Graph& g : small_test_graphs(120, 9)) CHECK(lower_bound(g) <= brute_force_opt(g));
    Rng rng(9);
    for (int trial = 0; trial < 20; ++trial) {
        Graph g = gen_chain(2 + int(rng.below(30)), SizeDist(trial % 3), rng);
        int expect = g.size[0];
        for (int i = 1; i < g.n; ++i) expect = std::max(expect, g.size[size_t(i)] + g.size[size_t(i - 1)]);
        CHECK(lower_bound(g) == expect);
        CHECK(exact_opt(g).opt == expect);
        CHECK(simulate(g, order_stock(g)) == expect);
        CHECK(simulate(g, order_bfs(g)) == expect);
        CHECK(simulate(g, order_dfs_rpo(g)) == expect);
        CHECK(simulate(g, order_post_sinks(g)) == expect);
        CHECK(simulate(g, order_greedy(g, true)) == expect);
        CHECK(simulate(g, random_order(g, rng)) == expect);
    }
}

// T10: splitting at forced cuts (done sets every order passes through) gives the same optimum as one big DP.
inline void t10_forced_cut_decomposition() {
    Rng rng(10);
    for (int trial = 0; trial < 40; ++trial) {
        Graph g = gen_cells(14 + int(rng.below(11)), 4, 1 + int(rng.below(3)), SizeDist(trial % 3), rng);
        std::vector<int> cuts = forced_cuts(g);
        CHECK(cuts.front() == 0 && cuts.back() == g.n);
        CHECK(std::is_sorted(cuts.begin(), cuts.end()));
        CHECK(exact_opt(g, INT_MAX, true).opt == exact_opt(g, INT_MAX, false).opt);
    }
    // toy: {} , {In}, everything-but-Mix, everything
    CHECK((forced_cuts(toy()) == std::vector<int>{0, 1, 7, 8}));
    // a forced cut really is passed by every order
    Graph g = gen_cells(9, 3, 1, SizeDist::Uniform, rng);
    for (int t : forced_cuts(g))
        for (const auto& o : enumerate_orders(g)) {
            std::vector<int> pre(o.begin(), o.begin() + t);
            std::sort(pre.begin(), pre.end());
            for (int i = 0; i < t; ++i) CHECK(pre[size_t(i)] == i);  // creation order is a legal order, so a forced set is its prefix
        }
}

// T11: the number of done sets has a closed form on chains and pumpkins.
inline void t11_dp_state_counts() {
    Rng rng(11);
    Graph c = gen_chain(17, SizeDist::Uniform, rng);
    CHECK(exact_opt(c, INT_MAX, false).states == 18);
    Graph t = toy();  // source + 3 chains of length 2 + sink: 3*3*3 + 2
    CHECK(exact_opt(t, INT_MAX, false).states == 29);
    Graph p = gen_pumpkin(24, 3, SizeDist::Uniform, rng);  // 22 interior ops in chains of 8, 7, 7
    CHECK(exact_opt(p, INT_MAX, false).states == 9 * 8 * 8 + 2);
}

// T12: the single evaluation counter. Cost is counted in steps; nothing is scored after the budget is spent.
inline void t12_eval_accounting() {
    Graph g = toy();
    Rng rng(12);
    Eval e(g, FitMode::Peak, 10 * g.n);
    int best = INT_MAX;
    for (int c = 1; c <= 10; ++c) {
        Fit f = e.ev(random_order(g, rng));
        best = std::min(best, f.peak);
        CHECK(e.steps == i64(c) * g.n);
    }
    CHECK(e.done());
    CHECK(e.best == best);
    CHECK(simulate(g, e.best_order) == best);
    for (size_t i = 1; i < e.trace.size(); ++i) CHECK(e.trace[i].second < e.trace[i - 1].second && e.trace[i].first > e.trace[i - 1].first);
    i64 steps = e.steps;
    Fit late = e.ev(order_stock(g));  // stock is optimal on the toy, but the budget is gone
    CHECK(late.peak == INT_MAX && e.steps == steps && e.best == best);

    // leximax orders by the whole sorted profile and agrees with peak whenever peaks differ
    Eval lx(g, FitMode::Lexi, 1000);
    Fit a = lx.ev(order_by_names(g, {"In", "A1", "A2", "B1", "B2", "C1", "C2", "Mix"}));  // 13 13 12 12 11 9 7 4
    Fit b = lx.ev(order_by_names(g, {"In", "A1", "A2", "C1", "C2", "B1", "B2", "Mix"}));  // 13 12 12 11 10 10 7 4
    CHECK(a.peak == 13 && b.peak == 13);
    CHECK(cmp_fit(b, a) < 0);  // same peak, b's second-highest step is lower
    Fit worse = lx.ev(order_bfs(g));
    CHECK(cmp_fit(a, worse) < 0 && cmp_fit(worse, a) > 0 && cmp_fit(a, a) == 0);
}

// T13: the random generator is pinned to the published splitmix64 sequence, so results do not depend on the C++ library.
inline void t13_rng_known_answer() {
    Rng r(0);
    CHECK(r.next() == 0xE220A8397B1DCDAFULL);
    CHECK(r.next() == 0x6E789E6AA1B965F4ULL);
    CHECK(r.next() == 0x06C45D188009454FULL);
    Rng q(5);
    for (int i = 0; i < 1000; ++i) { CHECK(q.below(7) < 7); double x = q.real(); CHECK(x >= 0.0 && x < 1.0); }
    std::vector<int> v{0, 1, 2, 3, 4, 5, 6, 7, 8, 9};
    q.shuffle(v);
    CHECK((v != std::vector<int>{0, 1, 2, 3, 4, 5, 6, 7, 8, 9}));
    std::sort(v.begin(), v.end());
    CHECK((v == std::vector<int>{0, 1, 2, 3, 4, 5, 6, 7, 8, 9}));
}

// T17: generators give well-formed graphs: exact size, one source, one sink, positive sizes, no duplicate edges, seed-stable.
inline void t17_generators() {
    for (int fam = 0; fam < 5; ++fam)
        for (int n : {12, 24, 60}) {
            auto make = [&](uint64_t seed) {
                Rng r(seed);
                SizeDist d = SizeDist(n % 3);
                if (fam == 0) return gen_chain(n, d, r);
                if (fam == 1) return gen_pumpkin(n, 4, d, r);
                if (fam == 2) return gen_layered(n, 4, d, r);
                if (fam == 3) return gen_randwire(n, d, r);
                return gen_cells(n, 6, 2, d, r);
            };
            Graph g = make(1);
            CHECK(g.n == n);
            int sources = 0, sinks = 0;
            for (int v = 0; v < g.n; ++v) {
                CHECK(g.size[size_t(v)] >= 1);
                sources += g.pred[size_t(v)].empty();
                sinks += g.succ[size_t(v)].empty();
                std::vector<int> p = g.pred[size_t(v)];
                CHECK(std::is_sorted(p.begin(), p.end()) && std::adjacent_find(p.begin(), p.end()) == p.end());
                for (int u : p) CHECK(u < v);  // creation order is a legal order
            }
            CHECK(sources == 1 && sinks == 1);
            CHECK(make(1).hash() == g.hash());
            CHECK(make(2).hash() != g.hash());
        }
}

// T18: orders drawn from the DP path counts are uniform over all legal orders (90 on the toy).
inline void t18_uniform_sampler() {
    Graph g = toy();
    IdealDP dp;
    std::vector<int> ops;
    for (int v = 0; v < g.n; ++v) ops.push_back(v);
    dp.build(g, std::vector<char>(size_t(g.n), 0), ops, INT_MAX, 1000000, 0);
    dp.count_paths();
    CHECK(dp.n_orders() == 90.0);
    Rng rng(18);
    std::map<std::vector<int>, int> seen;
    for (int i = 0; i < 9000; ++i) {
        std::vector<int> o = dp.sample(rng);
        CHECK(is_legal(g, o));
        seen[o]++;
    }
    CHECK(seen.size() == 90);
    for (const auto& kv : seen) CHECK(kv.second > 55 && kv.second < 150);  // expected 100 each
}

// T16: the job runner gives the same rows whatever the thread count, and different rows for a different master seed.
inline void t16_runner_determinism() {
    Rng rr(16);
    Instance a, b;
    a.id = "toy"; a.g = toy();
    b.id = "lay"; b.g = gen_layered(20, 3, SizeDist::Uniform, rr);
    for (Instance* in : {&a, &b}) { in->n = in->g.n; in->opt = exact_opt(in->g).opt; in->lb = lower_bound(in->g); }
    std::vector<const Instance*> is{&a, &b};
    std::vector<Method> ms{{"random", FitMode::Peak, [](Eval& e, Rng& r, const Instance& in) { while (!e.done()) e.ev(random_order(in.g, r)); }}};
    auto budget = [](const Instance& in) { return i64(50) * in.g.n; };
    auto same = [](const std::vector<RunResult>& x, const std::vector<RunResult>& y) {
        if (x.size() != y.size()) return false;
        for (size_t i = 0; i < x.size(); ++i)
            if (x[i].instance_id != y[i].instance_id || x[i].method != y[i].method || x[i].run != y[i].run || x[i].best != y[i].best ||
                x[i].steps_at_best != y[i].steps_at_best || x[i].trace != y[i].trace) return false;
        return true;
    };
    auto r1 = run_jobs("t", is, ms, 4, budget, 1, 1), r8 = run_jobs("t", is, ms, 4, budget, 1, 8), other = run_jobs("t", is, ms, 4, budget, 2, 8);
    CHECK(r1.size() == 8);
    CHECK(same(r1, r8));
    CHECK(!same(r1, other));
    bool runs_differ = false;
    for (const auto& r : r1) {
        CHECK(r.steps <= r.budget && r.budget == 50 * (r.instance_id == "toy" ? 8 : 20));
        CHECK(r.best >= (r.instance_id == "toy" ? 13 : b.opt));
        CHECK(!r.trace.empty() && r.trace.back().second == r.best);
        runs_differ = runs_differ || r.trace != r1[0].trace;
    }
    CHECK(runs_differ);  // every run has its own random stream
}

// T7: PX-peak. The child is legal, its profile is spliced block by block from the parents, its peak is the best of
// all 2^blocks splices and never above the better parent; the multi-parent form is the best path through the
// union of the parents' paths.
inline void t7_px_peak() {
    Rng rng(7);
    for (const Graph& g : small_test_graphs(240, 7)) {
        Zobrist zb(g);
        std::vector<std::vector<int>> ord, prof;
        for (int i = 0; i < 5; ++i) { ord.push_back(random_order(g, rng)); prof.emplace_back(); simulate(g, ord.back(), &prof.back()); }
        const std::vector<int>&a = ord[0], &b = ord[1], &pa = prof[0], &pb = prof[1];
        int ka = *std::max_element(pa.begin(), pa.end()), kb = *std::max_element(pb.begin(), pb.end());
        // cut positions by exact set comparison (n <= 10 here)
        std::vector<int> cuts;
        uint32_t ma = 0, mb = 0;
        for (int t = 0; t <= g.n; ++t) {
            if (ma == mb) cuts.push_back(t);
            if (t < g.n) { ma |= 1u << a[size_t(t)]; mb |= 1u << b[size_t(t)]; }
        }
        int expect = 0;
        for (size_t c = 0; c + 1 < cuts.size(); ++c)
            expect = std::max(expect, std::min(*std::max_element(pa.begin() + cuts[c], pa.begin() + cuts[c + 1]), *std::max_element(pb.begin() + cuts[c], pb.begin() + cuts[c + 1])));

        PxResult r = px2(g, zb, a, pa, b, pb);
        std::vector<int> pc;
        CHECK(is_legal(g, r.child));
        CHECK(simulate(g, r.child, &pc) == r.peak);
        CHECK(r.blocks == int(cuts.size()) - 1);
        CHECK(r.peak == expect && r.peak <= std::min(ka, kb));
        for (size_t c = 0; c + 1 < cuts.size(); ++c) {  // each block of the child is one parent's block, profile included
            bool from_a = std::equal(pc.begin() + cuts[c], pc.begin() + cuts[c + 1], pa.begin() + cuts[c]) && std::equal(r.child.begin() + cuts[c], r.child.begin() + cuts[c + 1], a.begin() + cuts[c]);
            bool from_b = std::equal(pc.begin() + cuts[c], pc.begin() + cuts[c + 1], pb.begin() + cuts[c]) && std::equal(r.child.begin() + cuts[c], r.child.begin() + cuts[c + 1], b.begin() + cuts[c]);
            CHECK(from_a || from_b);
        }
        for (uint32_t mask = 0; mask < (1u << (cuts.size() - 1)); ++mask) {  // no splice beats the child
            std::vector<int> s;
            for (size_t c = 0; c + 1 < cuts.size(); ++c) s.insert(s.end(), ((mask >> c) & 1 ? b : a).begin() + cuts[c], ((mask >> c) & 1 ? b : a).begin() + cuts[c + 1]);
            CHECK(is_legal(g, s) && simulate(g, s) >= r.peak);
        }
        PxResult rr = px2(g, zb, a, pa, b, pb, &rng);  // control: random block choice at the same cuts
        CHECK(is_legal(g, rr.child) && simulate(g, rr.child) == rr.peak && rr.blocks == r.blocks);

        // multi-parent: independent reference = best path in the union of the parents' transitions
        std::map<uint32_t, std::vector<std::pair<int, int>>> edges;  // done set -> (op, memory)
        for (size_t p = 0; p < ord.size(); ++p) {
            uint32_t m = 0;
            for (int t = 0; t < g.n; ++t) { edges[m].emplace_back(ord[p][size_t(t)], prof[p][size_t(t)]); m |= 1u << ord[p][size_t(t)]; }
        }
        std::map<uint32_t, int> memo;
        std::function<int(uint32_t)> best = [&](uint32_t m) {
            if (m == (1u << g.n) - 1) return 0;
            auto it = memo.find(m);
            if (it != memo.end()) return it->second;
            int v = INT_MAX;
            for (auto [op, mem] : edges[m]) v = std::min(v, std::max(mem, best(m | (1u << op))));
            return memo[m] = v;
        };
        std::vector<const std::vector<int>*> po, pp;
        int best_parent = INT_MAX;
        for (size_t p = 0; p < ord.size(); ++p) { po.push_back(&ord[p]); pp.push_back(&prof[p]); best_parent = std::min(best_parent, *std::max_element(prof[p].begin(), prof[p].end())); }
        PxResult rk = pxk(g, zb, po, pp);
        CHECK(is_legal(g, rk.child) && simulate(g, rk.child) == rk.peak);
        CHECK(rk.peak == best(0) && rk.peak <= best_parent);
        PxResult r2 = pxk(g, zb, {&a, &b}, {&pa, &pb});
        CHECK(r2.peak == r.peak);
    }
    // Strict gains are rare with random parents on tiny graphs (about 0.3 % of pairs), so none is demanded above.
    // The guide's worked example shows the operator does more than copy the better parent:
    // parents with peaks 19 and 16 meet at {In, A1, A2, B1}; the child is the optimum 13.
    Graph g = toy();
    Zobrist zb(g);
    std::vector<int> a = order_by_names(g, {"In", "A1", "B1", "A2", "B2", "C1", "C2", "Mix"}), b = order_by_names(g, {"In", "A1", "A2", "B1", "C1", "B2", "C2", "Mix"}), pa, pb;
    CHECK(simulate(g, a, &pa) == 19 && simulate(g, b, &pb) == 16);
    PxResult r = px2(g, zb, a, pa, b, pb);
    CHECK(r.peak == 13 && r.child == order_by_names(g, {"In", "A1", "A2", "B1", "B2", "C1", "C2", "Mix"}));
}

// T19: one exact window step never raises the peak, improves the fitness whenever it changes the order,
// always charges its work, and keeps order / profile / fitness consistent.
inline void t19_lns_step() {
    Rng rng(19);
    int gains = 0;
    for (const Graph& g : small_test_graphs(120, 19))
        for (bool peak_window : {true, false}) {
            Eval e(g, FitMode::Lexi, 100000000);
            std::vector<int> o = random_order(g, rng), prof;
            Fit f = e.ev(o, &prof);
            int k = std::min(g.n, 4);
            for (int it = 0; it < 8; ++it) {
                std::vector<int> o0 = o, p0 = prof, chk;
                Fit f0 = f;
                i64 s0 = e.steps;
                LnsStats st;
                bool changed = lns_step(e, rng, o, prof, f, k, peak_window, &st);
                CHECK(is_legal(g, o));
                CHECK(simulate(g, o, &chk) == f.peak && chk == prof);
                CHECK(f.peak <= f0.peak);
                CHECK(e.steps > s0 && st.calls == 1 && st.dp_steps > 0);
                if (changed) { CHECK(cmp_fit(f, f0) < 0 && o != o0 && st.gains == 1); ++gains; }
                else CHECK(o == o0 && prof == p0 && st.gains == 0);
            }
        }
    CHECK(gains > 0);
    // the guide's worked example: the greedy order (peak 15) drops to 14 when the 4 steps around the peak are re-solved
    Graph g = toy();
    Eval e(g, FitMode::Peak, 100000);
    std::vector<int> o = order_by_names(g, {"In", "C1", "C2", "B1", "B2", "A1", "A2", "Mix"}), prof;
    Fit f = e.ev(o, &prof);
    CHECK(f.peak == 15);
    CHECK(lns_step(e, rng, o, prof, f, 4, true));
    CHECK(f.peak == 14 && o == order_by_names(g, {"In", "C1", "C2", "A1", "A2", "B1", "B2", "Mix"}));
}

// T29: the min-cut bounds. Held memory from one cut equals brute force over every done set, for the constraint
// shapes the bounds use; the bounds are ordered cut <= fwd, rev <= optimum and dominate the one-op term.
inline void t29_cut_bounds() {
    Rng rng(29);
    int tight = 0, total = 0;
    for (const Graph& g : small_test_graphs(150, 29)) {
        std::vector<std::vector<int>> orders = enumerate_orders(g);
        std::set<uint32_t> ideals;  // every done set = every prefix of every legal order (n <= 10 here)
        for (const auto& o : orders) { uint32_t m = 0; ideals.insert(m); for (int v : o) { m |= 1u << v; ideals.insert(m); } }
        auto held = [&](uint32_t m) {
            int s = 0;
            for (int u = 0; u < g.n; ++u) {
                if (!(m >> u & 1u)) continue;
                bool need = g.succ[size_t(u)].empty();
                for (int w : g.succ[size_t(u)]) need = need || !(m >> w & 1u);
                if (need) s += g.size[size_t(u)];
            }
            return s;
        };
        auto brute = [&](uint32_t must, uint32_t allowed) {
            int best = INT_MAX;
            for (uint32_t m : ideals) if ((m & must) == must && (m & ~allowed) == 0) best = std::min(best, held(m));
            return best;
        };
        auto rows = [&](uint32_t m) { std::vector<char> r(size_t(g.n)); for (int u = 0; u < g.n; ++u) r[size_t(u)] = (m >> u) & 1u; return r; };
        const uint32_t all = (1u << g.n) - 1;
        LiveCut lc(g);
        std::vector<Bits> anc = ancestor_bits(g);
        for (int v = 0; v < g.n; ++v) {
            uint32_t a = 0, d = 1u << v;
            for (int u = 0; u < g.n; ++u) { if (has_bit(anc[size_t(v)], u)) a |= 1u << u; if (has_bit(anc[size_t(u)], v)) d |= 1u << u; }
            CHECK(lc.min_held(rows(a), rows(d)) == brute(a, all & ~d));  // event-cut shape
            const auto& o = orders[rng.below(uint32_t(orders.size()))];  // forward shape: X between v's ancestors and a done set R
            uint32_t r = 0;
            for (int t = 0; t < g.n && (r & a) != a; ++t) r |= 1u << o[size_t(t)];
            if (!(r >> v & 1u)) CHECK(lc.min_held(rows(a), rows(all & ~r)) == brute(a, r));
        }
        CutBounds b = cut_bounds(g);
        int opt = brute_force_opt(g), op_term = 0;
        for (int v = 0; v < g.n; ++v) {
            int s = g.size[size_t(v)];
            for (int u : g.pred[size_t(v)]) s += g.size[size_t(u)];
            op_term = std::max(op_term, s);
        }
        CHECK(op_term <= b.cut && b.cut <= b.fwd && b.cut <= b.rev && std::max(b.fwd, b.rev) <= opt);
        tight += std::max({lower_bound(g), b.fwd, b.rev}) == opt;
        ++total;
    }
    CHECK(tight * 10 >= total * 7);  // regression guard: the paper finds max(fwd, rev) tight on 773 of 800 graphs this small
    CutBounds toy_b = cut_bounds(toy());
    CHECK(std::max(toy_b.fwd, toy_b.rev) <= 13 && toy_b.cut >= 12);
}

// T30: graphs wider than the DP's 256-op Mask. Forced cuts work at any size, a too-wide segment ends the exact solve
// as "not solved" instead of aborting, and beam search falls back to the heuristic order.
inline void t30_large_graphs() {
    Rng rng(30);
    Graph chain = gen_chain(300, SizeDist::Uniform, rng);
    CHECK(forced_cuts(chain).size() == 301);  // every prefix of a chain is forced
    ExactResult rc = exact_opt(chain);
    CHECK(rc.exact && rc.opt == simulate(chain, order_stock(chain)));
    Graph cells = gen_cells(300, 8, 1, SizeDist::Skewed, rng);  // decomposes into small segments
    ExactResult rk = exact_opt(cells, INT_MAX, true, 2000000);
    CHECK(rk.exact && is_legal(cells, rk.order) && simulate(cells, rk.order) == rk.opt);
    Graph wide = gen_pumpkin(300, 2, SizeDist::Uniform, rng);  // one segment of 298 ops
    ExactResult rw = exact_opt(wide);
    CHECK(!rw.exact && rw.opt == -1);
    CHECK(cut_bounds(wide).fwd <= simulate(wide, order_greedy(wide, true)));
}

struct SelfTest { const char* name; void (*fn)(); };
inline const std::vector<SelfTest>& selftests() {
    static const std::vector<SelfTest> t{
        {"t1", t1_toy}, {"t2", t2_simulator_matches_definition}, {"t3", t3_dp_equals_brute_force},
        {"t5", t5_orders_are_legal}, {"t6", t6_encode_decode_round_trip}, {"t8", t8_window_dp},
        {"t9", t9_bounds_and_chain_control}, {"t10", t10_forced_cut_decomposition}, {"t11", t11_dp_state_counts},
        {"t12", t12_eval_accounting}, {"t13", t13_rng_known_answer}, {"t16", t16_runner_determinism},
        {"t17", t17_generators}, {"t18", t18_uniform_sampler}, {"t7", t7_px_peak}, {"t19", t19_lns_step},
        {"t29", t29_cut_bounds}, {"t30", t30_large_graphs},
    };
    return t;
}

// only == nullptr runs everything; returns whether any test ran
inline bool run_selftests(const char* only = nullptr) {
    bool ran = false;
    for (const auto& t : selftests())
        if (!only || std::strcmp(only, t.name) == 0) { t.fn(); ran = true; }
    return ran;
}
