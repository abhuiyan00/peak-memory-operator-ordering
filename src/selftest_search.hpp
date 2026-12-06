// Self-tests of the search methods (moves, baselines, GA, GOMEA). Same rules as selftest.hpp.
#pragma once
#include "gomea.hpp"
#include "selftest.hpp"
#include "solve.hpp"

inline Instance test_instance(Graph g, const std::string& id) {
    Instance in;
    in.id = id; in.g = std::move(g); in.n = in.g.n;
    prepare(in, 1000000);
    return in;
}
inline std::vector<Instance> search_test_instances() {
    Rng r(77);
    std::vector<Instance> v;
    v.push_back(test_instance(toy(), "toy"));
    v.push_back(test_instance(gen_layered(16, 3, SizeDist::Uniform, r), "layered16"));
    v.push_back(test_instance(gen_pumpkin(14, 3, SizeDist::Skewed, r), "pumpkin14"));
    v.push_back(test_instance(gen_chain(6, SizeDist::Uniform, r), "chain6"));  // one legal order only: loops must still end
    return v;
}

// Every budgeted method under one name, so the generic tests below cover all of them.
struct NamedRun { std::string name; FitMode mode; std::function<std::vector<Ind>(Eval&, Rng&, const Instance&)> run; bool population; };
inline std::vector<NamedRun> all_search_methods() {
    auto none = [](auto f) { return [f](Eval& e, Rng& r, const Instance& in) { f(e, r, in); return std::vector<Ind>{}; }; };
    std::vector<NamedRun> m;
    m.push_back({"random_search", FitMode::Peak, none(random_search), false});
    m.push_back({"greedy_multistart", FitMode::Peak, none(greedy_multistart), false});
    m.push_back({"beam_search", FitMode::Peak, none(beam_search), false});
    m.push_back({"ls_swap_strict", FitMode::Peak, none([](Eval& e, Rng& r, const Instance& in) { local_search(e, r, in, false, false); }), false});
    m.push_back({"ls_insert_equal", FitMode::Peak, none([](Eval& e, Rng& r, const Instance& in) { local_search(e, r, in, true, true); }), false});
    m.push_back({"ls_insert_lexi", FitMode::Lexi, none([](Eval& e, Rng& r, const Instance& in) { local_search(e, r, in, true, false); }), false});
    m.push_back({"lns_only_peak", FitMode::Peak, none([](Eval& e, Rng& r, const Instance& in) { lns_only(e, r, in, 4, true); }), false});
    m.push_back({"lns_only_random", FitMode::Peak, none([](Eval& e, Rng& r, const Instance& in) { lns_only(e, r, in, 4, false); }), false});
    m.push_back({"brkga", FitMode::Peak, [](Eval& e, Rng& r, const Instance& in) { return brkga(e, r, in, 16, false); }, true});
    m.push_back({"brkga_seeded", FitMode::Peak, [](Eval& e, Rng& r, const Instance& in) { return brkga(e, r, in, 16, true); }, true});
    for (Variant v : {Variant::KeysUniform, Variant::OrderPPX, Variant::OrderPX, Variant::OrderCopyBetter, Variant::OrderRandBlock}) {
        GaConfig c;
        c.pop = 16; c.variant = v;
        m.push_back({"ga_variant" + std::to_string(int(v)), FitMode::Peak, [c](Eval& e, Rng& r, const Instance& in) { return ga(e, r, in, c); }, true});
    }
    {
        GaConfig c;
        c.pop = 16; c.variant = Variant::OrderPX; c.lns_k = 4; c.px_free = true; c.seeded = true;
        m.push_back({"ga_px_lns_free_seeded_lexi", FitMode::Lexi, [c](Eval& e, Rng& r, const Instance& in) { return ga(e, r, in, c); }, true});
        c.variant = Variant::KeysUniform; c.lns_peak = false;
        m.push_back({"ga_keys_rndwin", FitMode::Peak, [c](Eval& e, Rng& r, const Instance& in) { return ga(e, r, in, c); }, true});
    }
    for (Fos f : {Fos::Univariate, Fos::Structural, Fos::Learned, Fos::RandomStruct, Fos::RandomLearned}) {
        GomeaConfig c;
        c.pop = 8; c.fos = f;
        m.push_back({"gomea_fos" + std::to_string(int(f)), FitMode::Peak, [c](Eval& e, Rng& r, const Instance& in) { return gomea(e, r, in, c); }, true});
    }
    {
        GomeaConfig c;
        c.pop = 8; c.fos = Fos::Learned; c.lns_k = 4; c.px = true; c.seeded = true;
        m.push_back({"gomea_full_lexi", FitMode::Lexi, [c](Eval& e, Rng& r, const Instance& in) { return gomea(e, r, in, c); }, true});
    }
    return m;
}

// T20: move_op says "legal" exactly when the moved order is legal, and leaves the order untouched otherwise.
inline void t20_move_op() {
    Rng rng(20);
    int legal_moves = 0;
    for (const Graph& g : small_test_graphs(60, 20)) {
        std::vector<int> o = random_order(g, rng);
        for (int from = 0; from < g.n; ++from)
            for (int to = 0; to < g.n; ++to) {
                std::vector<int> naive = o, moved = o;
                int v = naive[size_t(from)];
                naive.erase(naive.begin() + from);
                naive.insert(naive.begin() + to, v);
                bool ok = move_op(g, moved, from, to);
                CHECK(ok == (from != to && is_legal(g, naive)));
                CHECK(moved == (ok ? naive : o));
                legal_moves += ok;
            }
    }
    CHECK(legal_moves > 100);
}

// T21: PPX children are legal and inherit only orderings that some parent has.
inline void t21_ppx() {
    Rng rng(21);
    int differs = 0;
    for (const Graph& g : small_test_graphs(200, 21))
        for (int k = 0; k < 5; ++k) {
            std::vector<int> a = random_order(g, rng), b = random_order(g, rng), c = ppx(g, a, b, rng);
            CHECK(is_legal(g, c));
            differs += c != a && c != b;
            std::vector<int> pa(size_t(g.n)), pb(size_t(g.n)), pc(size_t(g.n));
            for (int t = 0; t < g.n; ++t) { pa[size_t(a[size_t(t)])] = t; pb[size_t(b[size_t(t)])] = t; pc[size_t(c[size_t(t)])] = t; }
            for (int i = 0; i < g.n; ++i)  // a pair both parents order the same way keeps that order
                for (int j = 0; j < g.n; ++j)
                    if (pa[size_t(i)] < pa[size_t(j)] && pb[size_t(i)] < pb[size_t(j)]) CHECK(pc[size_t(i)] < pc[size_t(j)]);
        }
    CHECK(differs > 0);
}

// T22: every method ends, stays inside its budget and scores at least one order - also on a tiny budget and on a
// graph with a single legal order.
inline void t22_methods_terminate_within_budget() {
    for (const Instance& in : search_test_instances())
        for (const NamedRun& m : all_search_methods())
            for (i64 evals : {3, 60}) {
                Rng rng(hash_mix(22, hash_str(m.name)));
                Eval e(in.g, m.mode, evals * in.g.n);
                m.run(e, rng, in);
                CHECK(e.best != INT_MAX);
                CHECK(e.steps <= e.budget);
                CHECK(is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best);
                CHECK(e.best >= in.opt);
            }
    Graph g = toy();  // the uncharged evaluation used by the "recombination is free" accounting really is free
    Eval e(g, FitMode::Peak, 100);
    e.ev(order_stock(g), nullptr, false);
    CHECK(e.steps == 0 && e.best == 13);
}

// T15: no stale fitness. Whatever a population method stores for an individual belongs to that individual's order.
inline void t15_no_stale_fitness() {
    for (const Instance& in : search_test_instances())
        for (const NamedRun& m : all_search_methods()) {
            if (!m.population) continue;
            Rng rng(hash_mix(15, hash_str(m.name)));
            Eval e(in.g, m.mode, 400 * in.g.n);
            std::vector<Ind> pop = m.run(e, rng, in);
            CHECK(!pop.empty());
            int best = INT_MAX;
            for (const Ind& x : pop) {
                std::vector<int> prof;
                CHECK(is_legal(in.g, x.order));
                CHECK(simulate(in.g, x.order, &prof) == x.fit.peak && prof == x.prof);
                if (m.mode == FitMode::Lexi) { std::sort(prof.begin(), prof.end(), std::greater<int>()); CHECK(prof == x.fit.key); }
                if (!x.keys.empty()) CHECK(decode_keys(in.g, x.keys) == x.order);
                best = std::min(best, x.fit.peak);
            }
            CHECK(best == e.best);  // elitist: the best order ever scored is still in the population
        }
}

// T23: same seed, same trace.
inline void t23_search_determinism() {
    Instance in = search_test_instances()[1];
    for (const NamedRun& m : all_search_methods()) {
        std::vector<std::pair<i64, int>> first;
        for (int rep = 0; rep < 2; ++rep) {
            Rng rng(23);
            Eval e(in.g, m.mode, 300 * in.g.n);
            m.run(e, rng, in);
            CHECK(!e.trace.empty());
            if (rep == 0) first = e.trace; else CHECK(e.trace == first);
        }
    }
}

// T24: beam search with enough budget widens until nothing is cut off, and then it is exact.
inline void t24_beam_reaches_optimum() {
    for (const Instance& in : search_test_instances()) {
        Rng rng(24);
        Eval e(in.g, FitMode::Peak, 100000000);
        beam_search(e, rng, in);
        CHECK(e.best == in.opt);
        CHECK(e.steps > in.g.n);  // the DP work was charged, not only the final evaluation
    }
}

// T25: sanity - every population method finds the toy optimum 13 within 2000 evaluations in at least 8 of 10 seeds.
inline void t25_toy_optimum() {
    Instance in = search_test_instances()[0];
    for (const NamedRun& m : all_search_methods()) {
        if (!m.population) continue;
        int hits = 0;
        for (uint64_t seed = 0; seed < 10; ++seed) {
            Rng rng(hash_mix(25, seed));
            Eval e(in.g, m.mode, 2000 * in.g.n);
            m.run(e, rng, in);
            hits += e.best == 13;
        }
        CHECK(hits >= 8);
    }
}

// T14: the linkage tree. A block-structured similarity gives back the blocks; the family has 2n - 2 subsets, each
// merge is the disjoint union of two earlier subsets; permuting labels keeps the subset sizes (size-matched control).
inline void t14_upgma_fos() {
    Rng rng(14);
    int n = 9;
    Matrix s(size_t(n), std::vector<double>(size_t(n), 0.1));
    for (int i = 0; i < n; ++i)
        for (int j = 0; j < n; ++j) s[size_t(i)][size_t(j)] = i == j ? 0.0 : (i / 3 == j / 3 ? 0.9 : 0.1);
    auto fos = upgma_fos(s, rng);
    CHECK(int(fos.size()) == 2 * n - 2);
    auto has = [&](std::vector<int> want) {
        for (auto f : fos) { std::sort(f.begin(), f.end()); if (f == want) return true; }
        return false;
    };
    CHECK(has({0, 1, 2}) && has({3, 4, 5}) && has({6, 7, 8}));
    for (int i = 0; i < n; ++i) CHECK(has({i}));
    for (size_t k = size_t(n); k < fos.size(); ++k) {  // merges come after the singletons, each from two earlier subsets
        bool found = false;
        for (size_t a = 0; a < k && !found; ++a)
            for (size_t b = a + 1; b < k && !found; ++b) {
                std::vector<int> u = fos[a];
                u.insert(u.end(), fos[b].begin(), fos[b].end());
                std::sort(u.begin(), u.end());
                std::vector<int> f = fos[k];
                std::sort(f.begin(), f.end());
                found = u == f && std::adjacent_find(u.begin(), u.end()) == u.end();
            }
        CHECK(found);
    }
    auto shuffled = permute_labels(fos, n, rng);
    CHECK(shuffled.size() == fos.size());
    bool changed = false;
    for (size_t k = 0; k < fos.size(); ++k) {
        CHECK(shuffled[k].size() == fos[k].size());
        std::vector<int> a = fos[k], b = shuffled[k];
        std::sort(a.begin(), a.end()); std::sort(b.begin(), b.end());
        CHECK(std::adjacent_find(b.begin(), b.end()) == b.end());
        changed = changed || a != b;
    }
    CHECK(changed);
}

// T27: similarity matrices are symmetric, finite, in [0, 1], zero on the diagonal - also when every order agrees (p = 0 or 1).
inline void t27_dependency_matrices() {
    Rng rng(27);
    auto check = [](const Matrix& m, int n) {
        CHECK(int(m.size()) == n);
        for (int i = 0; i < n; ++i) {
            CHECK(m[size_t(i)][size_t(i)] == 0.0);
            for (int j = 0; j < n; ++j) {
                double x = m[size_t(i)][size_t(j)];
                CHECK(x == x && x >= 0.0 && x <= 1.0 && x == m[size_t(j)][size_t(i)]);
            }
        }
    };
    for (const Graph& g : small_test_graphs(40, 27)) {
        check(dependency_structural(g), g.n);
        std::vector<std::vector<int>> orders;
        for (int k = 0; k < 12; ++k) orders.push_back(random_order(g, rng));
        std::vector<const std::vector<int>*> ptr;
        for (const auto& o : orders) ptr.push_back(&o);
        check(dependency_learned(g, ptr), g.n);
        check(dependency_learned(g, {&orders[0], &orders[0]}), g.n);  // identical orders: every p is 0 or 1
        Matrix le = linkage_empirical(g, 6, rng);
        check(le, g.n);
    }
    Graph g = toy();  // producer-consumer pairs are the strongest structural links
    Matrix s = dependency_structural(g);
    CHECK(s[1][2] == 0.5 && s[0][1] == 0.5 && s[1][3] < 0.5 && s[2][4] < s[1][2]);
}

// T28: every mixing trial advances the budget, also one that decodes to the same order (building a candidate
// is work). Otherwise a converged population spins almost for free and a run takes hours.
inline void t28_gom_trials_are_charged() {
    for (const Instance& in : search_test_instances())
        for (Fos f : {Fos::Univariate, Fos::Learned, Fos::Structural}) {
            GomeaConfig c;
            c.pop = 8; c.fos = f;
            Rng rng(28);
            const i64 evals = 3000;
            Eval e(in.g, FitMode::Peak, evals * in.g.n);
            std::vector<std::pair<std::string, double>> stats;
            stats_sink() = &stats;
            gomea(e, rng, in, c);
            stats_sink() = nullptr;
            double trials = -1;
            for (const auto& s : stats) if (s.first == "gom_trials") trials = s.second;
            CHECK(trials >= 0 && trials <= double(evals));
        }
}

// T31: graph files. A written graph reads back identically; every malformed line is refused with its line number.
inline void t31_read_graph() {
    const std::string path = (std::filesystem::temp_directory_path() / "peakmem_t31.txt").string();
    auto read_text = [&](const std::string& text, Graph& g, std::string& err) {
        { std::ofstream f(path, std::ios::binary); f << text; }
        return read_graph(path, g, err);
    };
    Graph t = toy();
    std::string text = "# toy\n\n";
    for (int v = 0; v < t.n; ++v) {
        text += t.name[size_t(v)] + " " + std::to_string(t.size[size_t(v)]);
        for (int u : t.pred[size_t(v)]) text += " " + t.name[size_t(u)];
        text += "   # comment\n";
    }
    Graph g;
    std::string err;
    CHECK(read_text(text, g, err) && g.n == t.n && g.hash() == t.hash() && g.name == t.name);
    const std::pair<const char*, const char*> bad[] = {
        {"a 1\nb 2 c\n", ":2: input \"c\""}, {"a 1\na 2\n", ":2: op \"a\" is defined twice"}, {"a -1\n", ":1: size must be"},
        {"a\n", ":1: missing size"}, {"a 1x\n", ":1: size must be"}, {"# nothing\n", "no ops"}, {"a 1073741824\nb 1 a\n", ":2: sizes add up"},
    };
    for (const auto& [file, msg] : bad) {
        Graph h;
        CHECK(!read_text(file, h, err) && err.find(msg) != std::string::npos);
    }
    std::filesystem::remove(path);
}

// T32: arena plan. Lifetimes give back the simulator's profile; tensors live at the same step never share an
// address; arena >= live peak. Equality on chains does NOT hold for greedy by size (hand example below); there the
// arena stays within 3/2 of the peak. Why: a chain tensor overlaps only its two neighbours, and a neighbour placed
// above 0 sits at least its own size high, which is at least the size of anything placed after it. So a tensor ends
// above the peak only if one neighbour is at 0 and the other ends at most at the peak; it then ends at most at
// peak + its size, and its size is at most half the peak (it is no larger than the neighbour it is live with).
inline void t32_arena() {
    auto plan = [](const Graph& g, const std::vector<int>& o) {
        Arena a = arena_plan(g, o);
        std::vector<int> prof;
        int peak = simulate(g, o, &prof), top = 0;
        for (int t = 0; t < g.n; ++t) {
            int live = 0;
            for (int v = 0; v < g.n; ++v) if (a.start[size_t(v)] <= t && t <= a.end[size_t(v)]) live += g.size[size_t(v)];
            CHECK(live == prof[size_t(t)]);
        }
        for (int u = 0; u < g.n; ++u) {
            CHECK(a.offset[size_t(u)] >= 0);
            top = std::max(top, a.offset[size_t(u)] + g.size[size_t(u)]);
            for (int v = u + 1; v < g.n; ++v) {
                bool time = a.start[size_t(u)] <= a.end[size_t(v)] && a.start[size_t(v)] <= a.end[size_t(u)];
                bool addr = a.offset[size_t(u)] < a.offset[size_t(v)] + g.size[size_t(v)] && a.offset[size_t(v)] < a.offset[size_t(u)] + g.size[size_t(u)];
                CHECK(!(time && addr));
            }
        }
        CHECK(a.size == top && a.size >= peak);
        return std::make_pair(a.size, peak);
    };
    Rng rng(32);
    std::vector<Graph> gs = small_test_graphs(60, 32);
    gs.push_back(gen_randwire(60, SizeDist::Skewed, rng));
    gs.push_back(gen_cells(60, 8, 3, SizeDist::Uniform, rng));
    gs.push_back(gen_layered(60, 4, SizeDist::Shapes, rng));
    for (const Graph& g : gs)
        for (int k = 0; k < 5; ++k) plan(g, random_order(g, rng));
    for (int i = 0; i < 300; ++i) {
        Graph g = gen_chain(2 + int(rng.below(30)), SizeDist(i % 3), rng);
        auto [arena, peak] = plan(g, order_stock(g));
        CHECK(2 * arena <= 3 * peak);
    }
    // Chain sizes 8 3 5 10: lifetimes [0,1] [1,2] [2,3] [3,3], profile 8 11 8 15, peak 15. Largest first: v3 at 0;
    // v0 at 0 (never live with v3); v2 is live with v3, so at 10; v1 is live with v0 [0,8) and v2 [10,15), the gap
    // [8,10) is too small, so at 15. Arena 18 (even tensors at the bottom, odd ones at the top would fit in 15).
    Graph ch;
    for (int s : {8, 3, 5, 10}) ch.add(op_name(ch.n), s, ch.n ? std::vector<int>{ch.n - 1} : std::vector<int>{});
    CHECK(plan(ch, order_stock(ch)) == std::make_pair(18, 15));
    CHECK((arena_plan(ch, order_stock(ch)).offset == std::vector<int>{0, 15, 10, 0}));
    // Toy, best order In A1 A2 B1 B2 C1 C2 Mix (peak 13, profile 4 12 13 11 13 12 9 7). Lifetimes: In [0,5], A1 [1,2],
    // A2 [2,7], B1 [3,4], B2 [4,7], C1 [5,6], C2 [6,7], Mix [7,7]. Placed by size: A1 (8) at 0; B1 (6) and C1 (5) at 0
    // (not live with A1 or each other); In (4) is live with all three, so at 8; Mix (3) at 0; B2 (2) is live with B1,
    // C1, Mix (all from 0, up to 6) and In [8,12): fits at 6; A2 (1, starts before C2) is live with every tensor
    // placed so far, which fill [0,12) without a gap: at 12; C2 (1) is live with C1 [0,5), Mix [0,3), B2 [6,8), A2: fits at 5. Arena 13.
    Graph g = toy();
    std::vector<int> o = order_by_names(g, {"In", "A1", "A2", "B1", "B2", "C1", "C2", "Mix"});
    CHECK(plan(g, o) == std::make_pair(13, 13));
    CHECK((arena_plan(g, o).offset == std::vector<int>{8, 0, 12, 0, 6, 0, 5, 0}));  // ids: In A1 A2 B1 B2 C1 C2 Mix
    // the polish never raises the peak or the arena, and keeps the order legal
    for (size_t i = 0; i < 12; ++i) {
        const Graph& h = gs[i];
        std::vector<int> start = random_order(h, rng);
        int kept = 0;
        std::vector<int> p = arena_polish(h, start, rng, 300, &kept);
        CHECK(is_legal(h, p) && simulate(h, p) <= simulate(h, start) && arena_plan(h, p).size <= arena_plan(h, start).size);
        CHECK(kept > 0 || p == start);
    }
}

inline bool run_selftests_search(const char* only = nullptr) {
    static const std::vector<SelfTest> t{
        {"t28", t28_gom_trials_are_charged}, {"t31", t31_read_graph},
        {"t20", t20_move_op}, {"t21", t21_ppx}, {"t22", t22_methods_terminate_within_budget}, {"t15", t15_no_stale_fitness},
        {"t23", t23_search_determinism}, {"t24", t24_beam_reaches_optimum}, {"t25", t25_toy_optimum},
        {"t14", t14_upgma_fos}, {"t27", t27_dependency_matrices}, {"t32", t32_arena},
    };
    bool ran = false;
    for (const auto& x : t)
        if (!only || std::strcmp(only, x.name) == 0) { x.fn(); ran = true; }
    return ran;
}
