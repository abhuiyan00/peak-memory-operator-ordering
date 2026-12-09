# Progress: branch `followup-studies`

Follow-ups to the permutation screen (`studies/permutations/`). Each step is committed and pushed when it is done; this file is updated with it.

| Step | What | Status | Where |
|---|---|---|---|
| D | Merge `gp-rules` and `permutations` into this branch (not into `main`) | done 2026-12-09 | merge commits `9522520`, `e064b8b` |
| A | Pre-registered confirmation on fresh graphs: winner `gakeys.sum.wr.s6` against the E8 winner `gakeys.peak.wr.s0`, duplicate children charged | done: **drop** (d +0.021 [−0.005, +0.046], p 0.040) | `studies/confirm-winner/RESULTS.md` |
| B | GOMEA at budgets that give it enough generations: is linkage worth it? | harness ready, queued after A | `studies/gomea-budget/` |
| C | GP rule and beam search combined on 200-op graphs | harness ready, queued after B | `studies/gp-beam/` |
| — | Root README for this branch, `docs/experiment-design.md` section 11 | to do | |

## Log

- 2026-12-09 — D: branch created from `main` (0add7b3). `gp-rules` (8e683d2) and `permutations` (d4e513d) merged with `--no-ff`. Both merges conflicted only on the root `README.md`; `main`'s version was kept, and a branch README follows at the end. After the merge, `peakmem selftest`, `gp selftest` and `perm selftest` all pass.
- 2026-12-09 — Shared code: `studies/permutations/perm.hpp` (the screen's rule port, graphs, engines, configs, run grid); `GaConfig.charge_dups` in `src/ea.hpp`, off by default. `peakmem selftest` passes; 96 rerun rows match the screen exactly.
- 2026-12-09 — A: pre-registration, harness and analysis committed before the fresh graphs exist (`studies/confirm-winner/PREREGISTRATION.md`).
- 2026-12-09 — A: 20 fresh graphs written (`res/graphs.csv`, 5 per cell, kept in order f00–f04 in every cell); runs started.
- 2026-12-09 — B and C: harnesses `gb.cpp`, `gpb.cpp` and `studies/permutations/compare.py` written and self-tested before their runs. C's new idea: beam search pruned by the GP-seed incumbent (each pass keeps only steps below the best peak so far; a pass that cuts nothing proves optimality); on 3 small graphs it proves the exact optimum. The shared output gained a trailing `proved_opt` column (A's binary was built before this change; no method changed).
- 2026-12-09 — A done. Pre-registered verdict **drop**: d = +0.021 [−0.005, +0.046], Wilcoxon p = 0.040, 11/1/8 on 20 fresh graphs at 1000/op. The interval is below the 0.05 minimum effect. Exploratory: at 100/op +0.047 [+0.022, +0.072], 16/0/4; charging duplicates changes almost nothing (+0.002); each ingredient adds 0.004–0.019 alone.
