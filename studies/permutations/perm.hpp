// Shared by the permutation screen and its follow-ups (studies/confirm-winner, gomea-budget, gp-beam):
// the GP rule port, graph preparation, the extra engines, the factorial configs and one scored run.
#pragma once
#include "../../src/solve.hpp"
#include <chrono>
#include <omp.h>
#include <set>

inline double secs_since(std::chrono::steady_clock::time_point t0) { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); }

// ---------------------------------------------------------------- the GP rule (branch gp-rules)
// Frozen rule GPP of studies/gp-rules/res/parsimony/rules.txt (2026-12-09): priority (OUT - FREE) / BLEVEL / max(BLEVEL, OUT),
// the ready op with the least priority runs. Port of rule_peak() in gp.cpp with the tree replaced by a function:
// protected division (|b| < 1e-9 gives 1), priorities within a relative 1e-9 tie, ties go to the smaller output, then
// the lower id. Selftest: OUT - FREE and OUT reproduce greedy_delta and greedy_small, as in gp.cpp.
struct RuleFeat { double out, fr, blevel; };
template <class Prio>
inline std::vector<int> rule_order(const Graph& g, Prio prio) {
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
inline double pdiv(double a, double b) { return std::fabs(b) < 1e-9 ? 1.0 : a / b; }
inline std::vector<int> gpp_order(const Graph& g) {
    return rule_order(g, [](const RuleFeat& f) { return pdiv(pdiv(f.out - f.fr, f.blevel), std::max(f.blevel, f.out)); });
}

// ---------------------------------------------------------------- graphs
struct GInst { Instance in; std::vector<int> gpp, best6; int gpp_peak = 0, best6_peak = 0; };
inline GInst make_one(const std::string& id, uint64_t master) {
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
inline void brkga_x(Eval& e, Rng& rng, const Instance& in, int pop, bool seeded, int k, bool peak_win) {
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
inline void ls_x(Eval& e, Rng& rng, const Instance& in, bool seeded, bool accept_equal) {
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
inline std::vector<Cfg> all_configs(bool charge_dups = false) {  // charge_dups: GA duplicate children cost n (section 6)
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
                    GaConfig c; c.variant = G.v; c.pop = 32; c.lns_k = W.k; c.lns_peak = W.peak; c.seeded = sd; c.charge_dups = charge_dups;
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
inline std::string one_run(const Cfg& c, const GInst& G, i64 evals_per_op, int seed, uint64_t master) {
    const Instance& in = G.in;
    Instance s = in;  // the seed order travels in ref_order
    if (c.seed == "s6") s.ref_order = G.best6;
    if (c.seed == "gpp") s.ref_order = G.gpp;
    i64 budget = evals_per_op * in.g.n * in.g.n;
    Rng rng(hash_mix(hash_mix(hash_mix(master, hash_str(in.id)), hash_str(c.name)), uint64_t(seed)));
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
    std::snprintf(buf, sizeof buf, "%s,%s,%s,%s,%s,%lld,%s,%s,%d,%d,%d,%d,%d,%d,%.3f,%.4f,%.4f,%.3f,%.0f,%.0f,%.0f,%d,%.0f,%.0f,%.0f", c.name.c_str(), c.engine.c_str(),
                  c.fit.c_str(), c.win.c_str(), c.seed.c_str(), evals_per_op, in.id.c_str(), in.family.c_str(), in.n, seed, in.ref, G.gpp_peak, in.lb_trap,
                  e.best, gap, closed, budget ? double(e.steps_at_best) / double(budget) : 0.0, dt, stat("generations"), stat("lns_calls"), stat("lns_gains"), arena, stat("proved_opt"), stat("pops"), stat("max_pop"));
    return buf;
}

// Every graph id prepared in parallel (make_one runs the bounds, the slow part).
inline std::vector<GInst> load_graphs(const std::vector<std::string>& ids, uint64_t master) {
    std::vector<GInst> gs(ids.size());
#pragma omp parallel for schedule(dynamic)
    for (int i = 0; i < int(gs.size()); ++i) gs[size_t(i)] = make_one(ids[size_t(i)], master);
    return gs;
}
// Configs picked by name (unknown names are an error).
inline std::vector<Cfg> pick(const std::vector<Cfg>& all, const std::vector<std::string>& names) {
    std::vector<Cfg> keep;
    for (const auto& w : names) {
        auto it = std::find_if(all.begin(), all.end(), [&](const Cfg& c) { return c.name == w; });
        if (it == all.end()) { std::fprintf(stderr, "unknown config %s\n", w.c_str()); std::exit(2); }
        keep.push_back(*it);
    }
    return keep;
}
// Every (config, graph, seed) run, spread over the OpenMP threads; rows in task order (deterministic file).
inline void run_grid(const std::vector<Cfg>& cfgs, const std::vector<GInst>& gs, i64 evals_per_op, int seeds, uint64_t master, const std::string& out) {
    auto t0 = std::chrono::steady_clock::now();
    std::fprintf(stderr, "%zu configs x %zu graphs x %d seeds at %lld evals/op\n", cfgs.size(), gs.size(), seeds, evals_per_op);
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
        rows[size_t(i)] = one_run(cfgs[t.c], gs[t.g], evals_per_op, t.seed, master);
        int f;
#pragma omp atomic capture
        f = ++finished;
        if (f % 500 == 0) std::fprintf(stderr, "  %d / %zu runs, %.0f s\n", f, tasks.size(), secs_since(t0));
    }
    Csv csv(out, "config,engine,fit,win,seed_mode,evals_per_op,instance_id,family,n,seed,ref,gpp,lb_trap,best_peak,gap_pct,closed,best_at_share,time_s,"
                 "generations,lns_calls,lns_gains,arena,proved_opt,pops,max_pop");
    for (const auto& r : rows) csv.row("%s", r.c_str());
    std::fprintf(stderr, "done: %zu runs in %.1f s\n", rows.size(), secs_since(t0));
}
