// Permutation screen: every combination of the project's search techniques (main + the GP rule of branch gp-rules),
// run on fresh graphs beyond the exact wall and ranked. Exploratory, not pre-registered. Single translation unit over
// the project headers in src/ (read-only).
//   perm selftest                                   rule port, every config on a small graph, determinism
//   perm graphs                                     the screening graphs: n, ref, GPP rule, lb_trap
//   perm list                                       every config name, one per line
//   perm run <evals_per_op> <seeds> <out.csv> [configs.txt]   every (config, graph, seed); OpenMP spreads the runs
#include "../../src/solve.hpp"
#include <chrono>
#include <omp.h>
#include <set>

static double secs_since(std::chrono::steady_clock::time_point t0) { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); }

// ---------------------------------------------------------------- the GP rule (branch gp-rules)
// Frozen rule GPP of studies/gp-rules/res/parsimony/rules.txt (2026-12-09): priority (OUT - FREE) / BLEVEL / max(BLEVEL, OUT),
// the ready op with the least priority runs. Port of rule_peak() in gp.cpp with the tree replaced by a function:
// protected division (|b| < 1e-9 gives 1), priorities within a relative 1e-9 tie, ties go to the smaller output, then
// the lower id. Selftest: OUT - FREE and OUT reproduce greedy_delta and greedy_small, as in gp.cpp.
struct RuleFeat { double out, fr, blevel; };
template <class Prio>
static std::vector<int> rule_order(const Graph& g, Prio prio) {
    double sum = 0;
    for (int s : g.size) sum += s;
    const double sm = sum > 0 ? sum / g.n : 1.0;
    std::vector<int> t(size_t(g.n), 0), b(size_t(g.n), 0);
    for (int v = 0; v < g.n; ++v) for (int u : g.pred[size_t(v)]) t[size_t(v)] = std::max(t[size_t(v)], t[size_t(u)] + 1);  // ids are topological
    for (int v = g.n - 1; v >= 0; --v) for (int w : g.succ[size_t(v)]) b[size_t(v)] = std::max(b[size_t(v)], b[size_t(w)] + 1);
    const double L = std::max(1, *std::max_element(t.begin(), t.end()));
    std::vector<int> missing(size_t(g.n)), left(size_t(g.n)), ready, order;
    for (int v = 0; v < g.n; ++v) {
        missing[size_t(v)] = int(g.pred[size_t(v)].size());
        left[size_t(v)] = int(g.succ[size_t(v)].size());
        if (!missing[size_t(v)]) ready.push_back(v);
    }
    while (!ready.empty()) {
        std::sort(ready.begin(), ready.end());
        size_t bi = 0;
        double bp = 0;
        for (size_t i = 0; i < ready.size(); ++i) {
            int v = ready[i];
            double fr = 0;
            for (int u : g.pred[size_t(v)]) if (left[size_t(u)] == 1) fr += g.size[size_t(u)];
            double pr = prio(RuleFeat{g.size[size_t(v)] / sm, fr / sm, b[size_t(v)] / L});
            if (!std::isfinite(pr)) pr = 1e300;
            if (i == 0) { bp = pr; continue; }
            double tol = 1e-9 * std::max({1.0, std::fabs(pr), std::fabs(bp)});
            if (pr < bp - tol || (pr <= bp + tol && g.size[size_t(v)] < g.size[size_t(ready[bi])])) { bi = i; bp = pr; }
        }
        int v = ready[bi];
        ready.erase(ready.begin() + std::ptrdiff_t(bi));
        order.push_back(v);
        for (int u : g.pred[size_t(v)]) --left[size_t(u)];
        for (int w : g.succ[size_t(v)]) if (--missing[size_t(w)] == 0) ready.push_back(w);
    }
    return order;
}
static double pdiv(double a, double b) { return std::fabs(b) < 1e-9 ? 1.0 : a / b; }
static std::vector<int> gpp_order(const Graph& g) {
    return rule_order(g, [](const RuleFeat& f) { return pdiv(pdiv(f.out - f.fr, f.blevel), std::max(f.blevel, f.out)); });
}

// ---------------------------------------------------------------- graphs
// Fresh graphs: master seed 20261212, not used by any earlier study (1: pilot, 20261206: leximax-confirm,
// 20261208-20261210: gp-rules). Same generator and prepare() as make_instances, without the exact DP.
static const uint64_t MASTER = 20261212;
static const std::vector<std::string>& graph_ids() {
    static const std::vector<std::string> ids{
        "randwire-n100-uniform-p00", "randwire-n100-uniform-p01", "randwire-n100-skewed-p00", "randwire-n100-skewed-p01",
        "randwire-n200-uniform-p00", "randwire-n200-skewed-p00",  "pumpkin-n200-uniform-p00", "pumpkin-n200-skewed-p00"};
    return ids;
}
struct GInst { Instance in; std::vector<int> gpp, best6; int gpp_peak = 0, best6_peak = 0; };
static GInst make_one(const std::string& id, uint64_t master) {
    GInst G;
    Instance& in = G.in;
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
        if (h != 5 && pk < in.ref) { in.ref = pk; in.ref_order = o; }  // best of five: greedy_small is not a production order
    }
    in.lb = lower_bound(in.g);
    CutBounds cb = cut_bounds(in.g);
    in.lb_cut = cb.cut;
    in.lb_trap = std::max({in.lb, cb.fwd, cb.rev});
    G.gpp = gpp_order(in.g);
    CHECK(is_legal(in.g, G.gpp));
    G.gpp_peak = simulate(in.g, G.gpp);
    G.best6 = G.gpp_peak < in.ref ? G.gpp : in.ref_order;  // ties keep the best of five
    G.best6_peak = std::min(G.gpp_peak, in.ref);
    CHECK(in.lb_trap <= in.ref && in.lb_trap <= G.gpp_peak);
    return G;
}

// ---------------------------------------------------------------- engines that the project has without seeding / window switches
// BRKGA as in ea.hpp, plus the exact window on the best individual once per generation (as the GA skeleton does).
static void brkga_x(Eval& e, Rng& rng, const Instance& in, int pop, bool seeded, int k, bool peak_win) {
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
        if (!make(seeded && i == 0 ? encode(g, in.ref_order) : random_keys(), x)) break;
        P.push_back(std::move(x));
    }
    int elite = std::max(1, pop / 5), mutants = std::max(1, pop * 15 / 100), gens = 0;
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
        if (k > 0 && !e.done() && lns_step(e, rng, P[0].order, P[0].prof, P[0].fit, k, peak_win, &st)) P[0].keys = encode(g, P[0].order);
        ++gens;
    }
    report("generations", gens);
    if (k > 0) { report("lns_calls", double(st.calls)); report("lns_gains", double(st.gains)); }
}
// local_search() of ea.hpp (insertion moves, restarts after 10 n stale proposals) whose first start is the seed if given.
static void ls_x(Eval& e, Rng& rng, const Instance& in, bool seeded, bool accept_equal) {
    const Graph& g = in.g;
    bool first = true;
    while (!e.done()) {
        Ind cur;
        cur.order = seeded && first ? in.ref_order : random_order(g, rng);
        first = false;
        cur.fit = e.ev(cur.order, &cur.prof);
        if (cur.fit.peak == INT_MAX) break;
        for (int stale = 0; stale < 10 * g.n && !e.done(); ++stale) {
            int from = int(rng.below(uint32_t(g.n))), to = int(rng.below(uint32_t(g.n)));
            Ind cand;
            cand.order = cur.order;
            if (!move_op(g, cand.order, from, to)) continue;
            cand.fit = e.ev(cand.order, &cand.prof);
            if (cand.fit.peak == INT_MAX) break;
            int c = cmp_fit(cand.fit, cur.fit);
            if (c < 0) stale = -1;
            if (c < 0 || (c == 0 && accept_equal)) cur = std::move(cand);
        }
    }
}

// ---------------------------------------------------------------- the configs
// Factors: engine x fitness x window x seed. A seed of s5 = best of five heuristics, s6 = best of five + GPP rule.
// The run's Instance carries the seed order in ref_order; seeded engines put it into the first population / start.
struct Cfg {
    std::string name, engine, fit, win, seed;
    FitMode mode = FitMode::Peak;
    std::function<void(Eval&, Rng&, const Instance&)> run;  // empty for the zero-search references
};
static std::vector<Cfg> all_configs() {
    std::vector<Cfg> out;
    const struct { const char* name; FitMode m; } fits[] = {{"peak", FitMode::Peak}, {"lexi", FitMode::Lexi}, {"sum", FitMode::PeakSum}};
    const struct { const char* name; int k; bool peak; } wins[] = {{"w0", 0, false}, {"wr", 10, false}, {"wp", 10, true}};
    const char* seeds[] = {"s0", "s5", "s6"};
    auto add = [&](std::string engine, const char* fit, FitMode m, const char* win, const char* seed, std::function<void(Eval&, Rng&, const Instance&)> f) {
        out.push_back({engine + "." + fit + "." + win + "." + seed, engine, fit, win, seed, m, std::move(f)});
    };
    const struct { const char* name; Variant v; } gas[] = {{"gakeys", Variant::KeysUniform}, {"gappx", Variant::OrderPPX}, {"gapx", Variant::OrderPX}};
    const struct { const char* name; Fos fos; bool px; } goms[] = {{"gomS", Fos::Structural, false}, {"gomL", Fos::Learned, false}, {"gomR", Fos::RandomLearned, false},
                                                                   {"gomS+px", Fos::Structural, true}, {"gomL+px", Fos::Learned, true}, {"gomR+px", Fos::RandomLearned, true}};
    for (const auto& F : fits)
        for (const auto& W : wins)
            for (const char* S : seeds) {
                bool sd = std::string(S) != "s0";
                for (const auto& G : gas) {
                    GaConfig c; c.variant = G.v; c.pop = 32; c.lns_k = W.k; c.lns_peak = W.peak; c.seeded = sd;
                    add(G.name, F.name, F.m, W.name, S, [c](Eval& e, Rng& r, const Instance& in) { ga(e, r, in, c); });
                }
                int k = W.k; bool pw = W.peak;
                add("brkga", F.name, F.m, W.name, S, [k, pw, sd](Eval& e, Rng& r, const Instance& in) { brkga_x(e, r, in, 32, sd, k, pw); });
                for (const auto& G : goms) {
                    GomeaConfig c; c.pop = 32; c.fos = G.fos; c.px = G.px; c.lns_k = W.k; c.lns_peak = W.peak; c.seeded = sd;
                    add(G.name, F.name, F.m, W.name, S, [c](Eval& e, Rng& r, const Instance& in) { gomea(e, r, in, c); });
                }
                if (W.k > 0)  // the window alone: the window is the engine, so w0 does not exist; s0 starts from a random order
                    add("lns", F.name, F.m, W.name, S, [k, pw, sd](Eval& e, Rng& r, const Instance& in) {
                        Instance s = in;
                        if (!sd) s.ref_order = random_order(in.g, r);
                        lns_only(e, r, s, k, pw);
                    });
                if (W.k == 0)  // local search has no window
                    add("ls", F.name, F.m, W.name, S, [sd](Eval& e, Rng& r, const Instance& in) { ls_x(e, r, in, sd, true); });
            }
    // references: no search (H of heur5 is 0 by definition), and the budget-matched baselines without switches
    out.push_back({"ref.heur5", "ref", "-", "-", "s5", FitMode::Peak, nullptr});
    out.push_back({"ref.gpp", "ref", "-", "-", "gpp", FitMode::Peak, nullptr});
    out.push_back({"ref.best6", "ref", "-", "-", "s6", FitMode::Peak, nullptr});
    out.push_back({"ref.beam", "beam", "peak", "-", "s0", FitMode::Peak, beam_search});
    out.push_back({"ref.random", "random", "peak", "-", "s0", FitMode::Peak, random_search});
    out.push_back({"ref.greedyms", "greedyms", "peak", "-", "s0", FitMode::Peak, greedy_multistart});
    return out;
}

// ---------------------------------------------------------------- one run
static std::string one_run(const Cfg& c, const GInst& G, i64 evals_per_op, int seed) {
    const Instance& in = G.in;
    Instance s = in;  // the seed order travels in ref_order
    if (c.seed == "s6") s.ref_order = G.best6;
    if (c.seed == "gpp") s.ref_order = G.gpp;
    i64 budget = evals_per_op * in.g.n * in.g.n;
    Rng rng(hash_mix(hash_mix(hash_mix(MASTER, hash_str(in.id)), hash_str(c.name)), uint64_t(seed)));
    Eval e(in.g, c.mode, budget);
    std::vector<std::pair<std::string, double>> st;
    stats_sink() = &st;
    auto t1 = std::chrono::steady_clock::now();
    if (c.run) c.run(e, rng, s);
    else e.ev(s.ref_order);
    double dt = secs_since(t1);
    stats_sink() = nullptr;
    CHECK(e.best != INT_MAX);
    CHECK(is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best);
    CHECK(e.best >= in.lb_trap && e.steps <= budget);
    auto stat = [&](const char* key) { for (const auto& [k, v] : st) if (k == key) return v; return -1.0; };
    double gap = 100.0 * (e.best - in.lb_trap) / in.lb_trap;
    double closed = in.ref > in.lb_trap ? double(in.ref - e.best) / double(in.ref - in.lb_trap) : 1.0;
    int arena = arena_plan(in.g, e.best_order).size;
    char buf[512];
    std::snprintf(buf, sizeof buf, "%s,%s,%s,%s,%s,%lld,%s,%s,%d,%d,%d,%d,%d,%d,%.3f,%.4f,%.4f,%.3f,%.0f,%.0f,%.0f,%d", c.name.c_str(), c.engine.c_str(),
                  c.fit.c_str(), c.win.c_str(), c.seed.c_str(), evals_per_op, in.id.c_str(), in.family.c_str(), in.n, seed, in.ref, G.gpp_peak, in.lb_trap,
                  e.best, gap, closed, budget ? double(e.steps_at_best) / double(budget) : 0.0, dt, stat("generations"), stat("lns_calls"), stat("lns_gains"), arena);
    return buf;
}

static std::vector<GInst> load_graphs() {
    std::vector<GInst> gs(graph_ids().size());
#pragma omp parallel for schedule(dynamic)
    for (int i = 0; i < int(gs.size()); ++i) gs[size_t(i)] = make_one(graph_ids()[size_t(i)], MASTER);
    return gs;
}

static int cmd_run(i64 evals_per_op, int seeds, const std::string& out, const std::string& filter) {
    std::vector<Cfg> cfgs = all_configs();
    if (!filter.empty()) {
        std::ifstream f(filter);
        CHECK(f);
        std::vector<std::string> want;
        for (std::string line; std::getline(f, line);) if (!line.empty() && line[0] != '#') want.push_back(line.substr(0, line.find_last_not_of(" \r\n\t") + 1));
        std::vector<Cfg> keep;
        for (const auto& w : want) {
            auto it = std::find_if(cfgs.begin(), cfgs.end(), [&](const Cfg& c) { return c.name == w; });
            if (it == cfgs.end()) { std::fprintf(stderr, "unknown config %s\n", w.c_str()); return 2; }
            keep.push_back(*it);
        }
        cfgs = keep;
    }
    auto t0 = std::chrono::steady_clock::now();
    std::vector<GInst> gs = load_graphs();
    std::fprintf(stderr, "graphs ready in %.1f s; %zu configs x %zu graphs x %d seeds at %lld evals/op\n", secs_since(t0), cfgs.size(), gs.size(), seeds, evals_per_op);
    struct Task { size_t c, g; int seed; };
    std::vector<Task> tasks;
    for (size_t g = 0; g < gs.size(); ++g)  // big graphs first, so the slowest runs do not end up last
        for (size_t c = 0; c < cfgs.size(); ++c)
            for (int s = 0; s < (cfgs[c].run ? seeds : 1); ++s) tasks.push_back({c, g, s});
    std::stable_sort(tasks.begin(), tasks.end(), [&](const Task& a, const Task& b) { return gs[a.g].in.n > gs[b.g].in.n; });
    std::vector<std::string> rows(tasks.size());
    int finished = 0;
#pragma omp parallel for schedule(dynamic)
    for (int i = 0; i < int(tasks.size()); ++i) {
        const Task& t = tasks[size_t(i)];
        rows[size_t(i)] = one_run(cfgs[t.c], gs[t.g], evals_per_op, t.seed);
        int f;
#pragma omp atomic capture
        f = ++finished;
        if (f % 500 == 0) std::fprintf(stderr, "  %d / %zu runs, %.0f s\n", f, tasks.size(), secs_since(t0));
    }
    Csv csv(out, "config,engine,fit,win,seed_mode,evals_per_op,instance_id,family,n,seed,ref,gpp,lb_trap,best_peak,gap_pct,closed,best_at_share,time_s,"
                 "generations,lns_calls,lns_gains,arena");
    for (const auto& r : rows) csv.row("%s", r.c_str());
    std::fprintf(stderr, "done: %zu runs in %.1f s\n", rows.size(), secs_since(t0));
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
    for (const auto& c : cfgs) one_run(c, G, 20, 0);  // one_run CHECKs legality, the simulated peak and the bound
    for (const char* name : {"gakeys.lexi.wr.s6", "gomL+px.sum.wp.s5", "brkga.peak.wr.s0", "lns.lexi.wp.s0"}) {
        auto it = std::find_if(cfgs.begin(), cfgs.end(), [&](const Cfg& c) { return c.name == name; });
        CHECK(it != cfgs.end());
        std::string a = one_run(*it, G, 50, 3), b = one_run(*it, G, 50, 3);
        auto field = [](const std::string& s, int k) { size_t p = 0; for (int i = 0; i < k; ++i) p = s.find(',', p) + 1; return s.substr(p, s.find(',', p) - p); };
        for (int k : {13, 16, 18, 21}) CHECK(field(a, k) == field(b, k));  // best_peak, best_at_share, generations, arena (not the time)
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
