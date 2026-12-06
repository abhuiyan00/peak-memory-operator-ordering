// Search experiments E2..E7. Each writes <exp>_runs.csv / _trace.csv / _stats.csv plus its own diagnostics.
// Diagnostics marked "not budgeted" call simulate() directly: they describe the landscape, they are not a method.
#pragma once
#include "gomea.hpp"
#include "solve.hpp"
#include <array>
#include <tuple>

inline void run_tier(const Ctx& c, const std::string& exp, int n, const std::vector<Method>& methods, std::vector<RunResult>& all) {
    auto r = run_jobs(exp, tier(c, n), methods, tier_runs(c, n), [&](const Instance& in) { return budget_steps(c, in); }, c.opt.seed, c.opt.threads);
    all.insert(all.end(), std::make_move_iterator(r.begin()), std::make_move_iterator(r.end()));
}
inline std::vector<const Instance*> tiers_of(const Ctx& c, std::initializer_list<int> ns) {
    std::vector<const Instance*> v;
    for (int n : ns) for (const Instance* in : tier(c, n)) v.push_back(in);
    return v;
}
// Not budgeted: a short accept-equal insertion climb, used to get "good" orders for diagnostics.
inline std::vector<int> improved_order(const Graph& g, std::vector<int> o, Rng& rng, int proposals) {
    int peak = simulate(g, o);
    for (int it = 0; it < proposals; ++it) {
        std::vector<int> c = o;
        if (!random_insertion(g, c, rng)) continue;
        int p = simulate(g, c);
        if (p <= peak) { o = std::move(c); peak = p; }
    }
    return o;
}
// Runs fn(i) for every instance on all threads; rows are collected per instance so the file order never depends on timing.
template <class Fn> void for_instances(const Ctx& c, const std::vector<const Instance*>& insts, Fn fn) {
    int total = int(insts.size());
#pragma omp parallel for schedule(dynamic) num_threads(c.opt.threads)
    for (int i = 0; i < total; ++i) fn(size_t(i), *insts[size_t(i)]);
}

// ---------------------------------------------------------------- E2: does the score notice a nudge?
inline void e2(const Ctx& c) {
    const std::string dir = c.opt.out;
    // (i) census of neighbours: better / equal / worse under three fitness definitions (not budgeted)
    auto insts = tiers_of(c, {24, 50});
    struct Count { i64 better = 0, equal = 0, worse = 0; };
    // [instance][state][neighbourhood][fitness]
    std::vector<std::array<std::array<std::array<Count, 3>, 2>, 3>> counts(insts.size());
    for_instances(c, insts, [&](size_t idx, const Instance& in) {
        const Graph& g = in.g;
        Rng rng(hash_mix(hash_mix(c.opt.seed, hash_str(in.id)), hash_str("e2_census")));
        std::vector<std::pair<int, std::vector<int>>> states;  // (state kind, order)
        for (int s = 0; s < 20; ++s) states.emplace_back(0, random_order(g, rng));
        states.emplace_back(1, in.ref_order);
        for (int s = 0; s < 5; ++s) states.emplace_back(2, improved_order(g, random_order(g, rng), rng, 2000));
        auto fits = [&](const std::vector<int>& o) {
            std::array<Fit, 3> f;
            std::vector<int> prof;
            int peak = simulate(g, o, &prof), sum = 0;
            for (int x : prof) sum += x;
            f[0].peak = f[1].peak = f[2].peak = peak;
            f[2].key.assign(1, sum);
            std::sort(prof.begin(), prof.end(), std::greater<int>());
            f[1].key = std::move(prof);
            return f;
        };
        for (const auto& [kind, x] : states) {
            auto fx = fits(x);
            for (int from = 0; from < g.n; ++from)
                for (int to = 0; to < g.n; ++to) {
                    if (to == from - 1) continue;  // same order as moving the neighbour forward: count each neighbour once
                    std::vector<int> y = x;
                    if (!move_op(g, y, from, to)) continue;
                    auto fy = fits(y);
                    for (int nb = 0; nb < 2; ++nb) {
                        if (nb == 0 && to != from + 1) continue;  // 0 = adjacent swap, 1 = insertion
                        for (size_t m = 0; m < 3; ++m) {
                            int cmp = cmp_fit(fy[m], fx[m]);
                            Count& k = counts[idx][size_t(kind)][size_t(nb)][m];
                            (cmp < 0 ? k.better : cmp == 0 ? k.equal : k.worse)++;
                        }
                    }
                }
        }
    });
    {
        Csv out(dir + "/e2_neigh.csv", "instance_id,state,neighbourhood,fitness,better,equal,worse");
        const char* state[] = {"random", "heuristic", "local_opt"};
        const char* nb[] = {"swap", "insert"};
        const char* fit[] = {"peak", "lexi", "peaksum"};
        for (size_t i = 0; i < insts.size(); ++i)
            for (size_t s = 0; s < 3; ++s)
                for (size_t b = 0; b < 2; ++b)
                    for (size_t m = 0; m < 3; ++m) {
                        const Count& k = counts[i][s][b][m];
                        out.row("%s,%s,%s,%s,%lld,%lld,%lld", insts[i]->id.c_str(), state[s], nb[b], fit[m], k.better, k.equal, k.worse);
                    }
    }
    // (ii) local search under each rule. Leximax (C1) must beat "accept equal", judged on the true peak.
    std::vector<Method> ms{
        make_ls("ls_swap_strict", false, false), make_ls("ls_swap_equal", false, true),
        make_ls("ls_insert_strict", true, false), make_ls("ls_insert_equal", true, true),
        make_ls("ls_swap_lexi", false, false, FitMode::Lexi), make_ls("ls_insert_lexi", true, false, FitMode::Lexi),
        make_ls("ls_insert_peaksum", true, false, FitMode::PeakSum),
    };
    std::vector<RunResult> all;
    for (int n : {24, 50}) run_tier(c, "e2", n, ms, all);
    write_runs(dir, "e2", all);
}

// ---------------------------------------------------------------- E3: baseline ladder, priorities versus orders
inline void e3(const Ctx& c) {
    const std::string dir = c.opt.out;
    auto with_pop = [](Variant v, int pop, bool seeded = false) { GaConfig g; g.variant = v; g.pop = pop; g.seeded = seeded; return g; };
    std::vector<Method> ms{
        {"random_search", FitMode::Peak, random_search}, {"greedy_multistart", FitMode::Peak, greedy_multistart}, {"beam_search", FitMode::Peak, beam_search},
        make_ls("ls_insert_equal", true, true),
        make_brkga("brkga_p32", 32), make_brkga("brkga_p128", 128),
        make_ga("ga_keys_p32", with_pop(Variant::KeysUniform, 32)), make_ga("ga_keys_p128", with_pop(Variant::KeysUniform, 128)),
        make_ga("ga_ppx_p32", with_pop(Variant::OrderPPX, 32)), make_ga("ga_ppx_p128", with_pop(Variant::OrderPPX, 128)),
        make_brkga("brkga_p32_seeded", 32, true), make_ga("ga_ppx_p32_seeded", with_pop(Variant::OrderPPX, 32, true)),
    };
    std::vector<RunResult> all;
    for (int n : {24, 50, 100}) run_tier(c, "e3", n, ms, all);
    write_runs(dir, "e3", all);

    // Key redundancy (not budgeted): how often does changing one key leave the decoded order unchanged,
    // and how often does a random key vector decode straight to an optimal order?
    auto insts = tiers_of(c, {24, 50, 100});
    std::vector<std::pair<double, double>> red(insts.size());
    for_instances(c, insts, [&](size_t idx, const Instance& in) {
        Rng rng(hash_mix(hash_mix(c.opt.seed, hash_str(in.id)), hash_str("e3_redundancy")));
        const int trials = 2000;
        int same = 0, at_opt = 0;
        for (int t = 0; t < trials; ++t) {
            std::vector<double> key(size_t(in.g.n));
            for (double& k : key) k = rng.real();
            std::vector<int> o = decode_keys(in.g, key);
            at_opt += simulate(in.g, o) == in.opt;
            key[rng.below(uint32_t(in.g.n))] = rng.real();
            same += decode_keys(in.g, key) == o;
        }
        red[idx] = {double(same) / trials, double(at_opt) / trials};
    });
    Csv out(dir + "/e3_redundancy.csv", "instance_id,share_key_resample_no_change,share_random_keys_at_optimum");
    for (size_t i = 0; i < insts.size(); ++i) out.row("%s,%.4f,%.4f", insts[i]->id.c_str(), red[i].first, red[i].second);
}

// ---------------------------------------------------------------- E4: when does stitching (PX-peak) help?
inline void e4(const Ctx& c) {
    const std::string dir = c.opt.out;
    // (i) diagnostic without any optimiser (not budgeted): gain rate by parent quality.
    auto insts = tiers_of(c, {24, 50, 100});
    int extra = 0;  // decomposable best case, labelled as such in the guide: every order passes the cell joints
    for (const auto& in : c.inst)
        if (in.cell == "cells1-n50-uniform" && in.role == "test" && extra < (c.opt.quick ? 2 : 5)) { insts.push_back(&in); ++extra; }
    struct Row { int parents = 0, pairs = 0, gains = 0, best_parent = 0, multi = 0; double shared = 0, gain_pct = 0; };
    std::vector<std::array<Row, 3>> rows(insts.size());
    for_instances(c, insts, [&](size_t idx, const Instance& in) {
        const Graph& g = in.g;
        Rng rng(hash_mix(hash_mix(c.opt.seed, hash_str(in.id)), hash_str("e4_diag")));
        Zobrist zb(g);
        for (size_t src = 0; src < 3; ++src) {
            std::vector<std::vector<int>> ord;
            if (src == 0) for (int k = 0; k < 16; ++k) ord.push_back(random_order(g, rng));
            if (src == 1) for (int k = 0; k < 16; ++k) ord.push_back(improved_order(g, random_order(g, rng), rng, 3000));
            if (src == 2) {
                GaConfig cfg;
                cfg.pop = 16;
                Eval e(g, FitMode::Peak, budget_steps(c, in) / 10);
                for (const Ind& x : ga(e, rng, in, cfg)) ord.push_back(x.order);
            }
            std::vector<std::vector<int>> prof(ord.size());
            std::vector<int> peak(ord.size());
            for (size_t k = 0; k < ord.size(); ++k) peak[k] = simulate(g, ord[k], &prof[k]);
            Row& r = rows[idx][src];
            r.parents = int(ord.size());
            r.best_parent = *std::min_element(peak.begin(), peak.end());
            for (size_t a = 0; a < ord.size(); ++a)
                for (size_t b = a + 1; b < ord.size(); ++b) {
                    PxResult px = px2(g, zb, ord[a], prof[a], ord[b], prof[b]);
                    int best = std::min(peak[a], peak[b]);
                    ++r.pairs;
                    r.shared += px.blocks - 1;
                    if (px.peak < best) { ++r.gains; r.gain_pct += 100.0 * double(best - px.peak) / double(best); }
                }
            std::vector<const std::vector<int>*> po, pp;
            for (size_t k = 0; k < ord.size(); ++k) { po.push_back(&ord[k]); pp.push_back(&prof[k]); }
            r.multi = pxk(g, zb, po, pp).peak;
        }
    });
    {
        Csv out(dir + "/e4_px.csv", "instance_id,family,source,parents,pairs,mean_shared_interior,forced_interior,strict_gain_pairs,mean_gain_pct_when_gain,best_parent_peak,multi_parent_peak,opt");
        const char* src[] = {"random", "local_opt", "ga_pop"};
        for (size_t i = 0; i < insts.size(); ++i)
            for (size_t s = 0; s < 3; ++s) {
                const Row& r = rows[i][s];
                out.row("%s,%s,%s,%d,%d,%.3f,%d,%d,%.3f,%d,%d,%d", insts[i]->id.c_str(), insts[i]->family.c_str(), src[s], r.parents, r.pairs,
                        r.pairs ? r.shared / r.pairs : 0.0, insts[i]->forced, r.gains, r.gains ? r.gain_pct / r.gains : 0.0, r.best_parent, r.multi, insts[i]->opt);
            }
    }
    // (ii) PX-peak inside the GA skeleton, against PPX and the two controls; "_free" = recombination not charged.
    auto v = [](Variant var, bool free = false) { GaConfig g; g.variant = var; g.pop = 32; g.px_free = free; return g; };
    std::vector<Method> ms{
        make_ga("ga_ppx_p32", v(Variant::OrderPPX)), make_ga("ga_px_p32", v(Variant::OrderPX)), make_ga("ga_copybetter_p32", v(Variant::OrderCopyBetter)),
        make_ga("ga_randblock_p32", v(Variant::OrderRandBlock)), make_ga("ga_px_p32_free", v(Variant::OrderPX, true)),
    };
    std::vector<RunResult> all;
    for (int n : {24, 50}) run_tier(c, "e4", n, ms, all);
    write_runs(dir, "e4", all);
}

// ---------------------------------------------------------------- E6: exact window around the peak (C3)
inline void e6(const Ctx& c) {
    auto lns = [](int k, bool peak) { GaConfig g; g.pop = 32; g.lns_k = k; g.lns_peak = peak; return g; };
    std::vector<Method> ms{
        make_ga("ga_ppx_p32", lns(0, true)), make_ga("ga_ppx_p32_lns6", lns(6, true)), make_ga("ga_ppx_p32_lns10", lns(10, true)),
        make_ga("ga_ppx_p32_rndwin10", lns(10, false)), make_lns_only("lns_only_peak10", 10, true), make_lns_only("lns_only_rndwin10", 10, false),
    };
    std::vector<RunResult> all;
    run_tier(c, "e6", 100, ms, all);
    ms.push_back(make_ga("ga_ppx_p32_lns14", lns(14, true)));  // width 14 only where it stays cheap
    run_tier(c, "e6", 50, ms, all);
    write_runs(c.opt.out, "e6", all);
}

// ---------------------------------------------------------------- E5: is there linkage, and does knowing it help? (C4)
inline void e5(const Ctx& c) {
    const std::string dir = c.opt.out;
    std::vector<Method> ms;
    for (int pop : {16, 32})
        for (auto [name, kind] : std::initializer_list<std::pair<const char*, Fos>>{
                 {"gom_univariate", Fos::Univariate}, {"gom_structural", Fos::Structural}, {"gom_learned", Fos::Learned},
                 {"gom_random_struct", Fos::RandomStruct}, {"gom_random_learned", Fos::RandomLearned}}) {
            GomeaConfig g;
            g.pop = pop; g.fos = kind;
            ms.push_back(make_gomea(std::string(name) + "_p" + std::to_string(pop), g));
        }
    std::vector<RunResult> all;
    for (int n : {24, 50, 100}) run_tier(c, "e5", n, ms, all);
    write_runs(dir, "e5", all);

    // Linkage matrices (not budgeted, exploratory): does measured linkage follow the graph, or only precedence?
    std::vector<Instance> owned;
    owned.emplace_back();
    owned.back().id = "toy"; owned.back().family = "toy"; owned.back().g = toy(); owned.back().n = 8;
    prepare(owned.back(), c.dp_cap());
    std::vector<const Instance*> insts{&owned.back()};
    for (const auto& s : pick_cells(c, 24)) {
        int taken = 0;
        for (const auto& in : c.inst) if (in.cell == s.cell && in.role == "test" && taken < 2) { insts.push_back(&in); ++taken; }
    }
    struct M { Matrix emp, learned, structural; std::vector<std::vector<char>> comparable; };
    std::vector<M> mats(insts.size());
    for_instances(c, insts, [&](size_t idx, const Instance& in) {
        const Graph& g = in.g;
        Rng rng(hash_mix(hash_mix(c.opt.seed, hash_str(in.id)), hash_str("e5_linkage")));
        M& m = mats[idx];
        m.emp = linkage_empirical(g, c.opt.quick ? 10 : 60, rng);
        m.structural = dependency_structural(g);
        GomeaConfig cfg;
        cfg.pop = 64; cfg.fos = Fos::Univariate;
        Eval e(g, FitMode::Peak, i64(200) * g.n * g.n);
        std::vector<Ind> pop = gomea(e, rng, in, cfg);
        std::vector<const std::vector<int>*> orders;
        for (const Ind& x : pop) orders.push_back(&x.order);
        m.learned = dependency_learned(g, orders);
        m.comparable.assign(size_t(g.n), std::vector<char>(size_t(g.n), 0));
        for (int v = 0; v < g.n; ++v)  // ancestors by creation order
            for (int u : g.pred[size_t(v)]) {
                m.comparable[size_t(v)][size_t(u)] = 1;
                for (int a = 0; a < g.n; ++a) if (m.comparable[size_t(u)][size_t(a)]) m.comparable[size_t(v)][size_t(a)] = 1;
            }
    });
    Csv out(dir + "/e5_linkage.csv", "instance_id,i,j,name_i,name_j,empirical,learned,structural,edge,comparable");
    for (size_t k = 0; k < insts.size(); ++k) {
        const Graph& g = insts[k]->g;
        for (int i = 0; i < g.n; ++i)
            for (int j = i + 1; j < g.n; ++j) {
                bool edge = std::binary_search(g.pred[size_t(j)].begin(), g.pred[size_t(j)].end(), i);
                out.row("%s,%d,%d,%s,%s,%.4f,%.4f,%.4f,%d,%d", insts[k]->id.c_str(), i, j, g.name[size_t(i)].c_str(), g.name[size_t(j)].c_str(),
                        mats[k].emp[size_t(i)][size_t(j)], mats[k].learned[size_t(i)][size_t(j)], mats[k].structural[size_t(i)][size_t(j)], int(edge),
                        int(mats[k].comparable[size_t(j)][size_t(i)]));
            }
    }
}

// ---------------------------------------------------------------- E7: what carries the result? (ablation)
// Two skeletons, each with add-one-in and leave-one-out. The "full method" of the confirmatory contrast against
// BRKGA was fixed before the runs: GOMEA with learned linkage + PX-peak + peak window (k = 10) + leximax.
inline void e7(const Ctx& c) {
    auto ga_cfg = [](bool px, bool lns) { GaConfig g; g.pop = 32; g.variant = px ? Variant::OrderPX : Variant::OrderPPX; g.lns_k = lns ? 10 : 0; return g; };
    auto gom_cfg = [](Fos f, bool px, bool lns) { GomeaConfig g; g.pop = 32; g.fos = f; g.px = px; g.lns_k = lns ? 10 : 0; return g; };
    const FitMode P = FitMode::Peak, L = FitMode::Lexi;
    std::vector<Method> core{
        make_gomea("gom_full", gom_cfg(Fos::Learned, true, true), L), make_gomea("gom_base", gom_cfg(Fos::Learned, false, false), P),
        make_ga("ga_full", ga_cfg(true, true), L), make_ga("ga_base", ga_cfg(false, false), P),
        make_brkga("brkga_p32", 32), make_lns_only("lns_only_peak10", 10, true), {"beam_search", P, beam_search},
    };
    std::vector<Method> ablation{
        make_ga("ga_plus_lexi", ga_cfg(false, false), L), make_ga("ga_plus_px", ga_cfg(true, false), P), make_ga("ga_plus_lns", ga_cfg(false, true), P),
        make_ga("ga_full_minus_lexi", ga_cfg(true, true), P), make_ga("ga_full_minus_px", ga_cfg(false, true), L), make_ga("ga_full_minus_lns", ga_cfg(true, false), L),
        make_gomea("gom_plus_lexi", gom_cfg(Fos::Learned, false, false), L), make_gomea("gom_plus_px", gom_cfg(Fos::Learned, true, false), P),
        make_gomea("gom_plus_lns", gom_cfg(Fos::Learned, false, true), P),
        make_gomea("gom_full_minus_lexi", gom_cfg(Fos::Learned, true, true), P), make_gomea("gom_full_minus_px", gom_cfg(Fos::Learned, false, true), L),
        make_gomea("gom_full_minus_lns", gom_cfg(Fos::Learned, true, false), L),
        make_gomea("gom_full_minus_linkage", gom_cfg(Fos::Univariate, true, true), L),      // single-op groups
        make_gomea("gom_full_random_linkage", gom_cfg(Fos::RandomLearned, true, true), L),  // size-matched random groups
    };
    std::vector<RunResult> all;
    run_tier(c, "e7", 100, core, all);  // scale tier: core methods only (run time)
    core.insert(core.end(), ablation.begin(), ablation.end());
    run_tier(c, "e7", 50, core, all);
    write_runs(c.opt.out, "e7", all);
}

// ---------------------------------------------------------------- E8: beyond the exact wall, and real networks (exploratory)
// The graphs E2-E7 could not score: test graphs whose exact DP hit the state cap (randomly wired at 100 and 200 ops,
// pumpkins at 200), plus the real-network graphs in --graphs (default graphs/*.txt). Scored against the best certified
// bound - the optimum where the DP finished, else max(simple, forward trap, reverse trap) - so (ref - peak) /
// (ref - bound) never overstates the share of headroom closed, and peak == bound certifies an order optimal.
inline void e8(const Ctx& c) {
    std::vector<Instance> nets;  // not part of the 936-graph manifest: prepared here
    if (std::filesystem::is_directory(c.opt.graphs)) {
        std::vector<std::filesystem::path> files;
        for (const auto& f : std::filesystem::directory_iterator(c.opt.graphs)) if (f.path().extension() == ".txt") files.push_back(f.path());
        std::sort(files.begin(), files.end());
        for (const auto& p : files) {
            Instance in;
            std::string err;
            if (!read_graph(p.string(), in.g, err)) { std::fprintf(stderr, "e8: skipping %s\n", err.c_str()); continue; }
            in.id = in.cell = "net-" + p.stem().string(); in.family = "net"; in.role = "test"; in.n = in.g.n;
            nets.push_back(std::move(in));
        }
    }
#pragma omp parallel for schedule(dynamic) num_threads(c.opt.threads)
    for (int i = 0; i < int(nets.size()); ++i) prepare(nets[size_t(i)], c.dp_cap());
    std::vector<const Instance*> insts;
    for (const auto& [fam, n, want] : std::initializer_list<std::tuple<const char*, int, int>>{{"randwire", 100, 5}, {"randwire", 200, 2}, {"pumpkin", 200, 2}})
        for (int di = 0; di < 3; ++di) {
            std::string cell = std::string(fam) + "-n" + std::to_string(n) + "-" + dist_name(SizeDist(di));
            int taken = 0;
            for (const auto& in : c.inst) if (in.cell == cell && in.role == "test" && in.opt < 0 && taken < want) { insts.push_back(&in); ++taken; }
        }
    for (const auto& in : nets) insts.push_back(&in);
    {
        Csv out(c.opt.out + "/e8_graphs.csv", "instance_id,family,n,edges,forced_cuts,ref,opt,opt_status,lb,lb_cut,lb_trap,dp_states,stock,bfs,dfs_rpo,post_sinks,greedy_delta,greedy_small");
        for (const Instance* in : insts) {
            int edges = 0;
            for (const auto& p : in->g.pred) edges += int(p.size());
            out.row("%s,%s,%d,%d,%d,%d,%d,%s,%d,%d,%d,%lld,%d,%d,%d,%d,%d,%d", in->id.c_str(), in->family.c_str(), in->n, edges, in->forced, in->ref, in->opt,
                    in->opt >= 0 ? "exact" : "limit", in->lb, in->lb_cut, in->lb_trap, in->dp_states, in->heur[0], in->heur[1], in->heur[2], in->heur[3], in->heur[4], in->heur[5]);
        }
    }
    GaConfig keys_win;
    keys_win.variant = Variant::KeysUniform; keys_win.pop = 32; keys_win.lns_k = 10; keys_win.lns_peak = false;
    GomeaConfig full;  // the predeclared full method of E7
    full.pop = 32; full.fos = Fos::Learned; full.px = true; full.lns_k = 10;
    std::vector<Method> ms{{"beam_search", FitMode::Peak, beam_search}, make_brkga("brkga_p32", 32), make_lns_only("lns_only_rndwin10", 10, false),
                           make_ga("ga_keys_p32_rndwin10", keys_win), make_gomea("gom_full", full, FitMode::Lexi)};
    auto rs = run_jobs("e8", insts, ms, c.opt.quick ? 2 : 5, [&](const Instance& in) { return budget_steps(c, in); }, c.opt.seed, c.opt.threads);
    write_runs(c.opt.out, "e8", rs);
}
