// Reading a graph file, and `peakmem solve`: order the ops of one real graph for low peak memory.
//   file format: one op per line, "<name> <size> <input> ...", inputs defined on earlier lines, '#' starts a comment
//   peakmem solve <graph.txt> [--evals N] [--seed S] [--cap STATES] [--out order.csv]
#pragma once
#include "gomea.hpp"
#include <fstream>
#include <map>
#include <sstream>

// The file is user input: every problem is reported with its line number instead of aborting.
inline bool read_graph(const std::string& path, Graph& g, std::string& err) {
    std::ifstream in(path);
    if (!in) { err = "cannot open " + path; return false; }
    std::map<std::string, int> id;
    std::string line;
    long long total = 0;
    for (int ln = 1; std::getline(in, line); ++ln) {
        if (size_t hash = line.find('#'); hash != std::string::npos) line.resize(hash);
        std::istringstream ss(line);
        std::string name, size_text, input;
        if (!(ss >> name)) continue;
        auto fail = [&](const std::string& what) { err = path + ":" + std::to_string(ln) + ": " + what; return false; };
        if (!(ss >> size_text)) return fail("missing size after \"" + name + "\"");
        char* end = nullptr;
        long long size = std::strtoll(size_text.c_str(), &end, 10);
        if (*end || size < 0) return fail("size must be a whole number >= 0, got \"" + size_text + "\"");
        if (id.count(name)) return fail("op \"" + name + "\" is defined twice");
        std::vector<int> preds;
        while (ss >> input) {
            auto it = id.find(input);
            if (it == id.end()) return fail("input \"" + input + "\" of \"" + name + "\" is not defined above (list ops in a legal order)");
            preds.push_back(it->second);
        }
        total += size;
        if (total > (1LL << 30)) return fail("sizes add up to more than 2^30: use a coarser unit (KiB, MiB)");
        id[name] = g.add(name, int(size), preds);
    }
    if (g.n == 0) { err = path + ": no ops"; return false; }
    return true;
}

// Heuristics, certified bounds and the exact DP first; if the DP cannot finish, a small portfolio of search methods
// shares nothing but the evaluation budget each (the pilot's strongest: beam search, the exact window alone, BRKGA,
// and the full mixing method). Prints the result and writes the best order with its memory profile.
inline int solve_main(int argc, char** argv) {
    if (argc < 3) { std::fprintf(stderr, "usage: peakmem solve <graph.txt> [--evals N] [--seed S] [--cap STATES] [--out order.csv]\n"); return 2; }
    i64 evals_per_op = 1000, cap = 2000000;
    uint64_t seed = 1;
    std::string out;
    for (int i = 3; i < argc; ++i) {
        std::string a = argv[i];
        bool more = i + 1 < argc;
        if (a == "--evals" && more) evals_per_op = std::max(1LL, std::atoll(argv[++i]));
        else if (a == "--seed" && more) seed = std::strtoull(argv[++i], nullptr, 10);
        else if (a == "--cap" && more) cap = std::max(1LL, std::atoll(argv[++i]));
        else if (a == "--out" && more) out = argv[++i];
        else { std::fprintf(stderr, "unknown option %s\n", a.c_str()); return 2; }
    }
    Instance in;
    std::string err;
    if (!read_graph(argv[2], in.g, err)) { std::fprintf(stderr, "%s\n", err.c_str()); return 2; }
    in.id = std::filesystem::path(argv[2]).stem().string();
    in.family = "file"; in.n = in.g.n;
    int edges = 0;
    for (const auto& p : in.g.pred) edges += int(p.size());
    std::printf("%s: %d ops, %d edges, %d forced cuts\n", in.id.c_str(), in.g.n, edges, int(forced_cuts(in.g).size()) - 2);
    prepare(in, cap);
    for (size_t h = 0; h < in.heur.size(); ++h) std::printf("  %-13s peak %d\n", heuristic_names()[h].c_str(), in.heur[h]);
    std::printf("lower bounds: simple %d, event cut %d, best certified %d\n", in.lb, in.lb_cut, in.lb_trap);
    std::vector<int> best = in.ref_order;
    std::string how = "best heuristic";
    if (in.opt >= 0) {
        best = in.opt_order;
        how = "exact DP";
        std::printf("exact optimum %d (%lld done sets): %.1f %% below the best heuristic\n", in.opt, in.dp_states, 100.0 * (in.ref - in.opt) / std::max(1, in.ref));
    } else {
        std::printf("exact DP stopped (cap %lld done sets or a segment wider than 256 ops); searching with %lld evaluations per method\n", cap, evals_per_op * in.g.n);
        GomeaConfig full;
        full.lns_k = 10; full.px = true;
        std::vector<Method> ms{{"beam_search", FitMode::Peak, beam_search}, make_lns_only("window_alone_rnd10", 10, false), make_brkga("brkga_p32", 32),
                               make_gomea("gomea_full", full, FitMode::Lexi)};
        int peak = in.ref;
        for (const Method& m : ms) {
            if (m.name == "beam_search" && in.g.n > 256) continue;
            Rng rng(hash_mix(seed, hash_str(m.name)));
            Eval e(in.g, m.mode, evals_per_op * in.g.n);
            m.run(e, rng, in);
            CHECK(is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best && e.best >= in.lb_trap);
            std::printf("  %-19s peak %d (gap to bound %.1f %%)\n", m.name.c_str(), e.best, 100.0 * (e.best - in.lb_trap) / std::max(1, in.lb_trap));
            if (e.best < peak) { peak = e.best; best = e.best_order; how = m.name; }
        }
    }
    std::vector<int> prof;
    int peak = simulate(in.g, best, &prof);
    std::printf("best order: peak %d from %s; %s\n", peak, how.c_str(),
                peak == in.lb_trap || in.opt >= 0 ? "certified optimal" : ("at most " + std::to_string(peak - in.lb_trap) + " above the optimum").c_str());
    if (!out.empty()) {
        Csv csv(out, "step,op,size,memory_during_step");
        for (size_t t = 0; t < best.size(); ++t) csv.row("%zu,%s,%d,%d", t, in.g.name[size_t(best[t])].c_str(), in.g.size[size_t(best[t])], prof[t]);
        std::printf("order written to %s\n", out.c_str());
    }
    return 0;
}
