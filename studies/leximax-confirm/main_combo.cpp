// Leximax confirmation harness: copy of studies/exploration-2026-12-05/combos/main_combo.cpp, trimmed to run/list,
// with a graph-set argument and an optional single-instance filter. Single TU over the project headers.
//   combo run  <set> <config> <evals_per_op> <out.csv> <seed0> <count> [instance_id]   one config, serial
//   combo list <set> <out.csv>                     graph ids, hashes, ref, lb_trap (fresh: every candidate and whether selected)
// <set>: explore = the 10 randwire graphs of the exploration (master seed 1; timing pilot only)
//        fresh   = confirmatory graphs (master seed 20261206), see fresh_graphs()
#include "../../src/solve.hpp"
#include <chrono>
#define WIN32_LEAN_AND_MEAN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>  // after the project headers: its macros must not reach them
#include <psapi.h>

static double peak_ws_mb() {
    PROCESS_MEMORY_COUNTERS pmc;
    CHECK(GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof pmc));
    return double(pmc.PeakWorkingSetSize) / (1024.0 * 1024.0);
}
static double peak_commit_mb() {
    PROCESS_MEMORY_COUNTERS pmc;
    CHECK(GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof pmc));
    return double(pmc.PeakPagefileUsage) / (1024.0 * 1024.0);
}
static double secs_since(std::chrono::steady_clock::time_point t0) { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); }

// Same generation as make_instances (gen_seed = hash_mix(master, hash_str(id))), and prepare() without the exact DP.
static Instance make_one(const std::string& id, uint64_t master) {
    Instance in;
    in.id = id;
    in.family = id.substr(0, id.find('-'));
    size_t p = id.find("-n") + 2;
    in.n = std::atoi(id.c_str() + p);
    std::string dist = id.substr(id.find('-', p) + 1);
    dist = dist.substr(0, dist.find('-'));
    in.dist = dist == "uniform" ? SizeDist::Uniform : dist == "skewed" ? SizeDist::Skewed : SizeDist::Shapes;
    in.cell = in.family + "-n" + std::to_string(in.n) + "-" + dist_name(in.dist);
    in.role = "test";
    in.gen_seed = hash_mix(master, hash_str(in.id));
    Rng r(in.gen_seed);
    in.g = make_graph(in.family, in.n, in.dist, r);
    in.ref = INT_MAX;
    for (size_t h = 0; h < heuristic_names().size(); ++h) {
        std::vector<int> o = heuristic_order(in.g, h);
        int pk = simulate(in.g, o);
        in.heur.push_back(pk);
        if (h != 5 && pk < in.ref) { in.ref = pk; in.ref_order = o; }
    }
    in.lb = lower_bound(in.g);
    CutBounds cb = cut_bounds(in.g);
    in.lb_cut = cb.cut;
    in.lb_trap = std::max({in.lb, cb.fwd, cb.rev});
    CHECK(in.lb_trap <= in.ref);
    return in;
}

// Fresh graphs (pre-registered): master seed 20261206, ids randwire-n{100,200}-{uniform,skewed}-cNN, NN = 00, 01, ...
// in order; per cell the first 5 with headroom against the bound (ref > lb_trap) are selected. `all` also gets the rejects.
static const uint64_t FRESH_MASTER = 20261206;
static std::vector<Instance> fresh_graphs(std::vector<Instance>* all = nullptr) {
    std::vector<Instance> out;
    for (int n : {100, 200})
        for (const char* dist : {"uniform", "skewed"}) {
            int got = 0;
            for (int k = 0; got < 5; ++k) {
                CHECK(k < 20);
                char id[64];
                std::snprintf(id, sizeof id, "randwire-n%d-%s-c%02d", n, dist, k);
                Instance in = make_one(id, FRESH_MASTER);
                if (all) all->push_back(in);
                if (in.ref > in.lb_trap) { out.push_back(std::move(in)); ++got; }
            }
        }
    return out;
}
static std::vector<Instance> graph_set(const std::string& set) {
    if (set == "fresh") return fresh_graphs();
    CHECK(set == "explore");
    std::vector<Instance> out;
    for (const char* id : {"randwire-n100-uniform-t00", "randwire-n100-uniform-t01", "randwire-n100-uniform-t02", "randwire-n100-skewed-t00",
                           "randwire-n100-skewed-t01", "randwire-n100-skewed-t02", "randwire-n200-uniform-t00", "randwire-n200-uniform-t01",
                           "randwire-n200-skewed-t00", "randwire-n200-skewed-t01"})
        out.push_back(make_one(id, 1));
    return out;
}

// Beam search on a share of e's budget; its work and its best order count against e. Returns the beam's order.
static std::vector<int> beam_part(Eval& e, Rng& rng, const Instance& in, double share) {
    Eval eb(in.g, FitMode::Peak, i64(double(e.budget) * share));
    beam_search(eb, rng, in);
    e.charge(eb.steps);
    e.ev(eb.best_order);
    return eb.best_order;
}

// BRKGA as in ea.hpp plus one exact random window on the best individual per generation (combination 5).
static void brkga_win(Eval& e, Rng& rng, const Instance& in, int pop, int k) {
    const Graph& g = in.g;
    auto make = [&](std::vector<double> keys, Ind& out) {
        out.keys = std::move(keys);
        out.order = decode_keys(g, out.keys);
        out.fit = e.ev(out.order, &out.prof);
        return out.fit.peak != INT_MAX;
    };
    auto random_keys = [&]() { std::vector<double> kk(size_t(g.n)); for (double& x : kk) x = rng.real(); return kk; };
    std::vector<Ind> P;
    for (int i = 0; i < pop; ++i) {
        Ind x;
        if (!make(random_keys(), x)) break;
        P.push_back(std::move(x));
    }
    int elite = std::max(1, pop / 5), mutants = std::max(1, pop * 15 / 100);
    LnsStats st;
    while (!e.done() && int(P.size()) == pop) {
        std::stable_sort(P.begin(), P.end(), better);
        std::vector<Ind> next(P.begin(), P.begin() + elite);
        for (int i = elite; i < pop && !e.done(); ++i) {
            std::vector<double> kk;
            if (i >= pop - mutants) kk = random_keys();
            else {
                const Ind& a = P[rng.below(uint32_t(elite))];
                const Ind& b = P[size_t(elite) + rng.below(uint32_t(pop - elite))];
                kk.resize(size_t(g.n));
                for (size_t v = 0; v < kk.size(); ++v) kk[v] = rng.real() < 0.7 ? a.keys[v] : b.keys[v];
            }
            Ind x;
            if (!make(std::move(kk), x)) break;
            next.push_back(std::move(x));
        }
        for (size_t i = next.size(); i < size_t(pop); ++i) next.push_back(P[i]);
        P = std::move(next);
        std::stable_sort(P.begin(), P.end(), better);
        if (!e.done() && lns_step(e, rng, P[0].order, P[0].prof, P[0].fit, k, false, &st)) P[0].keys = encode(g, P[0].order);
    }
    report("lns_calls", double(st.calls));
    report("lns_gains", double(st.gains));
    report("lns_dp_steps", double(st.dp_steps));
}

static GaConfig keys_win(int k) {
    GaConfig c;
    c.variant = Variant::KeysUniform; c.pop = 32; c.lns_k = k; c.lns_peak = false;
    return c;
}
// Every config: (fitness mode, body). Names of the four e8 references match e8, so seeds match e8 runs 0..2.
static bool find_config(const std::string& name, Method& m) {
    using F = FitMode;
    auto lns_from = [](double share) {
        return [share](Eval& e, Rng& r, const Instance& in) {
            Instance s = in;
            s.ref_order = beam_part(e, r, in, share);
            lns_only(e, r, s, 10, false);
        };
    };
    std::vector<Method> all{
        {"beam_search", F::Peak, beam_search},
        make_brkga("brkga_p32", 32),
        make_lns_only("lns_only_rndwin10", 10, false),
        make_ga("ga_keys_p32_rndwin10", keys_win(10)),
        // 1. seeding
        make_ga("ga_keys_rndwin10_seedheur", [] { GaConfig c = keys_win(10); c.seeded = true; return c; }()),
        {"ga_keys_rndwin10_seedbeam25", F::Peak, [](Eval& e, Rng& r, const Instance& in) {
             Instance s = in;
             s.ref_order = beam_part(e, r, in, 0.25);
             GaConfig c = keys_win(10); c.seeded = true;
             ga(e, r, s, c);
         }},
        // 2. pipeline
        {"beam25_then_lns10", F::Peak, lns_from(0.25)},
        {"beam50_then_lns10", F::Peak, lns_from(0.50)},
        // 3. width sweep
        make_ga("ga_keys_rndwin6", keys_win(6)), make_ga("ga_keys_rndwin14", keys_win(14)), make_ga("ga_keys_rndwin18", keys_win(18)),
        // 4. leximax
        make_ga("ga_keys_rndwin10_lexi", keys_win(10), F::Lexi),
        {"lns_only_rndwin10_lexi", F::Lexi, [](Eval& e, Rng& r, const Instance& in) { lns_only(e, r, in, 10, false); }},
        // 5. BRKGA + window
        {"brkga_p32_rndwin10", F::Peak, [](Eval& e, Rng& r, const Instance& in) { brkga_win(e, r, in, 32, 10); }},
        {"none", F::Peak, nullptr},
    };
    for (auto& x : all) if (x.name == name) { m = x; return true; }
    return false;
}

static double stat_of(const std::vector<std::pair<std::string, double>>& st, const char* key) {
    for (const auto& [k, v] : st) if (k == key) return v;
    return -1;
}

static int cmd_run(const std::string& set, const std::string& cfg, i64 evals_per_op, const std::string& out, int seed0, int seeds,
                   const std::string& only) {
    Method m;
    if (!find_config(cfg, m)) { std::fprintf(stderr, "unknown config %s\n", cfg.c_str()); return 2; }
    auto t0 = std::chrono::steady_clock::now();
    std::vector<Instance> insts = graph_set(set);
    if (!only.empty()) {
        std::erase_if(insts, [&](const Instance& in) { return in.id != only; });
        if (insts.empty()) { std::fprintf(stderr, "no instance %s in set %s\n", only.c_str(), set.c_str()); return 2; }
    }
    double prep_s = secs_since(t0);
    Csv csv(out, "config,evals_per_op,instance_id,family,n,seed,ref,lb_trap,best_peak,gap_pct,closed,time_s,budget_steps,steps_used,"
                 "generations,lns_calls,lns_gains,lns_dp_steps,peak_ws_mb_so_far,peak_commit_mb_so_far");
    if (!m.run) {
        for (const auto& in : insts) std::printf("%s ref %d lb_trap %d\n", in.id.c_str(), in.ref, in.lb_trap);
        csv.row("none,%lld,-,-,0,0,0,0,0,0,0,%.3f,0,0,0,0,0,0,%.1f,%.1f", evals_per_op, prep_s, peak_ws_mb(), peak_commit_mb());
        return 0;
    }
    for (const auto& in : insts)
        for (int seed = seed0; seed < seed0 + seeds; ++seed) {
            i64 budget = evals_per_op * in.g.n * in.g.n;
            Rng rng(hash_mix(hash_mix(hash_mix(1, hash_str(in.id)), hash_str(m.name)), uint64_t(seed)));
            Eval e(in.g, m.mode, budget);
            std::vector<std::pair<std::string, double>> st;
            stats_sink() = &st;
            auto t1 = std::chrono::steady_clock::now();
            m.run(e, rng, in);
            double dt = secs_since(t1);
            stats_sink() = nullptr;
            CHECK(e.best != INT_MAX);
            CHECK(is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best);
            CHECK(e.best >= in.lb_trap && e.steps <= budget);
            double gap = 100.0 * (e.best - in.lb_trap) / in.lb_trap;
            double closed = in.ref > in.lb_trap ? double(in.ref - e.best) / double(in.ref - in.lb_trap) : 1.0;
            csv.row("%s,%lld,%s,%s,%d,%d,%d,%d,%d,%.3f,%.4f,%.3f,%lld,%lld,%.0f,%.0f,%.0f,%.0f,%.1f,%.1f", m.name.c_str(), evals_per_op, in.id.c_str(),
                    in.family.c_str(), in.n, seed, in.ref, in.lb_trap, e.best, gap, closed, dt, budget, e.steps, stat_of(st, "generations"),
                    stat_of(st, "lns_calls"), stat_of(st, "lns_gains"), stat_of(st, "lns_dp_steps"), peak_ws_mb(), peak_commit_mb());
            std::fflush(csv.f);
        }
    std::printf("%s %lld: done in %.1f s (prep %.1f s), peak WS %.1f MB, peak commit %.1f MB\n", cfg.c_str(), evals_per_op, secs_since(t0), prep_s, peak_ws_mb(), peak_commit_mb());
    return 0;
}

// Graph manifest: id, size, hash (compare with results/instances.csv graph_hash), ref, lb_trap, selected (fresh rule).
static int cmd_list(const std::string& set, const std::string& out) {
    std::vector<Instance> all, sel;
    if (set == "fresh") sel = fresh_graphs(&all);
    else all = sel = graph_set(set);
    Csv csv(out, "instance_id,n,edges,gen_seed,graph_hash,ref,lb_trap,headroom_pct,selected");
    for (const auto& in : all) {
        int edges = 0;
        for (const auto& p : in.g.pred) edges += int(p.size());
        bool s = std::any_of(sel.begin(), sel.end(), [&](const Instance& x) { return x.id == in.id; });
        csv.row("%s,%d,%d,%llu,%llu,%d,%d,%.2f,%d", in.id.c_str(), in.n, edges, static_cast<unsigned long long>(in.gen_seed),
                static_cast<unsigned long long>(in.g.hash()), in.ref, in.lb_trap, 100.0 * (in.ref - in.lb_trap) / in.lb_trap, int(s));
    }
    return 0;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "run" && (argc == 8 || argc == 9))
        return cmd_run(argv[2], argv[3], std::atoll(argv[4]), argv[5], std::atoi(argv[6]), std::atoi(argv[7]), argc == 9 ? argv[8] : "");
    if (cmd == "list" && argc == 4) return cmd_list(argv[2], argv[3]);
    std::fprintf(stderr, "usage: combo run <set> <config> <evals_per_op> <out.csv> <seed0> <count> [instance_id] | list <set> <out.csv>\n");
    return 2;
}
