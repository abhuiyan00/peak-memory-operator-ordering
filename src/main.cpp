// peakmem: operator ordering for peak memory. Single translation unit.
//   peakmem selftest [name]
//   peakmem run <e0..e8|all> [--out results] [--seed 1] [--threads 8] [--quick] [--graphs graphs]
//   peakmem solve <graph.txt> [--evals N] [--seed S] [--cap STATES] [--out order.csv]
//   peakmem arena [--out studies/arena] [--threads 8]
#include "exp_search.hpp"
#include "selftest_search.hpp"

inline void all_selftests(const char* only = nullptr) {
    bool a = run_selftests(only), b = run_selftests_search(only);
    CHECK(a || b);  // the named test exists (a failing test aborts inside)
}

int main(int argc, char** argv) {
    if (argc >= 2 && std::strcmp(argv[1], "selftest") == 0) {
        all_selftests(argc >= 3 ? argv[2] : nullptr);
        std::printf("selftest %s: passed\n", argc >= 3 ? argv[2] : "all");
        return 0;
    }
    if (argc >= 2 && std::strcmp(argv[1], "solve") == 0) return solve_main(argc, argv);
    if (argc >= 2 && std::strcmp(argv[1], "arena") == 0) { all_selftests(); return arena_main(argc, argv); }
    if (argc >= 3 && std::strcmp(argv[1], "run") == 0) {
        Opt o;
        std::string what = argv[2];
        for (int i = 3; i < argc; ++i) {
            std::string a = argv[i];
            if (a == "--quick") o.quick = true;
            else if (a == "--out" && i + 1 < argc) o.out = argv[++i];
            else if (a == "--graphs" && i + 1 < argc) o.graphs = argv[++i];
            else if (a == "--seed" && i + 1 < argc) o.seed = std::strtoull(argv[++i], nullptr, 10);
            else if (a == "--threads" && i + 1 < argc) o.threads = std::atoi(argv[++i]);
            else { std::fprintf(stderr, "unknown option %s\n", a.c_str()); return 2; }
        }
        all_selftests();  // never produce numbers from a build that fails its own checks
        std::filesystem::create_directories(o.out);
        Ctx c = build_ctx(o);
        bool all = what == "all", ran = false;
        const std::pair<const char*, void (*)(const Ctx&)> exps[] = {{"e0", e0}, {"e1", e1}, {"e2", e2}, {"e3", e3}, {"e4", e4}, {"e6", e6}, {"e5", e5}, {"e7", e7}, {"e8", e8}};
        for (const auto& [name, fn] : exps) {
            if (!all && what != name) continue;
            auto t0 = std::chrono::steady_clock::now();
            fn(c);
            std::printf("%s: %.1f s\n", name, std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
            std::fflush(stdout);
            ran = true;
        }
        if (!ran) { std::fprintf(stderr, "unknown experiment %s\n", what.c_str()); return 2; }
        std::printf("run %s: done, files in %s\n", what.c_str(), o.out.c_str());
        return 0;
    }
    std::fprintf(stderr, "usage: peakmem selftest [name] | peakmem run <e0..e8|all> [--out results] [--seed 1] [--threads 8] [--quick] [--graphs graphs]\n"
                         "       peakmem solve <graph.txt> [--evals N] [--seed S] [--cap STATES] [--out order.csv]\n"
                         "       peakmem arena [--out studies/arena] [--threads 8]\n");
    return 2;
}
