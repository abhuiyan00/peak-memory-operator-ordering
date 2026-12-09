// Linkage from lifetime overlap (design doc section 10, hypothesis 3; exploratory).
//   ol selftest
//   ol mech <out.csv>                         mechanism: rank correlation of every similarity source with measured linkage
//   ol list
//   ol run <evals_per_op> <seeds> <out.csv>   GOMEA with every linkage source on the six randwire graphs of the screen
#include "../ims/pop.hpp"

static const uint64_t MASTER = 20261212;  // the screen's graphs, as studies/gomea-budget and studies/ims
static const std::vector<std::string> IDS{"randwire-n100-uniform-p00", "randwire-n100-uniform-p01", "randwire-n100-skewed-p00",
                                          "randwire-n100-skewed-p01",  "randwire-n200-uniform-p00", "randwire-n200-skewed-p00"};

static std::vector<Cfg> configs() {
    std::vector<Cfg> out;
    const Link all[] = {Link::U,   Link::S,    Link::RS, Link::L,   Link::R,  Link::O,   Link::RO, Link::Op,  Link::ROp,
                        Link::Opu, Link::ROpu, Link::Od, Link::ROd, Link::Su, Link::RSu, Link::Un, Link::RUn};
    auto add = [&](Link k, int max_subset, bool ctx, const SchemeCfg& sc, const std::string& scheme) {
        LinkCfg lc; lc.kind = k; lc.max_subset = max_subset;
        std::string name = std::string("gom") + link_name(k) + (max_subset ? ".t" + std::to_string(max_subset) : "") + "." + scheme + (ctx ? ".ctx" : "");
        out.push_back(gom_cfg(name, lc, gom_ctx(ctx, ctx), sc));
        out.back().win = scheme + (max_subset ? ".t" + std::to_string(max_subset) : "") + (ctx ? ".ctx" : "");  // the variant, for the analysis
    };
    for (Link k : all) { add(k, 0, false, fixed(32), "f32"); add(k, 0, false, ims(), "ims"); }                  // linkage alone
    for (Link k : all) add(k, 0, false, fixed(256), "f256");  // studies/ims at 1000/op: GOMEA's best fixed size is 128-256, not 32
    for (Link k : {Link::L, Link::R, Link::O, Link::RO, Link::Opu, Link::ROpu, Link::Od, Link::ROd, Link::Su, Link::RSu}) add(k, 8, false, ims(), "ims");  // truncated trees
    for (Link k : {Link::U, Link::L, Link::R, Link::O, Link::RO, Link::Opu, Link::ROpu, Link::Od, Link::ROd, Link::Su, Link::RSu}) {  // window + s6 seed
        add(k, 0, true, ims(), "ims");
        add(k, 0, true, fixed(256), "f256");
    }
    out.push_back(ga_cfg("gaW.f32", ga_keys(true, true), fixed(32)));  // the GA winner, as reference
    out.push_back(ga_cfg("gaW.ims", ga_keys(true, true), ims()));
    out[out.size() - 2].win = "f32"; out.back().win = "ims";
    return out;
}

// ---------------------------------------------------------------- mechanism
static std::vector<double> midranks(const std::vector<double>& v) {
    std::vector<size_t> idx(v.size());
    for (size_t i = 0; i < idx.size(); ++i) idx[i] = i;
    std::sort(idx.begin(), idx.end(), [&](size_t a, size_t b) { return v[a] < v[b]; });
    std::vector<double> r(v.size());
    for (size_t i = 0; i < idx.size();) {
        size_t j = i;
        while (j < idx.size() && v[idx[j]] == v[idx[i]]) ++j;
        for (size_t k = i; k < j; ++k) r[idx[k]] = (double(i) + double(j - 1)) / 2.0 + 1.0;
        i = j;
    }
    return r;
}
static double pearson(const std::vector<double>& a, const std::vector<double>& b) {
    double ma = 0, mb = 0;
    for (size_t i = 0; i < a.size(); ++i) { ma += a[i]; mb += b[i]; }
    ma /= double(a.size()); mb /= double(b.size());
    double sab = 0, saa = 0, sbb = 0;
    for (size_t i = 0; i < a.size(); ++i) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) * (a[i] - ma); sbb += (b[i] - mb) * (b[i] - mb); }
    return saa > 0 && sbb > 0 ? sab / std::sqrt(saa * sbb) : 0.0;
}
static double spearman(const std::vector<double>& a, const std::vector<double>& b) { return pearson(midranks(a), midranks(b)); }

static int cmd_mech(const std::string& out) {
    std::vector<std::string> ids;
    for (const char* cell : {"randwire-n24-uniform", "randwire-n50-uniform", "randwire-n50-skewed", "layered-n50-skewed", "pumpkin-n24-skewed", "cells3-n50-uniform"})
        for (int t = 0; t < 3; ++t) ids.push_back(std::string(cell) + "-m0" + std::to_string(t));
    struct Row { std::string id, source; double all, unordered; int pairs, pairs_unordered; };
    std::vector<std::vector<Row>> rows(ids.size());
#pragma omp parallel for schedule(dynamic)
    for (int gi = 0; gi < int(ids.size()); ++gi) {
        GInst G = make_one(ids[size_t(gi)], MASTER);
        const Graph& g = G.in.g;
        size_t n = size_t(g.n);
        Rng rng(hash_mix(MASTER, hash_str(ids[size_t(gi)])));
        Matrix emp = linkage_empirical(g, 40, rng);  // direction-flip test, half random and half improved backgrounds
        // 32 good orders: restarted local search (insertion, accept equal, sum tie-break), 200 evals/op each
        std::vector<std::vector<int>> good;
        for (int r = 0; r < 32; ++r) {
            Eval e(g, FitMode::PeakSum, i64(200) * g.n * g.n);
            ls_x(e, rng, G.in, false, true);
            good.push_back(e.best_order);
        }
        std::vector<std::vector<int>> rnd;
        for (int r = 0; r < 64; ++r) rnd.push_back(random_order(g, rng));
        auto ptrs = [](const std::vector<std::vector<int>>& v) { std::vector<const std::vector<int>*> p; for (const auto& o : v) p.push_back(&o); return p; };
        CharMat cmp = comparable_pairs(g);
        Matrix edge(n, std::vector<double>(n, 0.0)), comp(n, std::vector<double>(n, 0.0));
        for (size_t v = 0; v < n; ++v) for (int w : g.succ[v]) edge[v][size_t(w)] = edge[size_t(w)][v] = 1;
        for (size_t i = 0; i < n; ++i) for (size_t j = 0; j < n; ++j) comp[i][j] = cmp[i][j];
        std::vector<std::pair<std::string, Matrix>> src{
            {"edge", edge}, {"comparable", comp}, {"S", dependency_structural(g)}, {"L", dependency_learned(g, ptrs(good))},
            {"O", sim_overlap_static(g, cmp)}, {"Op", sim_peak_corres(g, ptrs(rnd), nullptr)}, {"Opu", sim_peak_corres(g, ptrs(rnd), &cmp)},
            {"Od", sim_peak_corres(g, ptrs(good), &cmp)}, {"Od_all", sim_peak_corres(g, ptrs(good), nullptr)},
            {"Su", sim_unordered(g, cmp, true)}, {"Un", sim_unordered(g, cmp, false)}};
        for (const auto& [name, m] : src) {
            std::vector<double> a, b, au, bu;
            for (size_t i = 0; i < n; ++i)
                for (size_t j = i + 1; j < n; ++j) {
                    a.push_back(m[i][j]); b.push_back(emp[i][j]);
                    if (!cmp[i][j]) { au.push_back(m[i][j]); bu.push_back(emp[i][j]); }
                }
            rows[size_t(gi)].push_back({ids[size_t(gi)], name, spearman(a, b), au.size() > 2 ? spearman(au, bu) : 0.0, int(a.size()), int(au.size())});
        }
    }
    Csv csv(out, "instance_id,source,spearman_all_pairs,spearman_unordered_pairs,pairs,unordered_pairs");
    for (const auto& rs : rows)
        for (const Row& r : rs) csv.row("%s,%s,%.4f,%.4f,%d,%d", r.id.c_str(), r.source.c_str(), r.all, r.unordered, r.pairs, r.pairs_unordered);
    return 0;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") {
        GInst G = make_one("randwire-n50-uniform-self", 99);
        const Graph& g = G.in.g;
        Rng rng(3);
        CharMat cmp = comparable_pairs(g);
        // comparable is symmetric and agrees with a direct reachability search
        for (int i = 0; i < g.n; ++i) {
            std::vector<char> seen(size_t(g.n), 0);
            std::vector<int> st{i};
            while (!st.empty()) { int v = st.back(); st.pop_back(); for (int w : g.succ[size_t(v)]) if (!seen[size_t(w)]) { seen[size_t(w)] = 1; st.push_back(w); } }
            for (int j = 0; j < g.n; ++j) { CHECK(cmp[size_t(i)][size_t(j)] == cmp[size_t(j)][size_t(i)]); if (seen[size_t(j)]) CHECK(cmp[size_t(i)][size_t(j)]); }
        }
        std::vector<std::vector<int>> rnd;
        for (int r = 0; r < 16; ++r) rnd.push_back(random_order(g, rng));
        std::vector<const std::vector<int>*> p;
        for (const auto& o : rnd) p.push_back(&o);
        Matrix op = sim_peak_corres(g, p, nullptr), opu = sim_peak_corres(g, p, &cmp), o = sim_overlap_static(g, cmp);
        for (int i = 0; i < g.n; ++i)
            for (int j = 0; j < g.n; ++j) {
                CHECK(op[size_t(i)][size_t(j)] == op[size_t(j)][size_t(i)] && op[size_t(i)][size_t(j)] >= opu[size_t(i)][size_t(j)]);
                if (cmp[size_t(i)][size_t(j)]) CHECK(opu[size_t(i)][size_t(j)] == 0 && o[size_t(i)][size_t(j)] == 0);
                CHECK(op[size_t(i)][size_t(j)] <= 1.0 + 1e-9);
            }
        check_live_at(g, rng);
        for (const auto& c : configs()) one_run(c, G, 100, 0, MASTER);
        std::printf("selftest: ok (%zu configs)\n", configs().size());
        return 0;
    }
    if (cmd == "mech" && argc == 3) return cmd_mech(argv[2]);
    if (cmd == "list") { for (const auto& c : configs()) std::printf("%s\n", c.name.c_str()); return 0; }
    if (cmd == "run" && argc == 5) {
        run_grid(configs(), load_graphs(IDS, MASTER), std::atoll(argv[2]), std::atoi(argv[3]), MASTER, argv[4]);
        return 0;
    }
    std::fprintf(stderr, "usage: ol selftest | mech <out.csv> | list | run <evals_per_op> <seeds> <out.csv>\n");
    return 2;
}
