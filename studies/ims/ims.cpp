// Population sizing for GOMEA and the GA: fixed sizes, restart on stall, interleaved multistart (exploratory).
//   ims selftest
//   ims list
//   ims run <evals_per_op> <seeds> <out.csv>      every config on the six randomly wired graphs of the permutation screen
#include "pop.hpp"

static const uint64_t MASTER = 20261212;  // the screen's graphs, as studies/gomea-budget
static const std::vector<std::string> IDS{"randwire-n100-uniform-p00", "randwire-n100-uniform-p01", "randwire-n100-skewed-p00",
                                          "randwire-n100-skewed-p01",  "randwire-n200-uniform-p00", "randwire-n200-skewed-p00"};

// Engines (all with the sum tie-break): gomU / gomL bare (no window, no seed), gomLc = gomL with random window and
// s6 seed, ga = GA keys bare, gaW = GA keys with window and seed (the screen's winner). GA duplicates charged.
static std::vector<Cfg> configs() {
    std::vector<Cfg> out;
    struct Eng { const char* name; bool gom; Link link; bool ctx; bool sweep; };
    const Eng engines[] = {{"gomU", true, Link::U, false, false}, {"gomL", true, Link::L, false, true}, {"gomLc", true, Link::L, true, false},
                           {"ga", false, Link::U, false, true},   {"gaW", false, Link::U, true, true}};
    std::vector<std::pair<std::string, SchemeCfg>> base{{"f16", fixed(16)},   {"f32", fixed(32)},   {"f64", fixed(64)}, {"f128", fixed(128)},
                                                        {"f256", fixed(256)}, {"f512", fixed(512)}, {"rs32", restart(32, 10)}, {"ims", ims()}};
    // IMS sweep, one factor at a time around p0 = 8, c = 4, stall = 10
    std::vector<std::pair<std::string, SchemeCfg>> sweep{{"ims.c2", ims(8, 2, 10)},  {"ims.c8", ims(8, 8, 10)},  {"ims.p4", ims(4, 4, 10)},
                                                         {"ims.p32", ims(32, 4, 10)}, {"ims.s5", ims(8, 4, 5)}, {"ims.s30", ims(8, 4, 30)},
                                                         {"ims.s0", ims(8, 4, 0)}};
    for (const Eng& E : engines) {
        auto add = [&](const std::pair<std::string, SchemeCfg>& s) {
            std::string name = std::string(E.name) + "." + s.first;
            if (E.gom) { LinkCfg lc; lc.kind = E.link; out.push_back(gom_cfg(name, lc, gom_ctx(E.ctx, E.ctx), s.second)); }
            else out.push_back(ga_cfg(name, ga_keys(E.ctx, E.ctx), s.second));
            out.back().engine = E.name;
            out.back().win = s.first;  // the scheme, for the analysis
        };
        for (const auto& s : base) add(s);
        if (E.sweep) for (const auto& s : sweep) add(s);
    }
    return out;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") {
        for (const char* id : {"randwire-n24-uniform-self", "randwire-n50-skewed-self", "layered-n50-skewed-self"}) {
            GInst G = make_one(id, 99);
            check_reproduces_src(G);
            Rng r(5);
            check_live_at(G.in.g, r);
        }
        GInst G = make_one("randwire-n50-uniform-self", 99);
        std::vector<Cfg> cs = configs();
        for (const auto& c : cs) one_run(c, G, 100, 0, MASTER);  // legality, peak, bound, budget
        // IMS really interleaves: more than one population, and the largest is bigger than the base
        Cfg c = pick(cs, {"gomL.ims"})[0];
        std::string row = one_run(c, G, 300, 0, MASTER);
        auto field = [](const std::string& s, int k) { size_t p = 0; for (int i = 0; i < k; ++i) p = s.find(',', p) + 1; return s.substr(p, s.find(',', p) - p); };
        CHECK(std::stod(field(row, 23)) > 1 && std::stod(field(row, 24)) > 8);
        std::string again = one_run(c, G, 300, 0, MASTER);
        for (int k : {13, 16, 18, 21, 23, 24}) CHECK(field(again, k) == field(row, k));  // deterministic (all but the time)
        std::printf("selftest: ok (single populations reproduce gomea() and ga() on 3 graphs; %zu configs; gomL.ims: %s pops, max %s)\n", cs.size(),
                    field(row, 23).c_str(), field(row, 24).c_str());
        return 0;
    }
    if (cmd == "list") { for (const auto& c : configs()) std::printf("%s\n", c.name.c_str()); return 0; }
    if (cmd == "run" && argc == 5) {
        run_grid(configs(), load_graphs(IDS, MASTER), std::atoll(argv[2]), std::atoi(argv[3]), MASTER, argv[4]);
        return 0;
    }
    std::fprintf(stderr, "usage: ims selftest | list | run <evals_per_op> <seeds> <out.csv>\n");
    return 2;
}
