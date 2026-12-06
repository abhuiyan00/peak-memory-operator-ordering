// Instance manifest, job runner, CSV output, and the first experiments:
//   e0 = the toy map (all orders, all done sets)      e1 = headroom map + exact wall + retention rule
#pragma once
#include "core.hpp"
#include "exact.hpp"
#include <chrono>
#include <cmath>
#include <filesystem>

struct Opt {
    std::string out = "results";
    std::string graphs = "graphs";  // real-network graph files for e8
    uint64_t seed = 1;
    int threads = 8;
    bool quick = false;  // smoke run: fewer instances, smaller graphs
};

// The program writes its files itself, binary mode, LF line ends (a shell redirect on Windows would add a BOM or CRLF).
struct Csv {
    FILE* f;
    Csv(const std::string& path, const char* header) : f(std::fopen(path.c_str(), "wb")) {
        CHECK(f);
        std::fprintf(f, "%s\n", header);
    }
    ~Csv() {  // a failed write (disk full, failing drive) must stop the run, not leave a silently truncated file
        bool bad = std::ferror(f) != 0;
        CHECK(std::fclose(f) == 0 && !bad);
    }
    Csv(const Csv&) = delete;
    Csv& operator=(const Csv&) = delete;
    template <class... A> void row(const char* fmt, A... a) { std::fprintf(f, fmt, a...); std::fputc('\n', f); }
};
inline std::string names_of(const Graph& g, const std::vector<int>& ops) {
    std::string s;
    for (int v : ops) { if (!s.empty()) s += ' '; s += g.name[size_t(v)]; }
    return s.empty() ? "-" : s;
}
inline std::string join_ints(const std::vector<int>& v) {
    std::string s;
    for (int x : v) { if (!s.empty()) s += ' '; s += std::to_string(x); }
    return s;
}

// ---------------------------------------------------------------- instances
inline const std::vector<std::string>& heuristic_names() {
    static const std::vector<std::string> h{"stock", "bfs", "dfs_rpo", "post_sinks", "greedy_delta", "greedy_small"};
    return h;
}
struct Instance {
    std::string id, cell, family, role;  // role: test | tune
    int n = 0;
    SizeDist dist = SizeDist::Uniform;
    uint64_t gen_seed = 0;
    Graph g;
    // filled by prepare()
    std::vector<int> heur;       // peak of each heuristic, in heuristic_names() order
    int ref = 0;                 // best of the production-style heuristics (all but greedy_small): the headline reference
    std::vector<int> ref_order;
    int lb = 0;                  // simple bound (inputs + output of one op, all graph outputs)
    int lb_cut = 0, lb_trap = 0; // event-cut bound; best certified bound = max(lb, forward trap, reverse trap)
    int opt = -1;                // exact optimum; -1 if the DP hit its state cap
    std::vector<int> opt_order;
    i64 dp_states = 0, dp_steps = 0;
    int dp_max_layer = 0, forced = 0;
    double dp_ms = 0;
};

inline Graph make_graph(const std::string& family, int n, SizeDist d, Rng& r) {
    if (family == "chain") return gen_chain(n, d, r);
    if (family == "pumpkin") return gen_pumpkin(n, 4, d, r);
    if (family == "layered") return gen_layered(n, 4, d, r);
    if (family == "randwire") return gen_randwire(n, d, r);
    if (family == "cells1") return gen_cells(n, 8, 1, d, r);
    CHECK(family == "cells3");
    return gen_cells(n, 8, 3, d, r);
}

// The manifest: every graph of the pilot, generated from (master seed, instance id) only.
inline std::vector<Instance> make_instances(const Opt& o) {
    std::vector<Instance> out;
    const std::vector<int> sizes = o.quick ? std::vector<int>{24, 50} : std::vector<int>{24, 50, 100, 200};
    const int n_test = o.quick ? 2 : 10, n_tune = o.quick ? 1 : 3;
    for (const char* fam : {"chain", "pumpkin", "layered", "randwire", "cells1", "cells3"})
        for (int n : sizes)
            for (int di = 0; di < 3; ++di)
                for (int k = 0; k < n_test + n_tune; ++k) {
                    Instance in;
                    in.family = fam; in.n = n; in.dist = SizeDist(di);
                    in.role = k < n_test ? "test" : "tune";
                    in.cell = in.family + "-n" + std::to_string(n) + "-" + dist_name(in.dist);
                    char tag[16];
                    std::snprintf(tag, sizeof tag, "-%c%02d", k < n_test ? 't' : 'u', k < n_test ? k : k - n_test);
                    in.id = in.cell + tag;
                    in.gen_seed = hash_mix(o.seed, hash_str(in.id));
                    Rng r(in.gen_seed);
                    in.g = make_graph(in.family, n, in.dist, r);
                    out.push_back(std::move(in));
                }
    return out;
}

inline std::vector<int> heuristic_order(const Graph& g, size_t h) {
    switch (h) {
        case 0: return order_stock(g);
        case 1: return order_bfs(g);
        case 2: return order_dfs_rpo(g);
        case 3: return order_post_sinks(g);
        case 4: return order_greedy(g, true);
        default: return order_greedy(g, false);
    }
}
// Heuristics, lower bound and exact optimum (pruned by the best heuristic, split at forced cuts).
inline void prepare(Instance& in, i64 dp_cap) {
    in.heur.clear();
    in.ref = INT_MAX;
    for (size_t h = 0; h < heuristic_names().size(); ++h) {
        std::vector<int> o = heuristic_order(in.g, h);
        int p = simulate(in.g, o);
        in.heur.push_back(p);
        if (h != 5 && p < in.ref) { in.ref = p; in.ref_order = o; }
    }
    in.lb = lower_bound(in.g);
    CutBounds cb = cut_bounds(in.g);
    in.lb_cut = cb.cut;
    in.lb_trap = std::max({in.lb, cb.fwd, cb.rev});
    CHECK(in.lb_trap <= in.ref);
    in.forced = int(forced_cuts(in.g).size()) - 2;
    auto t0 = std::chrono::steady_clock::now();
    ExactResult r = exact_opt(in.g, in.ref, true, dp_cap);
    in.dp_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
    in.dp_states = r.states; in.dp_steps = r.steps; in.dp_max_layer = r.max_layer;
    if (r.exact) {
        CHECK(r.opt != INT_MAX && r.opt <= in.ref && r.opt >= in.lb_trap);
        CHECK(simulate(in.g, r.order) == r.opt);
        in.opt = r.opt; in.opt_order = r.order;
    }
}

struct Ctx {
    Opt opt;
    std::vector<Instance> inst;
    i64 dp_cap() const { return opt.quick ? 100000 : 500000; }
    const Instance* find(const std::string& id) const {
        for (const auto& in : inst) if (in.id == id) return &in;
        return nullptr;
    }
};
inline Ctx build_ctx(const Opt& o) {
    Ctx c;
    c.opt = o;
    c.inst = make_instances(o);
    int total = int(c.inst.size());
    i64 cap = c.dp_cap();
#pragma omp parallel for schedule(dynamic) num_threads(o.threads)
    for (int i = 0; i < total; ++i) prepare(c.inst[size_t(i)], cap);
    return c;
}

// ---------------------------------------------------------------- job runner
struct Method {
    std::string name;
    FitMode mode = FitMode::Peak;
    std::function<void(Eval&, Rng&, const Instance&)> run;
};
struct RunResult {
    std::string exp, instance_id, method;
    int run = 0, best = INT_MAX;
    i64 budget = 0, steps = 0, steps_at_best = 0;
    std::vector<std::pair<i64, int>> trace;
    std::vector<std::pair<std::string, double>> stats;  // free-form per-run numbers a method wants to report
};
// Thread-local side channel: a method calls report("lns_gains", 3) and the number lands in <exp>_stats.csv.
inline std::vector<std::pair<std::string, double>>*& stats_sink() {
    static thread_local std::vector<std::pair<std::string, double>>* p = nullptr;
    return p;
}
inline void report(const std::string& key, double value) { if (stats_sink()) stats_sink()->emplace_back(key, value); }

// One run = one (instance, method, run index). Runs are single-threaded; threads only spread runs.
// The seed depends on names, not on positions, so adding a method or an instance never changes other rows.
inline std::vector<RunResult> run_jobs(const std::string& exp, const std::vector<const Instance*>& insts, const std::vector<Method>& methods,
                                       int runs, const std::function<i64(const Instance&)>& budget, uint64_t master, int threads) {
    int ni = int(insts.size()), nm = int(methods.size()), total = ni * nm * runs;
    std::vector<RunResult> out(static_cast<size_t>(total));
#pragma omp parallel for schedule(dynamic) num_threads(threads)
    for (int j = 0; j < total; ++j) {
        const Instance& in = *insts[size_t(j / (nm * runs))];
        const Method& m = methods[size_t((j / runs) % nm)];
        RunResult& r = out[size_t(j)];
        r.exp = exp; r.instance_id = in.id; r.method = m.name; r.run = j % runs;
        r.budget = budget(in);
        Rng rng(hash_mix(hash_mix(hash_mix(master, hash_str(in.id)), hash_str(m.name)), uint64_t(r.run)));
        Eval e(in.g, m.mode, r.budget);
        stats_sink() = &r.stats;
        m.run(e, rng, in);
        stats_sink() = nullptr;
        // independent check of what the method claims
        CHECK(e.best != INT_MAX);
        CHECK(is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best);
        CHECK(e.best >= std::max(in.lb, in.lb_trap) && (in.opt < 0 || e.best >= in.opt));  // no method may beat a certified bound
        CHECK(e.steps <= r.budget);
        r.best = e.best; r.steps = e.steps; r.steps_at_best = e.steps_at_best; r.trace = e.trace;
    }
    return out;
}
inline void write_runs(const std::string& dir, const std::string& exp, const std::vector<RunResult>& rs) {
    Csv runs(dir + "/" + exp + "_runs.csv", "instance_id,method,run,budget_steps,steps_used,best_peak,steps_at_best");
    Csv trace(dir + "/" + exp + "_trace.csv", "instance_id,method,run,steps,best_peak");
    Csv stats(dir + "/" + exp + "_stats.csv", "instance_id,method,run,key,value");
    for (const auto& r : rs) {
        runs.row("%s,%s,%d,%lld,%lld,%d,%lld", r.instance_id.c_str(), r.method.c_str(), r.run, r.budget, r.steps, r.best, r.steps_at_best);
        for (const auto& t : r.trace) trace.row("%s,%s,%d,%lld,%d", r.instance_id.c_str(), r.method.c_str(), r.run, t.first, t.second);
        for (const auto& s : r.stats) stats.row("%s,%s,%d,%s,%.6g", r.instance_id.c_str(), r.method.c_str(), r.run, s.first.c_str(), s.second);
    }
}

// ---------------------------------------------------------------- e0: the toy map
// Everything the guide's central picture needs: all 90 orders, all 29 done sets (dots) and 56 steps (roads).
inline void e0(const Ctx& c) {
    const std::string dir = c.opt.out;
    Graph g = toy();
    {
        Csv nodes(dir + "/e0_graph_nodes.csv", "op,name,size");
        Csv edges(dir + "/e0_graph_edges.csv", "from,to");
        for (int v = 0; v < g.n; ++v) {
            nodes.row("%d,%s,%d", v, g.name[size_t(v)].c_str(), g.size[size_t(v)]);
            for (int u : g.pred[size_t(v)]) edges.row("%s,%s", g.name[size_t(u)].c_str(), g.name[size_t(v)].c_str());
        }
    }
    {
        Csv orders(dir + "/e0_toy_orders.csv", "order_id,order,peak,profile");
        std::vector<int> prof;
        int id = 0;
        for (const auto& o : enumerate_orders(g)) {
            int peak = simulate(g, o, &prof);
            orders.row("%d,%s,%d,%s", id++, names_of(g, o).c_str(), peak, join_ints(prof).c_str());
        }
    }
    IdealDP dp;
    std::vector<int> ops = order_stock(g);
    dp.build(g, std::vector<char>(size_t(g.n), 0), ops, INT_MAX, 1000000, 0);
    dp.count_paths();
    {
        // dot = done set: memory held between steps (live), lowest reachable "highest road so far" (best), ways to finish (paths)
        Csv nodes(dir + "/e0_lattice_nodes.csv", "node,layer,done,live,best_so_far,paths_to_finish");
        // road = one step: memory while it runs
        Csv edges(dir + "/e0_lattice_edges.csv", "from,to,op,mem");
        std::vector<int> base(dp.layer.size() + 1, 0);
        for (size_t t = 0; t < dp.layer.size(); ++t) base[t + 1] = base[t] + int(dp.layer[t].size());
        for (size_t t = 0; t < dp.layer.size(); ++t)
            for (size_t i = 0; i < dp.layer[t].size(); ++i) {
                const IdealDP::State& s = dp.layer[t][i];
                std::vector<int> done;
                for (int v = 0; v < g.n; ++v) if (s.m.test(v)) done.push_back(v);
                nodes.row("%d,%d,%s,%d,%d,%.0f", base[t] + int(i), int(t), names_of(g, done).c_str(), s.live, s.best, s.paths);
                for (int v = 0; v < g.n; ++v) {
                    if (!dp.ready(s.m, v)) continue;
                    int during, after;
                    dp.step(s, v, during, after);
                    Mask cm = s.m; cm.set(v);
                    edges.row("%d,%d,%s,%d", base[t] + int(i), base[t + 1] + dp.index[t + 1].at(cm), g.name[size_t(v)].c_str(), during);
                }
            }
    }
    {
        Csv base(dir + "/e0_baselines.csv", "method,peak,order");
        for (size_t h = 0; h < heuristic_names().size(); ++h) {
            std::vector<int> o = heuristic_order(g, h);
            base.row("%s,%d,%s", heuristic_names()[h].c_str(), simulate(g, o), names_of(g, o).c_str());
        }
        ExactResult r = exact_opt(g);
        base.row("exact,%d,%s", r.opt, names_of(g, r.order).c_str());
        base.row("lower_bound,%d,-", lower_bound(g));
    }
}

// ---------------------------------------------------------------- e1: headroom map, exact wall, retention rule
inline std::vector<int> quantiles(std::vector<int> v) {  // min, q10, q25, q50, q75, q90, max
    std::sort(v.begin(), v.end());
    std::vector<int> q;
    for (double p : {0.0, 0.10, 0.25, 0.50, 0.75, 0.90, 1.0}) q.push_back(v[size_t(std::llround(p * double(v.size() - 1)))]);
    return q;
}
// Retention rule, fixed before any search method runs: a cell (family, size, size distribution) is kept for the
// search experiments if every test instance was solved exactly and the best production heuristic is above the
// optimum on at least half of them.
struct CellStat { std::string cell, family; int n = 0; SizeDist dist = SizeDist::Uniform; int tests = 0, exact = 0, headroom = 0; double gap_sum = 0; };
inline std::vector<CellStat> cell_stats(const Ctx& c) {
    std::vector<CellStat> cs;
    for (const auto& in : c.inst) {
        if (in.role != "test") continue;
        if (cs.empty() || cs.back().cell != in.cell) { cs.push_back({}); cs.back().cell = in.cell; cs.back().family = in.family; cs.back().n = in.n; cs.back().dist = in.dist; }
        CellStat& s = cs.back();
        ++s.tests;
        if (in.opt >= 0) { ++s.exact; s.headroom += in.ref > in.opt; s.gap_sum += double(in.ref - in.opt) / double(in.opt); }
    }
    return cs;
}
inline bool retained(const CellStat& s) { return s.exact == s.tests && 2 * s.headroom >= s.tests; }

// Which graphs the search experiments use. Decided by rule from E1 data only (blind to every search method):
// among retained cells of size n, take each family's cell with the largest mean headroom, then the `families`
// families with the largest headroom. Returned in that order.
inline std::vector<CellStat> pick_cells(const Ctx& c, int n, int families = 3) {
    std::vector<CellStat> best;  // one per family
    for (const auto& s : cell_stats(c)) {
        if (s.n != n || !retained(s)) continue;
        auto it = std::find_if(best.begin(), best.end(), [&](const CellStat& b) { return b.family == s.family; });
        if (it == best.end()) best.push_back(s);
        else if (s.gap_sum > it->gap_sum) *it = s;
    }
    std::stable_sort(best.begin(), best.end(), [](const CellStat& a, const CellStat& b) { return a.gap_sum > b.gap_sum; });
    if (int(best.size()) > families) best.resize(size_t(families));
    return best;
}
// Tiers: S = 24 ops (ground truth, mostly easy), M = 50 ops (confirmatory), L = 100 ops (scale, exploratory).
inline int tier_instances(const Ctx& c, int n) { return c.opt.quick ? 2 : n >= 100 ? 5 : 10; }
inline int tier_runs(const Ctx& c, int n) { return c.opt.quick ? 2 : n >= 100 ? 5 : 10; }
// Test instances (role = test) or tuning instances (role = tune) of the picked cells of size n.
inline std::vector<const Instance*> tier(const Ctx& c, int n, const std::string& role = "test", int families = 3) {
    std::vector<const Instance*> out;
    for (const auto& s : pick_cells(c, n, families)) {
        int taken = 0;
        for (const auto& in : c.inst)
            if (in.cell == s.cell && in.role == role && taken < tier_instances(c, n)) { out.push_back(&in); ++taken; }
    }
    return out;
}
// Budget in step evaluations. A full evaluation costs n steps, so this is 10^4 evaluations at n <= 24,
// 500 n at n = 50 and 1000 n at n >= 100 (gene-pool mixing needs about 2n evaluations per individual per generation).
inline i64 budget_steps(const Ctx& c, const Instance& in) {
    i64 n = in.g.n, evals = n <= 24 ? 10000 : n < 100 ? 500 * n : 1000 * n;
    return (c.opt.quick ? evals / 10 : evals) * n;
}

inline void e1(const Ctx& c) {
    const std::string dir = c.opt.out;
    {
        Csv inst(dir + "/instances.csv", "instance_id,cell,family,n,edges,size_dist,role,gen_seed,graph_hash,forced_cuts,opt,opt_status,ref,lb,dp_states,dp_max_layer,dp_steps,lb_cut,lb_trap");
        Csv base(dir + "/baselines.csv", "instance_id,method,peak");
        Csv time(dir + "/timing.csv", "instance_id,dp_ms");  // wall-clock: noisy and not reproducible, kept apart from the other files
        for (const auto& in : c.inst) {
            int edges = 0;
            for (const auto& p : in.g.pred) edges += int(p.size());
            inst.row("%s,%s,%s,%d,%d,%s,%s,%llu,%llu,%d,%d,%s,%d,%d,%lld,%d,%lld,%d,%d", in.id.c_str(), in.cell.c_str(), in.family.c_str(), in.n, edges,
                     dist_name(in.dist), in.role.c_str(), static_cast<unsigned long long>(in.gen_seed), static_cast<unsigned long long>(in.g.hash()),
                     in.forced, in.opt, in.opt >= 0 ? "exact" : "limit", in.ref, in.lb, in.dp_states, in.dp_max_layer, in.dp_steps, in.lb_cut, in.lb_trap);
            for (size_t h = 0; h < in.heur.size(); ++h) base.row("%s,%s,%d", in.id.c_str(), heuristic_names()[h].c_str(), in.heur[h]);
            base.row("%s,best_of,%d", in.id.c_str(), in.ref);
            time.row("%s,%.3f", in.id.c_str(), in.dp_ms);
        }
    }
    {
        Csv cells(dir + "/cells.csv", "cell,family,n,size_dist,test_instances,solved_exactly,with_headroom,mean_headroom_pct,retained");
        for (const auto& s : cell_stats(c))
            cells.row("%s,%s,%d,%s,%d,%d,%d,%.2f,%d", s.cell.c_str(), s.family.c_str(), s.n, dist_name(s.dist), s.tests, s.exact, s.headroom,
                      s.exact ? 100.0 * s.gap_sum / double(s.exact) : 0.0, int(retained(s)));
    }
    {
        Csv tiers(dir + "/tiers.csv", "tier,n,rank,cell,instances,runs_per_instance,budget_evaluations");
        for (int n : {24, 50, 100}) {
            int rank = 0;
            for (const auto& s : pick_cells(c, n)) {
                const Instance* first = tier(c, n).empty() ? nullptr : tier(c, n)[0];
                tiers.row("%s,%d,%d,%s,%d,%d,%lld", n == 24 ? "S" : n == 50 ? "M" : "L", n, ++rank, s.cell.c_str(), tier_instances(c, n), tier_runs(c, n),
                          first ? budget_steps(c, *first) / n : 0LL);
            }
        }
    }
    // Random legal orders: how good is an order picked blindly? Two samplers, both named in the chart:
    // "keys" (decode random priorities; biased) for every graph, "uniform" (exact, from DP path counts) for n = 24.
    const int samples = c.opt.quick ? 200 : 1000;
    struct Row { std::string id, sampler; std::vector<int> q; double share_opt = 0, n_orders = 0; };
    std::vector<std::vector<Row>> rows(c.inst.size());
    int total = int(c.inst.size());
    i64 cap = c.dp_cap();
#pragma omp parallel for schedule(dynamic) num_threads(c.opt.threads)
    for (int i = 0; i < total; ++i) {
        const Instance& in = c.inst[size_t(i)];
        if (in.role != "test") continue;
        Rng rng(hash_mix(hash_mix(c.opt.seed, hash_str(in.id)), hash_str("e1_random")));
        std::vector<int> peaks;
        for (int s = 0; s < samples; ++s) peaks.push_back(simulate(in.g, random_order(in.g, rng)));
        Row a;
        a.id = in.id; a.sampler = "keys"; a.q = quantiles(peaks);
        a.share_opt = in.opt >= 0 ? double(std::count(peaks.begin(), peaks.end(), in.opt)) / double(samples) : -1;
        rows[size_t(i)].push_back(a);
        if (in.n > 24) continue;
        IdealDP dp;
        dp.build(in.g, std::vector<char>(size_t(in.g.n), 0), order_stock(in.g), INT_MAX, cap, 0);
        if (!dp.complete) continue;
        dp.count_paths();
        peaks.clear();
        for (int s = 0; s < samples; ++s) peaks.push_back(simulate(in.g, dp.sample(rng)));
        Row b;
        b.id = in.id; b.sampler = "uniform"; b.q = quantiles(peaks); b.n_orders = dp.n_orders();
        b.share_opt = double(std::count(peaks.begin(), peaks.end(), in.opt)) / double(samples);
        rows[size_t(i)].push_back(b);
    }
    Csv rnd(dir + "/e1_random.csv", "instance_id,sampler,samples,min,q10,q25,q50,q75,q90,max,share_at_optimum,legal_orders");
    for (const auto& rr : rows)
        for (const auto& r : rr)
            rnd.row("%s,%s,%d,%d,%d,%d,%d,%d,%d,%d,%.4f,%.6g", r.id.c_str(), r.sampler.c_str(), samples, r.q[0], r.q[1], r.q[2], r.q[3], r.q[4], r.q[5], r.q[6],
                    r.share_opt, r.n_orders);
}
