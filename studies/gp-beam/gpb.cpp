// GP rule and beam search combined on 200-op randomly wired graphs (exploratory). Single translation unit over src/
// and studies/permutations/perm.hpp.
//   gpb selftest
//   gpb run <evals_per_op> <seeds> <out.csv>      every config on the fresh graphs
#include "../permutations/perm.hpp"

static const uint64_t MASTER = 20261214;  // new: earlier masters are 1, 20261206, 20261208-20261210, 20261212, 20261213
static std::vector<std::string> graph_ids() {
    std::vector<std::string> ids;
    for (const char* d : {"uniform", "skewed"})
        for (int t = 0; t < 4; ++t) ids.push_back(std::string("randwire-n200-") + d + "-b0" + std::to_string(t));
    return ids;
}

// Iterated beam search over done sets (beam_search of ea.hpp: widths 1, 2, 4, ...; DP work charged) with two options:
//   ops: the op order the DP scans, which decides ties among states of equal (best, live) (stock order in beam_search);
//   incumbent: if set, its order is scored first and every pass keeps only steps <= (best peak so far) - 1, so a pass
//   can only return a strictly better order. A pass that cut nothing (max_layer < width) was the exact DP under that
//   bound: then no better order exists and the incumbent is optimal (reported as proved_opt).
inline void beam_x(Eval& e, const Instance& in, const std::vector<int>& ops, bool incumbent) {
    const Graph& g = in.g;
    CHECK(g.n <= 256);  // the DP's Mask holds 256 ops
    std::vector<char> none(size_t(g.n), 0);
    if (incumbent) e.ev(in.ref_order);
    bool proved = false;
    for (int width = 1; !e.done(); width *= 2) {
        int ub = incumbent && e.best != INT_MAX ? e.best - 1 : INT_MAX;
        IdealDP dp;
        dp.build(g, none, ops, ub, 4000000, width);
        bool affordable = e.steps + dp.steps + g.n <= e.budget;
        e.charge(dp.steps);
        if (!affordable || !dp.complete) break;  // work spent, result not usable
        if (dp.best() != INT_MAX) e.ev(dp.best_order());
        if (dp.max_layer < width) { proved = true; break; }  // nothing was cut off: exact under ub
        if (width > (1 << 28)) break;
    }
    if (e.best == INT_MAX) { e.steps = 0; e.ev(in.ref_order); e.charge(e.budget); }  // budget below one pass
    report("proved_opt", proved ? 1 : 0);
}

// A stage on a share of e's budget: its work and its best order count against e.
template <class F>
static std::vector<int> stage(Eval& e, const Instance& in, FitMode m, double share, F run) {
    Eval es(in.g, m, i64(double(e.budget) * share));
    run(es);
    e.charge(es.steps);
    e.ev(es.best_order);
    return es.best_order;
}

static std::vector<Cfg> configs() {
    std::vector<Cfg> all = all_configs(true);  // GA duplicates charged (studies/confirm-winner)
    std::vector<Cfg> out = pick(all, {"gakeys.sum.wr.s6", "lns.peak.wr.s6"});
    GaConfig ga_win; ga_win.variant = Variant::KeysUniform; ga_win.pop = 32; ga_win.lns_k = 10; ga_win.lns_peak = false; ga_win.seeded = true; ga_win.charge_dups = true;
    auto add = [&](const char* name, FitMode m, std::function<void(Eval&, Rng&, const Instance&)> f) { out.push_back({name, "gpbeam", "-", "-", "s6", m, std::move(f)}); };
    // in.ref_order is the s6 seed (best of five + GPP) in every run (one_run sets it); the GPP order itself is recomputed
    add("beam", FitMode::Peak, [](Eval& e, Rng&, const Instance& in) { beam_x(e, in, order_stock(in.g), false); });
    add("beam.gppops", FitMode::Peak, [](Eval& e, Rng&, const Instance& in) { beam_x(e, in, gpp_order(in.g), false); });
    add("beam.ub", FitMode::Peak, [](Eval& e, Rng&, const Instance& in) { beam_x(e, in, order_stock(in.g), true); });
    add("beam.ub.gppops", FitMode::Peak, [](Eval& e, Rng&, const Instance& in) { beam_x(e, in, gpp_order(in.g), true); });
    add("beam.ub>lns", FitMode::Peak, [](Eval& e, Rng& r, const Instance& in) {
        Instance s = in;
        s.ref_order = stage(e, in, FitMode::Peak, 0.5, [&](Eval& es) { beam_x(es, in, gpp_order(in.g), true); });
        lns_only(e, r, s, 10, false);
    });
    add("beam.ub>ga", FitMode::PeakSum, [ga_win](Eval& e, Rng& r, const Instance& in) {
        Instance s = in;
        s.ref_order = stage(e, in, FitMode::Peak, 0.5, [&](Eval& es) { beam_x(es, in, gpp_order(in.g), true); });
        ga(e, r, s, ga_win);
    });
    add("port3", FitMode::Peak, [ga_win](Eval& e, Rng& r, const Instance& in) {  // thirds: beam.ub.gppops | lns from s6 | GA winner; best of three
        double third = (double(e.budget) - 3.0 * in.g.n) / 3.0 / double(e.budget);
        stage(e, in, FitMode::Peak, third, [&](Eval& es) { beam_x(es, in, gpp_order(in.g), true); });
        stage(e, in, FitMode::Peak, third, [&](Eval& es) { lns_only(es, r, in, 10, false); });
        stage(e, in, FitMode::PeakSum, third, [&](Eval& es) { ga(es, r, in, ga_win); });
    });
    return out;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") {
        // every config legal on small graphs (one_run checks), and a proof is a real optimum where the exact DP finishes
        for (const char* id : {"randwire-n24-uniform-self", "layered-n50-skewed-self", "pumpkin-n24-skewed-self"}) {
            GInst G = make_one(id, 99);
            for (const auto& c : configs()) one_run(c, G, 50, 0, MASTER);
            ExactResult ex = exact_opt(G.in.g);
            CHECK(ex.exact);
            Instance s = G.in;
            s.ref_order = G.best6;
            Eval e(s.g, FitMode::Peak, i64(5000) * s.g.n * s.g.n);
            std::vector<std::pair<std::string, double>> st;
            stats_sink() = &st;
            beam_x(e, s, gpp_order(s.g), true);
            stats_sink() = nullptr;
            CHECK(e.best >= ex.opt);
            if (st.back().second == 1) CHECK(e.best == ex.opt);
            std::printf("%s: opt %d, beam.ub.gppops %d, proved %g\n", id, ex.opt, e.best, st.back().second);
        }
        std::printf("selftest: ok (%zu configs)\n", configs().size());
        return 0;
    }
    if (cmd == "run" && argc == 5) {
        run_grid(configs(), load_graphs(graph_ids(), MASTER), std::atoll(argv[2]), std::atoi(argv[3]), MASTER, argv[4]);
        return 0;
    }
    std::fprintf(stderr, "usage: gpb selftest | run <evals_per_op> <seeds> <out.csv>\n");
    return 2;
}
