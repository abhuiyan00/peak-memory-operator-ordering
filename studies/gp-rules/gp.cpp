// GP hyper-heuristic for peak-memory operator ordering.
// Genetic programming evolves the priority rule of a list scheduler on training graphs. The frozen rule then orders
// unseen graphs in one pass, with no search. Single TU over the project headers (read-only), like
// studies/leximax-confirm/main_combo.cpp.
//   gp selftest
//   gp sets <out_dir>                                  manifests of the training and validation graphs
//   gp evolve <gp|rs> <run0> <count> <out_dir> [pop] [gens]   independent runs; best-of-run rule of each
//   gp evolve gpp <run0> <count> <out_dir> <pop> <gens> <alpha>  GP with parsimony pressure (size penalty alpha), simplified
//   gp simplify <rules.txt> <label> <out.txt>          simplify one rule on the training set (never worse there)
//   gp test <rules.txt> <out_dir> [master] [tag]       fresh test graphs and real networks: heuristics and every rule
//   gp anchor <out_dir> <evals_per_op> <seeds>         GA keys + random window on the selected test graphs (context)
#include "../../src/solve.hpp"
#include <array>
#include <chrono>
#include <cmath>
#include <filesystem>
#include <sstream>

static double secs_since(std::chrono::steady_clock::time_point t0) {
    return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
}

// ---------------------------------------------------------------- rule language
// Terminals: features of one ready op v in the current state. Size features are divided by the graph's mean op size,
// so a rule does not depend on the unit (abstract sizes 1-64 or KiB).
enum Term { T_OUT, T_FREE, T_IN, T_CREDIT, T_NSUCC, T_UNLOCK, T_SUCCOUT, T_BLEVEL, T_TLEVEL, T_CUR, T_PEAK, T_READY, NTERM };
static const char* TERM_NAME[NTERM] = {"OUT", "FREE", "IN", "CREDIT", "NSUCC", "UNLOCK", "SUCCOUT", "BLEVEL", "TLEVEL", "CUR", "PEAK", "READY"};
// OUT     output size of v                                 FREE    inputs freed by running v (v is their last consumer)
// IN      all input sizes of v                             CREDIT  sum of size(u) / consumers of u still to run, over inputs u
// NSUCC   consumers of v                                   UNLOCK  consumers of v that become ready when v runs
// SUCCOUT output sizes of v's consumers                    BLEVEL  longest path from v to an output / longest path
// TLEVEL  longest path from an input to v / longest path   CUR     memory held before v runs
// PEAK    peak so far                                      READY   number of ready ops
enum Func { F_ADD, F_SUB, F_MUL, F_DIV, F_MIN, F_MAX, NFUNC };
static const char* FUNC_NAME[NFUNC] = {"ADD", "SUB", "MUL", "DIV", "MIN", "MAX"};
constexpr int NF = NFUNC, NT = NTERM;
constexpr uint8_t OP_TERM0 = NF, OP_CONST = NF + NT;

struct Node { uint8_t op; double c; };
using Tree = std::vector<Node>;  // prefix order
static int arity(uint8_t op) { return op < NFUNC ? 2 : 0; }

static double eval_at(const Tree& t, size_t& i, const double* f) {
    const Node& nd = t[i++];
    if (nd.op == OP_CONST) return nd.c;
    if (nd.op >= OP_TERM0) return f[nd.op - OP_TERM0];
    double a = eval_at(t, i, f), b = eval_at(t, i, f);
    switch (nd.op) {
        case F_ADD: return a + b;
        case F_SUB: return a - b;
        case F_MUL: return a * b;
        case F_DIV: return std::fabs(b) < 1e-9 ? 1.0 : a / b;  // protected division (Koza)
        case F_MIN: return std::min(a, b);
        default: return std::max(a, b);
    }
}
static double eval_tree(const Tree& t, const double* f) { size_t i = 0; return eval_at(t, i, f); }
static size_t subtree_end(const Tree& t, size_t i) {
    int need = 1;
    while (need > 0) { CHECK(i < t.size()); need += arity(t[i].op) - 1; ++i; }
    return i;
}
static int depth_of(const Tree& t) {  // a single terminal has depth 0
    int best = 0;
    std::vector<int> open;  // remaining children of each open function node
    for (const Node& nd : t) {
        int d = int(open.size());
        best = std::max(best, d);
        if (!open.empty()) --open.back();
        if (arity(nd.op)) open.push_back(2);
        while (!open.empty() && open.back() == 0) open.pop_back();
    }
    return best;
}
static bool well_formed(const Tree& t) {
    if (t.empty()) return false;
    int need = 1;  // open argument slots; must reach 0 exactly at the last node
    for (size_t i = 0; i < t.size(); ++i) {
        if (t[i].op > OP_CONST || need == 0) return false;
        need += arity(t[i].op) - 1;
    }
    return need == 0;
}

static std::string to_prefix(const Tree& t) {
    std::string s;
    char buf[40];
    for (const Node& nd : t) {
        if (!s.empty()) s += ' ';
        if (nd.op < NFUNC) s += FUNC_NAME[nd.op];
        else if (nd.op < OP_CONST) s += TERM_NAME[nd.op - OP_TERM0];
        else { std::snprintf(buf, sizeof buf, "%.17g", nd.c); s += buf; }
    }
    return s;
}
static bool from_prefix(const std::string& s, Tree& t) {
    t.clear();
    std::istringstream ss(s);
    std::string tok;
    while (ss >> tok) {
        Node nd{OP_CONST, 0.0};
        bool found = false;
        for (int k = 0; k < NFUNC && !found; ++k) if (tok == FUNC_NAME[k]) { nd.op = uint8_t(k); found = true; }
        for (int k = 0; k < NTERM && !found; ++k) if (tok == TERM_NAME[k]) { nd.op = uint8_t(OP_TERM0 + k); found = true; }
        if (!found) {
            char* end = nullptr;
            nd.c = std::strtod(tok.c_str(), &end);
            if (*end) return false;
        }
        t.push_back(nd);
    }
    return well_formed(t);
}
static std::string infix_at(const Tree& t, size_t& i) {
    const Node& nd = t[i++];
    char buf[40];
    if (nd.op == OP_CONST) { std::snprintf(buf, sizeof buf, "%.3g", nd.c); return buf; }
    if (nd.op >= OP_TERM0) return TERM_NAME[nd.op - OP_TERM0];
    std::string a = infix_at(t, i);
    bool md = t[i].op == F_MUL || t[i].op == F_DIV;  // a right-hand product or quotient needs brackets: a / (b * c)
    std::string b = infix_at(t, i);
    if (md) b = "(" + b + ")";
    switch (nd.op) {
        case F_ADD: return "(" + a + " + " + b + ")";
        case F_SUB: return "(" + a + " - " + b + ")";
        case F_MUL: return a + " * " + b;
        case F_DIV: return a + " / " + b;
        case F_MIN: return "min(" + a + ", " + b + ")";
        default: return "max(" + a + ", " + b + ")";
    }
}
static std::string to_infix(const Tree& t) { size_t i = 0; return infix_at(t, i); }

// ---------------------------------------------------------------- the list scheduler a rule drives
struct Prep {  // per-graph values, computed once
    const Graph* g = nullptr;
    double smean = 1;
    std::vector<double> blevel, tlevel, succout;
};
static Prep prep_graph(const Graph& g) {
    Prep p;
    p.g = &g;
    double sum = 0;
    for (int s : g.size) sum += s;
    p.smean = sum > 0 ? sum / g.n : 1.0;
    std::vector<int> t(size_t(g.n), 0), b(size_t(g.n), 0);
    for (int v = 0; v < g.n; ++v) for (int u : g.pred[size_t(v)]) t[size_t(v)] = std::max(t[size_t(v)], t[size_t(u)] + 1);  // ids are topological
    for (int v = g.n - 1; v >= 0; --v) for (int w : g.succ[size_t(v)]) b[size_t(v)] = std::max(b[size_t(v)], b[size_t(w)] + 1);
    int L = std::max(1, *std::max_element(t.begin(), t.end()));
    for (int v = 0; v < g.n; ++v) {
        p.tlevel.push_back(double(t[size_t(v)]) / L);
        p.blevel.push_back(double(b[size_t(v)]) / L);
        double so = 0;
        for (int w : g.succ[size_t(v)]) so += g.size[size_t(w)];
        p.succout.push_back(so / p.smean);
    }
    return p;
}

// Run the ready op with the LEAST priority. Priorities within a relative 1e-9 count as equal; ties then go to the
// smaller output, then the lower id, as in order_greedy (so the rules OUT and OUT - FREE reproduce greedy_small and
// greedy_delta exactly; selftest). A non-finite priority ranks last. Returns the peak; the order if asked.
static int rule_peak(const Prep& p, const Tree& t, std::vector<int>* order = nullptr) {
    const Graph& g = *p.g;
    std::vector<int> missing(size_t(g.n)), left(size_t(g.n)), ready;
    for (int v = 0; v < g.n; ++v) {
        missing[size_t(v)] = int(g.pred[size_t(v)].size());
        left[size_t(v)] = int(g.succ[size_t(v)].size());
        if (!missing[size_t(v)]) ready.push_back(v);
    }
    if (order) order->clear();
    const double sm = p.smean;
    int cur = 0, peak = 0;
    double f[NTERM];
    while (!ready.empty()) {
        std::sort(ready.begin(), ready.end());
        size_t bi = 0;
        double bp = 0;
        for (size_t i = 0; i < ready.size(); ++i) {
            int v = ready[i];
            double fr = 0, in = 0, credit = 0;
            for (int u : g.pred[size_t(v)]) {
                double su = g.size[size_t(u)];
                in += su;
                credit += su / left[size_t(u)];
                if (left[size_t(u)] == 1) fr += su;
            }
            int unlock = 0;
            for (int w : g.succ[size_t(v)]) unlock += missing[size_t(w)] == 1;
            f[T_OUT] = g.size[size_t(v)] / sm; f[T_FREE] = fr / sm; f[T_IN] = in / sm; f[T_CREDIT] = credit / sm;
            f[T_NSUCC] = double(g.succ[size_t(v)].size()); f[T_UNLOCK] = unlock; f[T_SUCCOUT] = p.succout[size_t(v)];
            f[T_BLEVEL] = p.blevel[size_t(v)]; f[T_TLEVEL] = p.tlevel[size_t(v)];
            f[T_CUR] = cur / sm; f[T_PEAK] = peak / sm; f[T_READY] = double(ready.size());
            double pr = eval_tree(t, f);
            if (!std::isfinite(pr)) pr = 1e300;
            if (i == 0) { bp = pr; continue; }
            double tol = 1e-9 * std::max({1.0, std::fabs(pr), std::fabs(bp)});
            if (pr < bp - tol || (pr <= bp + tol && g.size[size_t(v)] < g.size[size_t(ready[bi])])) { bi = i; bp = pr; }
        }
        int v = ready[bi];
        ready.erase(ready.begin() + std::ptrdiff_t(bi));
        if (order) order->push_back(v);
        cur += g.size[size_t(v)];
        peak = std::max(peak, cur);
        for (int u : g.pred[size_t(v)]) if (--left[size_t(u)] == 0) cur -= g.size[size_t(u)];
        for (int w : g.succ[size_t(v)]) if (--missing[size_t(w)] == 0) ready.push_back(w);
    }
    return peak;
}

// ---------------------------------------------------------------- graph sets
static const std::vector<std::string> FAMILIES{"pumpkin", "layered", "randwire", "cells1", "cells3"};  // chain: no freedom
static const char* DISTS[3] = {"uniform", "skewed", "shapes"};
static const uint64_t TRAIN_MASTER = 1, VAL_MASTER = 20261208, TEST_MASTER = 20261209;

// Same generation as make_instances (gen_seed = hash_mix(master, hash_str(id))); heuristics and certified bounds,
// and the exact DP when dp_cap > 0. low = the best known lower reference: the optimum if the DP finished, else lb_trap.
struct GInst { Instance in; int low = 0; bool low_exact = false; };
static GInst make_inst(const std::string& cell, const std::string& tag, uint64_t master, i64 dp_cap) {
    GInst x;
    Instance& in = x.in;
    in.cell = cell; in.id = cell + "-" + tag;
    in.family = cell.substr(0, cell.find('-'));
    size_t p = cell.find("-n") + 2;
    in.n = std::atoi(cell.c_str() + p);
    std::string dist = cell.substr(cell.find('-', p) + 1);
    in.dist = dist == "uniform" ? SizeDist::Uniform : dist == "skewed" ? SizeDist::Skewed : SizeDist::Shapes;
    in.role = "gp";
    in.gen_seed = hash_mix(master, hash_str(in.id));
    Rng r(in.gen_seed);
    in.g = make_graph(in.family, in.n, in.dist, r);
    if (dp_cap > 0) prepare(in, dp_cap);
    else {  // prepare() without the DP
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
    }
    x.low_exact = in.opt >= 0;
    x.low = x.low_exact ? in.opt : in.lb_trap;
    return x;
}
static std::string cell_name(const std::string& fam, int n, int d) { return fam + "-n" + std::to_string(n) + "-" + DISTS[d]; }

struct GSet {
    std::vector<GInst> x;
    std::vector<Prep> prep;
    void finish() { prep.clear(); for (auto& e : x) prep.push_back(prep_graph(e.in.g)); }  // after x stops growing
};
// Training: the pilot's tuning graphs (master seed 1, tags u00-u02) of the five families at n = 50 and 100: 90 graphs.
static GSet train_set() {
    GSet s;
    for (const auto& fam : FAMILIES) for (int n : {50, 100}) for (int d = 0; d < 3; ++d)
        for (int k = 0; k < 3; ++k) { char tag[8]; std::snprintf(tag, sizeof tag, "u%02d", k); s.x.push_back(make_inst(cell_name(fam, n, d), tag, TRAIN_MASTER, 0)); }
    s.finish();
    return s;
}
// Validation: new master seed, tags v00-v01, same cells: 60 graphs. Used only to pick one rule out of the run-bests.
static GSet val_set() {
    GSet s;
    for (const auto& fam : FAMILIES) for (int n : {50, 100}) for (int d = 0; d < 3; ++d)
        for (int k = 0; k < 2; ++k) { char tag[8]; std::snprintf(tag, sizeof tag, "v%02d", k); s.x.push_back(make_inst(cell_name(fam, n, d), tag, VAL_MASTER, 0)); }
    s.finish();
    return s;
}
// Fitness: mean over graphs of peak(rule) / ref, ref = best of the five production heuristics. Lower is better;
// 1 = as good as the best of five on average.
static double fitness(const GSet& s, const Tree& t) {
    double sum = 0;
    for (size_t i = 0; i < s.x.size(); ++i) sum += double(rule_peak(s.prep[i], t)) / s.x[i].in.ref;
    return sum / double(s.x.size());
}

// ---------------------------------------------------------------- GP
struct GpParams {
    int pop = 200, gens = 50, tour = 7, init_min = 2, init_max = 6, max_depth = 8, mut_depth = 4;
    double p_cross = 0.85, p_mut = 0.10;  // reproduction: the rest (0.05)
    double alpha = 0;  // parsimony pressure: selection minimises training fitness + alpha * tree size
};
struct RuleInd { Tree t; double fit = 1e300, raw = 1e300; };  // fit: what selection minimises; raw: training fitness
static bool better_rule(const RuleInd& a, const RuleInd& b) {  // lower fitness; then the smaller tree
    if (a.fit < b.fit - 1e-12) return true;
    if (b.fit < a.fit - 1e-12) return false;
    return a.t.size() < b.t.size();
}
struct Gp {
    Rng& r;
    const GpParams& P;
    void gen(Tree& t, int d, int maxd, bool full) {
        bool term = d >= maxd || (!full && d > 0 && r.below(NF + NT + 1) >= uint32_t(NF));  // grow: terminals incl. the constant
        if (term) {
            uint32_t k = r.below(NTERM + 1);
            t.push_back(k == NTERM ? Node{OP_CONST, 2 * r.real() - 1} : Node{uint8_t(OP_TERM0 + k), 0.0});
            return;
        }
        t.push_back(Node{uint8_t(r.below(NFUNC)), 0.0});
        gen(t, d + 1, maxd, full);
        gen(t, d + 1, maxd, full);
    }
    Tree random_tree(int maxd, bool full) { Tree t; gen(t, 0, maxd, full); return t; }
    Tree ramped(int i) {  // ramped half-and-half over depths init_min..init_max
        int depths = P.init_max - P.init_min + 1;
        return random_tree(P.init_min + i % depths, (i / depths) % 2 == 0);
    }
    size_t pick_node(const Tree& t) {  // Koza: an internal node with probability 0.9
        std::vector<size_t> inner, leaf;
        for (size_t i = 0; i < t.size(); ++i) (arity(t[i].op) ? inner : leaf).push_back(i);
        if (!inner.empty() && r.real() < 0.9) return inner[r.below(uint32_t(inner.size()))];
        return leaf[r.below(uint32_t(leaf.size()))];
    }
    Tree splice(const Tree& a, size_t i, const Tree& b, size_t j, size_t je) {
        Tree c(a.begin(), a.begin() + std::ptrdiff_t(i));
        c.insert(c.end(), b.begin() + std::ptrdiff_t(j), b.begin() + std::ptrdiff_t(je));
        c.insert(c.end(), a.begin() + std::ptrdiff_t(subtree_end(a, i)), a.end());
        return c;
    }
    Tree crossover(const Tree& a, const Tree& b) {
        size_t i = pick_node(a), j = pick_node(b);
        Tree c = splice(a, i, b, j, subtree_end(b, j));
        return depth_of(c) <= P.max_depth ? c : a;  // too deep: keep the parent (Koza)
    }
    Tree mutate(const Tree& a) {
        size_t i = pick_node(a);
        Tree sub = random_tree(P.mut_depth, false);
        Tree c = splice(a, i, sub, 0, sub.size());
        return depth_of(c) <= P.max_depth ? c : a;
    }
    const RuleInd& tournament(const std::vector<RuleInd>& pop) {
        size_t b = r.below(uint32_t(pop.size()));
        for (int k = 1; k < P.tour; ++k) { size_t c = r.below(uint32_t(pop.size())); if (better_rule(pop[c], pop[b])) b = c; }
        return pop[b];
    }
};
static void eval_all(const GSet& s, std::vector<RuleInd>& pop, size_t from, double alpha) {
#pragma omp parallel for schedule(dynamic)
    for (int i = int(from); i < int(pop.size()); ++i) {
        RuleInd& x = pop[size_t(i)];
        x.raw = fitness(s, x.t);
        x.fit = x.raw + alpha * double(x.t.size());  // alpha = 0: fit == raw exactly
    }
}
struct RunOut { RuleInd best; i64 evals = 0; std::vector<std::pair<double, double>> curve; };  // curve: (training fitness of the best, mean size) per generation
// Generational GP with one elite. evals = rules evaluated on the training set.
static RunOut run_gp(const GSet& tr, const GpParams& P, uint64_t seed) {
    Rng r(seed);
    Gp gp{r, P};
    std::vector<RuleInd> pop(size_t(P.pop));
    for (int i = 0; i < P.pop; ++i) pop[size_t(i)].t = gp.ramped(i);
    eval_all(tr, pop, 0, P.alpha);
    RunOut out;
    out.evals = P.pop;
    for (int g = 0;; ++g) {
        std::stable_sort(pop.begin(), pop.end(), better_rule);
        if (better_rule(pop[0], out.best)) out.best = pop[0];
        double ms = 0;
        for (const auto& x : pop) ms += double(x.t.size());
        out.curve.emplace_back(out.best.raw, ms / P.pop);
        if (g + 1 >= P.gens) break;
        std::vector<RuleInd> next{pop[0]};
        while (int(next.size()) < P.pop) {
            double u = r.real();
            RuleInd c;
            if (u < P.p_cross) c.t = gp.crossover(gp.tournament(pop).t, gp.tournament(pop).t);
            else if (u < P.p_cross + P.p_mut) c.t = gp.mutate(gp.tournament(pop).t);
            else c.t = gp.tournament(pop).t;
            next.push_back(std::move(c));
        }
        eval_all(tr, next, 1, P.alpha);
        out.evals += P.pop - 1;
        pop = std::move(next);
    }
    return out;
}
// Control: random search over rules with the same evaluation count and the GP's own initial distribution.
static RunOut run_rs(const GSet& tr, const GpParams& P, uint64_t seed) {
    Rng r(seed);
    Gp gp{r, P};
    i64 total = P.pop + i64(P.gens - 1) * (P.pop - 1);
    RunOut out;
    const int chunk = 256;
    for (i64 done = 0; done < total;) {
        int m = int(std::min<i64>(chunk, total - done));
        std::vector<RuleInd> batch(static_cast<size_t>(m));
        for (int i = 0; i < m; ++i) batch[size_t(i)].t = gp.ramped(int(done + i));
        eval_all(tr, batch, 0, P.alpha);
        for (const auto& x : batch) if (better_rule(x, out.best)) out.best = x;
        done += m;
        out.curve.emplace_back(out.best.raw, 0.0);
    }
    out.evals = total;
    return out;
}

// Post-hoc simplification (editing). One step replaces a function node by one of its two subtrees or by the constant
// 0 or 1, or folds a subtree without terminals into its value. Take the first step, in prefix order of the node, that
// leaves the training fitness no worse; repeat until no step qualifies. Every step shrinks the tree, so it ends, and the
// result is never larger and never worse on training. It can change the rule on unseen graphs.
static Tree simplify(const GSet& tr, Tree t) {
    double cur = fitness(tr, t);
    for (;;) {
        std::vector<Tree> cand;
        for (size_t i = 0; i < t.size(); ++i) {
            if (!arity(t[i].op)) continue;
            size_t e = subtree_end(t, i), m = subtree_end(t, i + 1);
            std::vector<Tree> subs;
            if (std::all_of(t.begin() + std::ptrdiff_t(i), t.begin() + std::ptrdiff_t(e), [](const Node& nd) { return nd.op < OP_TERM0 || nd.op == OP_CONST; })) {
                double f[NTERM] = {};
                subs.push_back(Tree{Node{OP_CONST, eval_tree(Tree(t.begin() + std::ptrdiff_t(i), t.begin() + std::ptrdiff_t(e)), f)}});
            }
            subs.emplace_back(t.begin() + std::ptrdiff_t(i + 1), t.begin() + std::ptrdiff_t(m));
            subs.emplace_back(t.begin() + std::ptrdiff_t(m), t.begin() + std::ptrdiff_t(e));
            subs.push_back(Tree{Node{OP_CONST, 0.0}});
            subs.push_back(Tree{Node{OP_CONST, 1.0}});
            for (const Tree& s : subs) {
                Tree u(t.begin(), t.begin() + std::ptrdiff_t(i));
                u.insert(u.end(), s.begin(), s.end());
                u.insert(u.end(), t.begin() + std::ptrdiff_t(e), t.end());
                cand.push_back(std::move(u));
            }
        }
        std::vector<double> fit(cand.size());
#pragma omp parallel for schedule(dynamic)
        for (int k = 0; k < int(cand.size()); ++k) fit[size_t(k)] = fitness(tr, cand[size_t(k)]);
        size_t k = 0;
        while (k < cand.size() && fit[k] > cur + 1e-12) ++k;
        if (k == cand.size()) return t;
        t = std::move(cand[k]);
        cur = std::min(cur, fit[k]);
    }
}

// ---------------------------------------------------------------- commands
static int cmd_sets(const std::string& dir) {
    std::filesystem::create_directories(dir);
    for (int k = 0; k < 2; ++k) {
        GSet s = k == 0 ? train_set() : val_set();
        Csv csv(dir + (k == 0 ? "/train_graphs.csv" : "/val_graphs.csv"), "instance_id,n,edges,gen_seed,graph_hash,ref,lb_trap,greedy_delta,stock");
        for (const auto& e : s.x) {
            int edges = 0;
            for (const auto& p : e.in.g.pred) edges += int(p.size());
            csv.row("%s,%d,%d,%llu,%llu,%d,%d,%d,%d", e.in.id.c_str(), e.in.n, edges, static_cast<unsigned long long>(e.in.gen_seed),
                    static_cast<unsigned long long>(e.in.g.hash()), e.in.ref, e.in.lb_trap, e.in.heur[4], e.in.heur[0]);
        }
    }
    return 0;
}

static int cmd_evolve_gpp(int run0, int count, const std::string& dir, int pop, int gens, double alpha);
static int cmd_evolve(const std::string& kind, int run0, int count, const std::string& dir, int pop, int gens) {
    CHECK(kind == "gp" || kind == "rs");
    std::filesystem::create_directories(dir);
    GpParams P;
    if (pop > 0) P.pop = pop;
    if (gens > 0) P.gens = gens;
    auto t0 = std::chrono::steady_clock::now();
    GSet tr = train_set(), va = val_set();
    std::printf("%s: sets ready in %.1f s (train %zu, validation %zu graphs)\n", kind.c_str(), secs_since(t0), tr.x.size(), va.x.size());
    char name[64];
    std::snprintf(name, sizeof name, "/runs_%s_%02d_%02d.csv", kind.c_str(), run0, run0 + count - 1);
    Csv csv(dir + name, "kind,run,seed,pop,gens,evals,train_fit,val_fit,size,depth,time_s,rule,infix");
    std::snprintf(name, sizeof name, "/curve_%s_%02d_%02d.csv", kind.c_str(), run0, run0 + count - 1);
    Csv cur(dir + name, "kind,run,step,best_train_fit,mean_size");
    for (int run = run0; run < run0 + count; ++run) {
        auto t1 = std::chrono::steady_clock::now();
        uint64_t seed = hash_mix(hash_mix(0x6770, hash_str(kind)), uint64_t(run));
        RunOut o = kind == "gp" ? run_gp(tr, P, seed) : run_rs(tr, P, seed);
        double vf = fitness(va, o.best.t);
        double dt = secs_since(t1);
        csv.row("%s,%d,%llu,%d,%d,%lld,%.9f,%.9f,%zu,%d,%.2f,%s,\"%s\"", kind.c_str(), run, static_cast<unsigned long long>(seed), P.pop, P.gens, o.evals,
                o.best.fit, vf, o.best.t.size(), depth_of(o.best.t), dt, to_prefix(o.best.t).c_str(), to_infix(o.best.t).c_str());
        std::fflush(csv.f);
        for (size_t s = 0; s < o.curve.size(); ++s) cur.row("%s,%d,%zu,%.9f,%.2f", kind.c_str(), run, s, o.curve[s].first, o.curve[s].second);
        std::printf("%s run %d: train %.5f val %.5f size %zu (%.1f s)  %s\n", kind.c_str(), run, o.best.fit, vf, o.best.t.size(), dt, to_infix(o.best.t).c_str());
        std::fflush(stdout);
    }
    return 0;
}

// GP with parsimony pressure (PREREGISTRATION-parsimony.md): selection minimises training fitness + alpha * size, and
// each run-best is simplified on the training set before validation. Run seeds do not depend on alpha, so the runs of
// different alphas start from the same populations (common random numbers).
static int cmd_evolve_gpp(int run0, int count, const std::string& dir, int pop, int gens, double alpha) {
    CHECK(pop > 0 && gens > 0 && alpha > 0);
    std::filesystem::create_directories(dir);
    GpParams P;
    P.pop = pop; P.gens = gens; P.alpha = alpha;
    auto t0 = std::chrono::steady_clock::now();
    GSet tr = train_set(), va = val_set();
    std::printf("gpp alpha %g: sets ready in %.1f s\n", alpha, secs_since(t0));
    char name[96];
    std::snprintf(name, sizeof name, "/runs_gpp_a%g_%02d_%02d.csv", alpha, run0, run0 + count - 1);
    Csv csv(dir + name, "kind,run,seed,pop,gens,alpha,evals,train_fit,val_fit,size,depth,raw_train_fit,raw_size,time_s,rule,infix,raw_rule");
    std::snprintf(name, sizeof name, "/curve_gpp_a%g_%02d_%02d.csv", alpha, run0, run0 + count - 1);
    Csv cur(dir + name, "kind,run,step,best_train_fit,mean_size");
    for (int run = run0; run < run0 + count; ++run) {
        auto t1 = std::chrono::steady_clock::now();
        uint64_t seed = hash_mix(hash_mix(0x6770, hash_str("gpp")), uint64_t(run));
        RunOut o = run_gp(tr, P, seed);
        Tree s = simplify(tr, o.best.t);
        double tf = fitness(tr, s), vf = fitness(va, s), dt = secs_since(t1);
        CHECK(tf <= o.best.raw + 1e-9 && s.size() <= o.best.t.size());
        csv.row("gpp,%d,%llu,%d,%d,%g,%lld,%.9f,%.9f,%zu,%d,%.9f,%zu,%.2f,%s,\"%s\",%s", run, static_cast<unsigned long long>(seed), P.pop, P.gens, alpha,
                o.evals, tf, vf, s.size(), depth_of(s), o.best.raw, o.best.t.size(), dt, to_prefix(s).c_str(), to_infix(s).c_str(), to_prefix(o.best.t).c_str());
        std::fflush(csv.f);
        for (size_t k = 0; k < o.curve.size(); ++k) cur.row("gpp,%d,%zu,%.9f,%.2f", run, k, o.curve[k].first, o.curve[k].second);
        std::printf("gpp a%g run %d: train %.5f val %.5f size %zu (raw %zu) (%.1f s)  %s\n", alpha, run, tf, vf, s.size(), o.best.t.size(), dt, to_infix(s).c_str());
        std::fflush(stdout);
    }
    return 0;
}

// Test graphs (pre-registered, PREREGISTRATION.md): master seed 20261209, tags gNN; the five families at n = 50, 100,
// 200, three size distributions. Per cell candidates g00, g01, ... in order; the first 4 with headroom (ref > low)
// are selected, at most 30 candidates per cell. Exact DP capped at 500,000 done sets (the E1 cap).
static const i64 TEST_DP_CAP = 500000;
static const int TEST_PER_CELL = 4, TEST_MAX_CAND = 30;
// The parsimony follow-up draws a second fresh set the same way: master seed 20261210, tags hNN.
static std::vector<std::pair<GInst, bool>> test_candidates(uint64_t master = TEST_MASTER, char tag0 = 'g') {
    std::vector<std::string> cells;
    for (const auto& fam : FAMILIES) for (int n : {50, 100, 200}) for (int d = 0; d < 3; ++d) cells.push_back(cell_name(fam, n, d));
    std::vector<std::vector<std::pair<GInst, bool>>> per(cells.size());
#pragma omp parallel for schedule(dynamic)
    for (int c = 0; c < int(cells.size()); ++c) {
        int got = 0;
        for (int k = 0; k < TEST_MAX_CAND && got < TEST_PER_CELL; ++k) {
            char tag[8];
            std::snprintf(tag, sizeof tag, "%c%02d", tag0, k);
            GInst x = make_inst(cells[size_t(c)], tag, master, TEST_DP_CAP);
            bool sel = x.in.ref > x.low;
            got += sel;
            per[size_t(c)].emplace_back(std::move(x), sel);
        }
    }
    std::vector<std::pair<GInst, bool>> out;
    for (auto& v : per) for (auto& e : v) out.push_back(std::move(e));
    return out;
}

struct Rule { std::string label; Tree t; };
static std::vector<Rule> read_rules(const std::string& path) {
    std::vector<Rule> rules;
    FILE* f = std::fopen(path.c_str(), "rb");
    CHECK(f);
    char line[1 << 14];
    while (std::fgets(line, sizeof line, f)) {
        std::string s(line);
        while (!s.empty() && (s.back() == '\n' || s.back() == '\r')) s.pop_back();
        if (s.empty() || s[0] == '#') continue;
        size_t sp = s.find(' ');
        CHECK(sp != std::string::npos);
        Rule r{s.substr(0, sp), {}};
        CHECK(from_prefix(s.substr(sp + 1), r.t));
        rules.push_back(std::move(r));
    }
    std::fclose(f);
    return rules;
}

static int cmd_test(const std::string& rules_path, const std::string& dir, uint64_t master, char tag0) {
    std::filesystem::create_directories(dir);
    std::vector<Rule> rules = read_rules(rules_path);
    auto t0 = std::chrono::steady_clock::now();
    std::vector<std::pair<GInst, bool>> cand = test_candidates(master, tag0);
    // real networks: no selection rule, reported apart
    for (const char* file : {"googlenet", "darts_imagenet", "randwire_ws_small"}) {
        GInst x;
        std::string err;
        CHECK(read_graph(std::string("../../graphs/") + file + ".txt", x.in.g, err));
        x.in.id = std::string("real-") + file; x.in.cell = "real"; x.in.family = "real"; x.in.n = x.in.g.n; x.in.role = "real";
        prepare(x.in, 2000000);
        x.low_exact = x.in.opt >= 0;
        x.low = x.low_exact ? x.in.opt : x.in.lb_trap;
        cand.emplace_back(std::move(x), false);
    }
    std::printf("test: %zu graphs prepared in %.1f s\n", cand.size(), secs_since(t0));
    Csv gcsv(dir + "/test_graphs.csv", "instance_id,cell,family,n,dist,edges,gen_seed,graph_hash,ref,lb_trap,opt,low,low_exact,selected,dp_states");
    for (const auto& [x, sel] : cand) {
        int edges = 0;
        for (const auto& p : x.in.g.pred) edges += int(p.size());
        gcsv.row("%s,%s,%s,%d,%s,%d,%llu,%llu,%d,%d,%d,%d,%d,%d,%lld", x.in.id.c_str(), x.in.cell.c_str(), x.in.family.c_str(), x.in.n,
                 x.in.family == "real" ? "real" : dist_name(x.in.dist), edges, static_cast<unsigned long long>(x.in.gen_seed),
                 static_cast<unsigned long long>(x.in.g.hash()), x.in.ref, x.in.lb_trap, x.in.opt, x.low, int(x.low_exact), int(sel), x.in.dp_states);
    }
    // every heuristic and every rule on every graph; independent check of each order
    Csv pcsv(dir + "/test_peaks.csv", "instance_id,method,peak,us");
    for (const auto& [x, sel] : cand) {
        const Graph& g = x.in.g;
        for (size_t h = 0; h < heuristic_names().size(); ++h) {
            auto t1 = std::chrono::steady_clock::now();
            std::vector<int> o = heuristic_order(g, h);
            double us = secs_since(t1) * 1e6;
            int pk = simulate(g, o);
            CHECK(pk == x.in.heur[h]);
            pcsv.row("%s,%s,%d,%.1f", x.in.id.c_str(), heuristic_names()[h].c_str(), pk, us);
        }
        Prep p = prep_graph(g);
        for (const auto& r : rules) {
            std::vector<int> o;
            auto t1 = std::chrono::steady_clock::now();
            int pk = rule_peak(p, r.t, &o);
            double us = secs_since(t1) * 1e6;
            CHECK(is_legal(g, o) && simulate(g, o) == pk && pk >= x.in.lb_trap && (x.in.opt < 0 || pk >= x.in.opt));
            pcsv.row("%s,%s,%d,%.1f", x.in.id.c_str(), r.label.c_str(), pk, us);
        }
    }
    std::printf("test: done in %.1f s\n", secs_since(t0));
    return 0;
}

static int cmd_simplify(const std::string& rules_path, const std::string& label, const std::string& out) {
    GSet tr = train_set();
    for (const Rule& r : read_rules(rules_path)) {
        if (r.label != label) continue;
        auto t0 = std::chrono::steady_clock::now();
        Tree s = simplify(tr, r.t);
        double f0 = fitness(tr, r.t), f1 = fitness(tr, s);
        CHECK(f1 <= f0 + 1e-9 && s.size() <= r.t.size());
        FILE* f = std::fopen(out.c_str(), "wb");
        CHECK(f);
        std::fprintf(f, "# %s simplified on the training set: size %zu -> %zu, training fitness %.9f -> %.9f\n%ss %s\n", label.c_str(), r.t.size(), s.size(), f0, f1,
                     label.c_str(), to_prefix(s).c_str());
        std::fclose(f);
        std::printf("simplify %s: size %zu -> %zu, train %.5f -> %.5f (%.1f s)  %s\n", label.c_str(), r.t.size(), s.size(), f0, f1, secs_since(t0), to_infix(s).c_str());
        return 0;
    }
    std::fprintf(stderr, "no rule %s in %s\n", label.c_str(), rules_path.c_str());
    return 1;
}

static int cmd_anchor(const std::string& dir, i64 evals_per_op, int seeds) {
    std::vector<std::pair<GInst, bool>> cand = test_candidates();
    std::vector<const GInst*> sel;
    for (const auto& [x, s] : cand) if (s) sel.push_back(&x);
    GaConfig c;
    c.variant = Variant::KeysUniform; c.pop = 32; c.lns_k = 10; c.lns_peak = false;
    Method m = make_ga("ga_keys_p32_rndwin10", c);
    char name[96];
    std::snprintf(name, sizeof name, "/anchor_%s_%lld.csv", m.name.c_str(), evals_per_op);
    std::vector<std::array<double, 2>> res(sel.size() * size_t(seeds));
#pragma omp parallel for schedule(dynamic)
    for (int j = 0; j < int(res.size()); ++j) {
        const Instance& in = sel[size_t(j / seeds)]->in;
        int seed = j % seeds;
        i64 budget = evals_per_op * in.g.n * in.g.n;
        Rng rng(hash_mix(hash_mix(hash_mix(1, hash_str(in.id)), hash_str(m.name)), uint64_t(seed)));
        Eval e(in.g, m.mode, budget);
        auto t1 = std::chrono::steady_clock::now();
        m.run(e, rng, in);
        double dt = secs_since(t1);
        CHECK(e.best != INT_MAX && is_legal(in.g, e.best_order) && simulate(in.g, e.best_order) == e.best && e.best >= in.lb_trap);
        res[size_t(j)] = {double(e.best), dt};
    }
    Csv csv(dir + name, "instance_id,method,evals_per_op,seed,peak,time_s");
    for (size_t j = 0; j < res.size(); ++j)
        csv.row("%s,%s,%lld,%d,%.0f,%.3f", sel[j / size_t(seeds)]->in.id.c_str(), m.name.c_str(), evals_per_op, int(j % size_t(seeds)), res[j][0], res[j][1]);
    return 0;
}

// ---------------------------------------------------------------- self-test
static int cmd_selftest() {
    Rng r(7);
    // 1. the rules OUT and OUT - FREE reproduce greedy_small and greedy_delta exactly, on every family and the toy
    Tree out_rule, delta_rule;
    CHECK(from_prefix("OUT", out_rule) && from_prefix("SUB OUT FREE", delta_rule));
    std::vector<Graph> gs{toy()};
    for (const auto& fam : FAMILIES) for (int n : {24, 50, 100}) for (int d = 0; d < 3; ++d) for (int k = 0; k < 3; ++k) gs.push_back(make_graph(fam, n, SizeDist(d), r));
    for (int k = 0; k < 50; ++k) gs.push_back(random_dag(30, 0.15, r));
    for (const Graph& g : gs) {
        Prep p = prep_graph(g);
        std::vector<int> o;
        CHECK(rule_peak(p, out_rule, &o) == simulate(g, order_greedy(g, false)) && o == order_greedy(g, false));
        CHECK(rule_peak(p, delta_rule, &o) == simulate(g, order_greedy(g, true)) && o == order_greedy(g, true));
    }
    // 2. random rules: legal orders, peak equals the simulator, prefix round trip, depth limit of the operators
    GpParams P;
    Gp gp{r, P};
    std::vector<Tree> pool;
    for (int i = 0; i < 400; ++i) pool.push_back(gp.ramped(i));
    for (int i = 0; i < 2000; ++i) {
        const Tree& a = pool[r.below(400)];
        const Tree& b = pool[r.below(400)];
        Tree c = i % 2 ? gp.crossover(a, b) : gp.mutate(a);
        CHECK(well_formed(c) && depth_of(c) <= std::max(P.max_depth, depth_of(a)));
        Tree back;
        CHECK(from_prefix(to_prefix(c), back) && back.size() == c.size());
        for (size_t k = 0; k < c.size(); ++k) CHECK(back[k].op == c[k].op && back[k].c == c[k].c);
        const Graph& g = gs[r.below(uint32_t(gs.size()))];
        Prep p = prep_graph(g);
        std::vector<int> o;
        int pk = rule_peak(p, c, &o);
        CHECK(is_legal(g, o) && simulate(g, o) == pk && pk >= lower_bound(g));
        if (i < 400) pool[size_t(i)] = c;
    }
    // 3. tree helpers on known trees; protected division
    Tree t;
    CHECK(from_prefix("ADD MUL OUT 2 DIV FREE 0", t) && depth_of(t) == 2 && t.size() == 7 && subtree_end(t, 1) == 4);
    double f[NTERM] = {3, 5};
    CHECK(eval_tree(t, f) == 7.0);  // 3 * 2 + (5 / 0 -> 1)
    CHECK(depth_of(Tree{Node{OP_TERM0, 0}}) == 0 && !from_prefix("ADD OUT", t) && !from_prefix("OUT FREE", t));
    // 4. determinism: the same seed gives the same run
    GSet tiny;
    for (int k = 0; k < 4; ++k) { char tag[8]; std::snprintf(tag, sizeof tag, "u%02d", k % 3); tiny.x.push_back(make_inst(cell_name(FAMILIES[size_t(k + 1)], 24, k % 3), tag, 1, 0)); }
    tiny.finish();
    GpParams Q;
    Q.pop = 30; Q.gens = 5;
    RunOut a = run_gp(tiny, Q, 11), b = run_gp(tiny, Q, 11);
    CHECK(to_prefix(a.best.t) == to_prefix(b.best.t) && a.best.fit == b.best.fit && a.evals == 30 + 4 * 29);
    RunOut c = run_rs(tiny, Q, 11);
    CHECK(c.evals == a.evals && c.best.fit >= 0);
    // 5. parsimony: alpha = 0 is the plain GP; alpha > 0 still deterministic and smaller; simplification is never worse,
    //    never larger, removes redundancy and folds constants; infix brackets a right-hand quotient
    GpParams Z = Q;
    Z.alpha = 0;
    RunOut z = run_gp(tiny, Z, 11);
    CHECK(to_prefix(z.best.t) == to_prefix(a.best.t) && z.best.fit == a.best.fit && z.best.raw == a.best.fit);
    Z.alpha = 0.01;
    RunOut y1 = run_gp(tiny, Z, 11), y2 = run_gp(tiny, Z, 11);
    CHECK(to_prefix(y1.best.t) == to_prefix(y2.best.t) && std::fabs(y1.best.fit - y1.best.raw - 0.01 * double(y1.best.t.size())) < 1e-12);
    for (const char* s : {"MAX OUT OUT", "MIN OUT ADD OUT 5", "ADD OUT MUL 0 SUB 0.5 0.25"}) {
        CHECK(from_prefix(s, t));
        Tree u = simplify(tiny, t);
        CHECK(to_prefix(u) == "OUT" && fitness(tiny, u) <= fitness(tiny, t) + 1e-12);
    }
    CHECK(from_prefix("ADD OUT MUL 2 0.5", t) && to_prefix(simplify(tiny, t)).find("MUL") == std::string::npos);
    for (int i = 0; i < 20; ++i) {
        const Tree& x = pool[size_t(i)];
        Tree u = simplify(tiny, x);
        CHECK(well_formed(u) && u.size() <= x.size() && fitness(tiny, u) <= fitness(tiny, x) + 1e-12);
    }
    CHECK(from_prefix("DIV OUT MUL FREE IN", t) && to_infix(t) == "OUT / (FREE * IN)");
    CHECK(from_prefix("MUL DIV OUT FREE IN", t) && to_infix(t) == "OUT / FREE * IN");
    // 6. the training graphs are the pilot's tuning graphs (hash from results/instances.csv)
    GInst u = make_inst("layered-n50-skewed", "u00", 1, 0);
    std::printf("selftest: layered-n50-skewed-u00 hash %llu (compare results/instances.csv)\n", static_cast<unsigned long long>(u.in.g.hash()));
    std::printf("selftest: ok (%zu graphs)\n", gs.size());
    return 0;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") return cmd_selftest();
    if (cmd == "sets" && argc == 3) return cmd_sets(argv[2]);
    if (cmd == "evolve" && argc == 9 && std::string(argv[2]) == "gpp")
        return cmd_evolve_gpp(std::atoi(argv[3]), std::atoi(argv[4]), argv[5], std::atoi(argv[6]), std::atoi(argv[7]), std::atof(argv[8]));
    if (cmd == "evolve" && argc >= 6)
        return cmd_evolve(argv[2], std::atoi(argv[3]), std::atoi(argv[4]), argv[5], argc > 6 ? std::atoi(argv[6]) : 0, argc > 7 ? std::atoi(argv[7]) : 0);
    if (cmd == "test" && (argc == 4 || argc == 6))
        return cmd_test(argv[2], argv[3], argc == 6 ? std::strtoull(argv[4], nullptr, 10) : TEST_MASTER, argc == 6 ? argv[5][0] : 'g');
    if (cmd == "simplify" && argc == 5) return cmd_simplify(argv[2], argv[3], argv[4]);
    if (cmd == "anchor" && argc == 5) return cmd_anchor(argv[2], std::atoll(argv[3]), std::atoi(argv[4]));
    std::fprintf(stderr, "usage: gp selftest | sets <dir> | evolve <gp|rs> <run0> <count> <dir> [pop] [gens] | evolve gpp <run0> <count> <dir> <pop> <gens> <alpha>\n"
                         "       | simplify <rules.txt> <label> <out.txt> | test <rules.txt> <dir> [master tag] | anchor <dir> <evals_per_op> <seeds>\n");
    return 2;
}
