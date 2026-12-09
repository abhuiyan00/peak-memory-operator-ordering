// Permutation screen: every combination of the project's search techniques (main + the GP rule of branch gp-rules),
// run on fresh graphs beyond the exact wall and ranked. Exploratory, not pre-registered. Single translation unit over
// the project headers in src/ (read-only).
//   perm selftest                                   rule port, every config on a small graph, determinism
//   perm graphs                                     the screening graphs: n, ref, GPP rule, lb_trap
//   perm list                                       every config name, one per line
//   perm run <evals_per_op> <seeds> <out.csv> [configs.txt]   every (config, graph, seed); OpenMP spreads the runs
#include "../../src/solve.hpp"
#include "perm.hpp"

// Fresh graphs: master seed 20261212, not used by any earlier study (1: pilot, 20261206: leximax-confirm,
// 20261208-20261210: gp-rules). Same generator and prepare() as make_instances, without the exact DP.
static const uint64_t MASTER = 20261212;
static const std::vector<std::string>& graph_ids() {
    static const std::vector<std::string> ids{
        "randwire-n100-uniform-p00", "randwire-n100-uniform-p01", "randwire-n100-skewed-p00", "randwire-n100-skewed-p01",
        "randwire-n200-uniform-p00", "randwire-n200-skewed-p00",  "pumpkin-n200-uniform-p00", "pumpkin-n200-skewed-p00"};
    return ids;
}

static std::vector<GInst> load_graphs() { return load_graphs(graph_ids(), MASTER); }

static int cmd_run(i64 evals_per_op, int seeds, const std::string& out, const std::string& filter) {
    std::vector<Cfg> cfgs = all_configs();
    if (!filter.empty()) {
        std::ifstream f(filter);
        CHECK(f);
        std::vector<std::string> want;
        for (std::string line; std::getline(f, line);) if (!line.empty() && line[0] != '#') want.push_back(line.substr(0, line.find_last_not_of(" \r\n\t") + 1));
        cfgs = pick(cfgs, want);
    }
    run_grid(cfgs, load_graphs(), evals_per_op, seeds, MASTER, out);
    return 0;
}

static int cmd_graphs() {
    for (const GInst& G : load_graphs())
        std::printf("%s n %d ref %d gpp %d best6 %d lb_trap %d headroom %.1f %%\n", G.in.id.c_str(), G.in.n, G.in.ref, G.gpp_peak, G.best6_peak,
                    G.in.lb_trap, 100.0 * (G.in.ref - G.in.lb_trap) / G.in.ref);
    return 0;
}

static int cmd_selftest() {
    // 1. the rule port: OUT - FREE and OUT reproduce greedy_delta and greedy_small order for order (as gp.cpp's selftest)
    std::vector<Graph> gs{toy()};
    for (const char* fam : {"pumpkin", "layered", "randwire", "cells1", "cells3"})
        for (SizeDist d : {SizeDist::Uniform, SizeDist::Skewed, SizeDist::Shapes})
            for (int n : {24, 100}) { Rng r(hash_mix(7, hash_str(std::string(fam) + std::to_string(n) + dist_name(d)))); gs.push_back(make_graph(fam, n, d, r)); }
    for (const Graph& g : gs) {
        CHECK(rule_order(g, [](const RuleFeat& f) { return f.out - f.fr; }) == order_greedy(g, true));
        CHECK(rule_order(g, [](const RuleFeat& f) { return f.out; }) == order_greedy(g, false));
        CHECK(is_legal(g, gpp_order(g)));
    }
    // 2. known answer from gp-rules (res/parsimony/summary.txt, X7): GPP on real-randwire_ws_small = 3824
    Graph rw;
    std::string err;
    CHECK(read_graph("../../graphs/randwire_ws_small.txt", rw, err));
    CHECK(simulate(rw, gpp_order(rw)) == 3824);
    // 3. every config runs, is legal, never beats the bound; names unique; a run is deterministic
    std::vector<Cfg> cfgs = all_configs();
    std::set<std::string> names;
    for (const auto& c : cfgs) CHECK(names.insert(c.name).second);
    GInst G = make_one("randwire-n24-uniform-self", 99);
    for (const auto& c : cfgs) one_run(c, G, 20, 0, MASTER);  // one_run CHECKs legality, the simulated peak and the bound
    for (const char* name : {"gakeys.lexi.wr.s6", "gomL+px.sum.wp.s5", "brkga.peak.wr.s0", "lns.lexi.wp.s0"}) {
        auto it = std::find_if(cfgs.begin(), cfgs.end(), [&](const Cfg& c) { return c.name == name; });
        CHECK(it != cfgs.end());
        std::string a = one_run(*it, G, 50, 3, MASTER), b = one_run(*it, G, 50, 3, MASTER);
        auto field = [](const std::string& s, int k) { size_t p = 0; for (int i = 0; i < k; ++i) p = s.find(',', p) + 1; return s.substr(p, s.find(',', p) - p); };
        for (int k : {13, 16, 18, 21}) CHECK(field(a, k) == field(b, k));  // best_peak, best_at_share, generations, arena (not the time)
    }
    // 4. charged duplicates (studies/confirm-winner): same run, never more generations than the pilot's free duplicates
    {
        auto field = [](const std::string& s, int k) { size_t p = 0; for (int i = 0; i < k; ++i) p = s.find(',', p) + 1; return s.substr(p, s.find(',', p) - p); };
        Cfg free_dups = pick(all_configs(false), {"gakeys.sum.wr.s6"})[0], paid = pick(all_configs(true), {"gakeys.sum.wr.s6"})[0];
        double g_free = std::stod(field(one_run(free_dups, G, 300, 0, MASTER), 18)), g_paid = std::stod(field(one_run(paid, G, 300, 0, MASTER), 18));
        CHECK(g_paid < g_free);
    }
    std::printf("selftest: ok (%zu graphs for the rule port, %zu configs)\n", gs.size(), cfgs.size());
    return 0;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") return cmd_selftest();
    if (cmd == "graphs") return cmd_graphs();
    if (cmd == "list") { for (const auto& c : all_configs()) std::printf("%s\n", c.name.c_str()); return 0; }
    if (cmd == "run" && (argc == 5 || argc == 6)) return cmd_run(std::atoll(argv[2]), std::atoi(argv[3]), argv[4], argc == 6 ? argv[5] : "");
    std::fprintf(stderr, "usage: perm selftest | graphs | list | run <evals_per_op> <seeds> <out.csv> [configs.txt]\n");
    return 2;
}
