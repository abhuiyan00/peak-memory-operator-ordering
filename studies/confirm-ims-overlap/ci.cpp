// Pre-registered confirmation of round 2: population sizing and linkage content (see PREREGISTRATION.md).
//   ci selftest                                          every config on a small graph (legality, peak, bound, budget)
//   ci graphs                                            writes res/graphs.csv: the fresh graphs picked by the selection rule
//   ci run <evals_per_op> <out.csv> <config> [config...] seeds 0..9 on every fresh graph
#include "../ims/pop.hpp"

static const uint64_t MASTER = 20261215;  // new: earlier masters are 1, 20261206, 20261208-20261210, 20261212-20261214
static const int PER_CELL = 5, SEEDS = 10;

// The same definitions as studies/ims/ims.cpp and studies/overlap-linkage/ol.cpp (gomLc.ims = gomL.ims.ctx there).
static std::vector<Cfg> configs() {
    LinkCfg L, R, U;
    L.kind = Link::L; R.kind = Link::R; U.kind = Link::U;
    return {ga_cfg("gaW.f32", ga_keys(true, true), fixed(32)),          ga_cfg("gaW.rs32", ga_keys(true, true), restart(32, 10)),
            ga_cfg("gaW.ims.s0", ga_keys(true, true), ims(8, 4, 0)),     gom_cfg("gomL.f32", L, gom_ctx(false, false), fixed(32)),
            gom_cfg("gomL.ims", L, gom_ctx(false, false), ims()),        gom_cfg("gomLc.ims", L, gom_ctx(true, true), ims()),
            gom_cfg("gomRc.ims", R, gom_ctx(true, true), ims()),         gom_cfg("gomUc.ims", U, gom_ctx(true, true), ims())};
}

// Per cell, candidates g00, g01, ... in order; keep the first PER_CELL with headroom against the bound (ref > lb_trap).
static std::vector<GInst> fresh_graphs() {
    std::vector<GInst> out;
    for (int n : {100, 200})
        for (const char* d : {"uniform", "skewed"}) {
            std::string cell = "randwire-n" + std::to_string(n) + "-" + d;
            int kept = 0;
            for (int c = 0; kept < PER_CELL; ++c) {
                CHECK(c < 50);
                char tag[8];
                std::snprintf(tag, sizeof tag, "g%02d", c);
                GInst G = make_one(cell + "-" + tag, MASTER);
                if (G.in.ref > G.in.lb_trap) { out.push_back(std::move(G)); ++kept; }
            }
        }
    return out;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "selftest") {
        GInst G = make_one("randwire-n50-uniform-self", 99);
        std::vector<Cfg> cs = configs();
        for (size_t i = 0; i < cs.size(); ++i)
            for (size_t j = i + 1; j < cs.size(); ++j) CHECK(cs[i].name != cs[j].name);
        for (const auto& c : cs) CHECK(one_run(c, G, 100, 0, MASTER).size() > 0);
        std::printf("selftest: ok (%zu configs)\n", cs.size());
        return 0;
    }
    if (cmd == "graphs") {
        Csv csv("res/graphs.csv", "instance_id,n,gen_seed,graph_hash,ref,gpp,best6,lb_trap");
        for (const GInst& G : fresh_graphs())
            csv.row("%s,%d,%llu,%llu,%d,%d,%d,%d", G.in.id.c_str(), G.in.n, (unsigned long long)G.in.gen_seed, (unsigned long long)G.in.g.hash(), G.in.ref,
                    G.gpp_peak, G.best6_peak, G.in.lb_trap);
        return 0;
    }
    if (cmd == "run" && argc >= 5) {
        std::vector<std::string> names(argv + 4, argv + argc);
        run_grid(pick(configs(), names), fresh_graphs(), std::atoll(argv[2]), SEEDS, MASTER, argv[3]);
        return 0;
    }
    std::fprintf(stderr, "usage: ci selftest | graphs | run <evals_per_op> <out.csv> <config> [config...]\n");
    return 2;
}
