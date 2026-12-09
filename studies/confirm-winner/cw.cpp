// Pre-registered confirmation of the permutation-screen winner (see PREREGISTRATION.md). Single translation unit over
// src/ and studies/permutations/perm.hpp.
//   cw graphs                                        writes res/graphs.csv: the fresh graphs picked by the selection rule
//   cw run <evals_per_op> <paid|free> <out.csv> <config> [config...]   seeds 0..9 on every fresh graph
//        paid = duplicate GA children cost n (primary accounting); free = the pilot's accounting (S2)
#include "../permutations/perm.hpp"

static const uint64_t MASTER = 20261213;  // new: earlier masters are 1, 20261206, 20261208-20261210, 20261212
static const int PER_CELL = 5, SEEDS = 10;

// Per cell, candidates f00, f01, ... in order; keep the first PER_CELL with headroom against the bound (ref > lb_trap).
static std::vector<GInst> fresh_graphs() {
    std::vector<std::string> cells;
    for (int n : {100, 200})
        for (const char* d : {"uniform", "skewed"}) cells.push_back("randwire-n" + std::to_string(n) + "-" + d);
    std::vector<GInst> out;
    for (const auto& cell : cells) {
        int kept = 0;
        for (int c = 0; kept < PER_CELL; ++c) {
            CHECK(c < 50);
            char tag[8];
            std::snprintf(tag, sizeof tag, "f%02d", c);
            GInst G = make_one(cell + "-" + tag, MASTER);
            if (G.in.ref > G.in.lb_trap) { out.push_back(std::move(G)); ++kept; }
        }
    }
    return out;
}

int main(int argc, char** argv) {
    std::string cmd = argc >= 2 ? argv[1] : "";
    if (cmd == "graphs") {
        Csv csv("res/graphs.csv", "instance_id,n,gen_seed,graph_hash,ref,gpp,best6,lb_trap");
        for (const GInst& G : fresh_graphs())
            csv.row("%s,%d,%llu,%llu,%d,%d,%d,%d", G.in.id.c_str(), G.in.n, (unsigned long long)G.in.gen_seed, (unsigned long long)G.in.g.hash(), G.in.ref,
                    G.gpp_peak, G.best6_peak, G.in.lb_trap);
        return 0;
    }
    if (cmd == "run" && argc >= 6) {
        std::string acct = argv[3];
        CHECK(acct == "paid" || acct == "free");
        std::vector<std::string> names(argv + 5, argv + argc);
        run_grid(pick(all_configs(acct == "paid"), names), fresh_graphs(), std::atoll(argv[2]), SEEDS, MASTER, argv[4]);
        return 0;
    }
    std::fprintf(stderr, "usage: cw graphs | run <evals_per_op> <paid|free> <out.csv> <config> [config...]\n");
    return 2;
}
