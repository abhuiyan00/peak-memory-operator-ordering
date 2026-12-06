// Reading a graph file, and `peakmem solve`: order the ops of one real graph for low peak memory.
//   file format: one op per line, "<name> <size> <input> ...", inputs defined on earlier lines, '#' starts a comment
//   peakmem solve <graph.txt> [--evals N] [--seed S] [--cap STATES] [--out order.csv]
//   peakmem arena [--out studies/arena] [--threads 8]   (live peak versus allocator arena; not part of `run all`)
#pragma once
#include "arena.hpp"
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
    int arena = arena_plan(in.g, best).size;
    std::printf("arena of the best order (greedy by size, first fit): %d = %.3f x its peak\n", arena, double(arena) / std::max(1, peak));
    if (!out.empty()) {
        Csv csv(out, "step,op,size,memory_during_step");
        for (size_t t = 0; t < best.size(); ++t) csv.row("%zu,%s,%d,%d", t, in.g.name[size_t(best[t])].c_str(), in.g.size[size_t(best[t])], prof[t]);
        std::printf("order written to %s\n", out.c_str());
    }
    return 0;
}

// `peakmem arena` (exploratory): live peak against the arena a static planner needs, for (a) the best heuristic order,
// (b) the exact optimal order (where the DP finished, else the random exact window from the best heuristic at E8's
// budget), (c) order (b) after the arena-aware polish. Graphs: the tier test graphs (S, M, L) and E8's graphs.
inline int arena_main(int argc, char** argv) {
    Opt o;
    o.out = "studies/arena";
    for (int i = 2; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--out" && i + 1 < argc) o.out = argv[++i];
        else if (a == "--threads" && i + 1 < argc) o.threads = std::atoi(argv[++i]);
        else { std::fprintf(stderr, "unknown option %s\n", a.c_str()); return 2; }
    }
    std::filesystem::create_directories(o.out);
    Ctx c = build_ctx(o);
    std::vector<std::pair<std::string, const Instance*>> insts;  // (tier, graph)
    for (int n : {24, 50, 100}) for (const Instance* in : tier(c, n)) insts.emplace_back(n == 24 ? "S" : n == 50 ? "M" : "L", in);
    const struct { const char* fam; int n, want; } wall[] = {{"randwire", 100, 5}, {"randwire", 200, 2}, {"pumpkin", 200, 2}};
    for (const auto& w : wall)  // the same selection as e8()
        for (int di = 0; di < 3; ++di) {
            std::string cell = std::string(w.fam) + "-n" + std::to_string(w.n) + "-" + dist_name(SizeDist(di));
            int taken = 0;
            for (const auto& in : c.inst) if (in.cell == cell && in.role == "test" && in.opt < 0 && taken < w.want) { insts.emplace_back("E8", &in); ++taken; }
        }
    std::vector<Instance> nets;
    if (std::filesystem::is_directory(o.graphs)) {
        std::vector<std::filesystem::path> files;
        for (const auto& f : std::filesystem::directory_iterator(o.graphs)) if (f.path().extension() == ".txt") files.push_back(f.path());
        std::sort(files.begin(), files.end());
        for (const auto& p : files) {
            Instance in;
            std::string err;
            if (!read_graph(p.string(), in.g, err)) { std::fprintf(stderr, "arena: skipping %s\n", err.c_str()); continue; }
            in.id = in.cell = "net-" + p.stem().string(); in.family = "net"; in.role = "test"; in.n = in.g.n;
            prepare(in, c.dp_cap());
            nets.push_back(std::move(in));
        }
    }
    for (const auto& in : nets) insts.emplace_back("E8", &in);

    struct Row { int hp = 0, ha = 0, bp = 0, ba = 0, pp = 0, pa = 0, kept = 0; const char* how = "exact"; };
    std::vector<Row> rows(insts.size());
#pragma omp parallel for schedule(dynamic) num_threads(o.threads)
    for (int i = 0; i < int(insts.size()); ++i) {
        const Instance& in = *insts[size_t(i)].second;
        Row& r = rows[size_t(i)];
        r.hp = simulate(in.g, in.ref_order); r.ha = arena_plan(in.g, in.ref_order).size;
        std::vector<int> best = in.opt_order;
        if (in.opt < 0) {
            Rng rng(hash_mix(hash_mix(o.seed, hash_str(in.id)), hash_str("arena_lns")));
            Eval e(in.g, FitMode::Peak, budget_steps(c, in));
            lns_only(e, rng, in, 10, false);
            best = e.best_order; r.how = "window_rnd10";
        }
        r.bp = simulate(in.g, best); r.ba = arena_plan(in.g, best).size;
        Rng rng(hash_mix(hash_mix(o.seed, hash_str(in.id)), hash_str("arena_polish")));
        std::vector<int> pol = arena_polish(in.g, best, rng, 4000, &r.kept);
        r.pp = simulate(in.g, pol); r.pa = arena_plan(in.g, pol).size;
        CHECK(r.ha >= r.hp && r.ba >= r.bp && r.pa >= r.pp && r.pp <= r.bp && r.pa <= r.ba && r.bp >= in.lb_trap && (in.opt < 0 || r.bp == in.opt));
    }
    auto group = [](const std::string& t, const Instance& in) { return t != "E8" ? in.cell : in.family == "net" ? in.family : in.family + "-n" + std::to_string(in.n); };
    std::vector<std::string> groups;
    {
        Csv out(o.out + "/arena.csv", "instance_id,tier,group,n,lb_trap,heur_peak,heur_arena,best_source,best_peak,best_arena,polish_peak,polish_arena,polish_moves_kept");
        for (size_t i = 0; i < insts.size(); ++i) {
            const auto& [t, in] = insts[i];
            const Row& r = rows[i];
            std::string gr = group(t, *in);
            if (std::find(groups.begin(), groups.end(), gr) == groups.end()) groups.push_back(gr);
            out.row("%s,%s,%s,%d,%d,%d,%d,%s,%d,%d,%d,%d,%d", in->id.c_str(), t.c_str(), gr.c_str(), in->n, in->lb_trap, r.hp, r.ha, r.how, r.bp, r.ba, r.pp, r.pa, r.kept);
        }
    }
    // arena / peak of the same order, per group: median and max for (a), (b), (c), and how many orders need more than the peak
    Csv sum(o.out + "/arena_summary.csv", "tier,group,graphs,heur_median,heur_max,best_median,best_max,polish_median,polish_max,best_above_peak,polish_above_peak");
    std::printf("%-4s %-22s %6s  %-13s %-13s %-13s  arena > peak (best, polished)\n", "tier", "group", "graphs", "heuristic", "best", "polished");
    for (const auto& gr : groups) {
        std::vector<double> h, b, p;
        std::string t;
        int above_b = 0, above_p = 0;
        for (size_t i = 0; i < insts.size(); ++i) {
            if (group(insts[i].first, *insts[i].second) != gr) continue;
            const Row& r = rows[i];
            t = insts[i].first;
            h.push_back(double(r.ha) / std::max(1, r.hp)); b.push_back(double(r.ba) / std::max(1, r.bp)); p.push_back(double(r.pa) / std::max(1, r.pp));
            above_b += r.ba > r.bp; above_p += r.pa > r.pp;
        }
        auto med_max = [](std::vector<double> v) {
            std::sort(v.begin(), v.end());
            size_t m = v.size() / 2;
            return std::make_pair(v.size() % 2 ? v[m] : (v[m - 1] + v[m]) / 2, v.back());
        };
        auto [hm, hx] = med_max(h);
        auto [bm, bx] = med_max(b);
        auto [pm, px] = med_max(p);
        sum.row("%s,%s,%zu,%.4f,%.4f,%.4f,%.4f,%.4f,%.4f,%d,%d", t.c_str(), gr.c_str(), h.size(), hm, hx, bm, bx, pm, px, above_b, above_p);
        std::printf("%-4s %-22s %6zu  %.3f / %.3f %.3f / %.3f %.3f / %.3f  %d, %d\n", t.c_str(), gr.c_str(), h.size(), hm, hx, bm, bx, pm, px, above_b, above_p);
    }
    std::printf("arena / peak shown as median / max; files in %s\n", o.out.c_str());
    return 0;
}
