# Progress: branch `followup-studies`

Follow-ups to the permutation screen (`studies/permutations/`). Each step is committed and pushed when it is done; this file is updated with it.

| Step | What | Status | Where |
|---|---|---|---|
| D | Merge `gp-rules` and `permutations` into this branch (not into `main`) | done 2026-12-09 | merge commits `9522520`, `e064b8b` |
| A | Pre-registered confirmation on fresh graphs: winner `gakeys.sum.wr.s6` against the E8 winner `gakeys.peak.wr.s0`, duplicate children charged | to do | `studies/confirm-winner/` |
| B | GOMEA at budgets that give it enough generations: is linkage worth it? | to do | `studies/gomea-budget/` |
| C | GP rule and beam search combined on 200-op graphs | to do | `studies/gp-beam/` |
| — | Root README for this branch, `docs/experiment-design.md` section 11 | to do | |

## Log

- 2026-12-09 — D: branch created from `main` (0add7b3). `gp-rules` (8e683d2) and `permutations` (d4e513d) merged with `--no-ff`. Both merges conflicted only on the root `README.md`; `main`'s version was kept, and a branch README follows at the end. After the merge, `peakmem selftest`, `gp selftest` and `perm selftest` all pass.
