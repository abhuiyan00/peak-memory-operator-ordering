// GOMEA with enough generations: does the content of the linkage groups matter? (exploratory). Single translation unit
// over src/ and studies/permutations/perm.hpp.
//   gb selftest
//   gb run <evals_per_op> <seeds> <out.csv>      every config on the six randomly wired graphs of the permutation screen
#include "../permutations/perm.hpp"

static const uint64_t MASTER = 20261212;  // the screen's graphs (exploratory study, no fresh graphs needed)
static const std::vector<std::string> IDS{"randwire-n100-uniform-p00", "randwire-n100-uniform-p01", "randwire-n100-skewed-p00",
                                          "randwire-n100-skewed-p01",  "randwire-n200-uniform-p00", "randwire-n200-skewed-p00"};

static std::vector<Cfg> configs() {
    std::vector<Cfg> out;
    auto gom = [&](const char* engine, Fos fos, int k, bool seeded) {
        GomeaConfig c; c.pop = 32; c.fos = fos; c.lns_k = k; c.lns_peak = false; c.seeded = seeded;
        std::string win = k ? "wr" : "w0", seed = seeded ? "s6" : "s0";
        out.push_back({std::string(engine) + ".sum." + win + "." + seed, engine, "sum", win, seed, FitMode::PeakSum,
                       [c](Eval& e, Rng& r, const Instance& in) { gomea(e, r, in, c); }});
    };
    // linkage alone: no window, no seed. U = single-op groups, S = graph distance, RS = S with labels permuted,
    // L = learned (pGOMEA), R = L with labels permuted (size-matched random controls, as in E5)
    gom("gomU", Fos::Univariate, 0, false);
    gom("gomS", Fos::Structural, 0, false);
    gom("gomRS", Fos::RandomStruct, 0, false);
    gom("gomL", Fos::Learned, 0, false);
    gom("gomR", Fos::RandomLearned, 0, false);
    // in the winner's context: random 10-step window and the s6 seed
    gom("gomL", Fos::Learned, 10, true);
    gom("gomR", Fos::RandomLearned, 10, true);
    // the GA at the same budgets, duplicates charged: the bare skeleton and the screen's winner
    for (const Cfg& c : pick(all_configs(true), {"gakeys.sum.w0.s0", "gakeys.sum.wr.s6"})) out.push_back(c);
    return out;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") {
        GInst G = make_one("randwire-n24-uniform-self", 99);
        for (const auto& c : configs()) one_run(c, G, 50, 0, MASTER);  // legality, peak, bound
        std::printf("selftest: ok (%zu configs)\n", configs().size());
        return 0;
    }
    if (cmd == "run" && argc == 5) {
        run_grid(configs(), load_graphs(IDS, MASTER), std::atoll(argv[2]), std::atoi(argv[3]), MASTER, argv[4]);
        return 0;
    }
    std::fprintf(stderr, "usage: gb selftest | run <evals_per_op> <seeds> <out.csv>\n");
    return 2;
}
