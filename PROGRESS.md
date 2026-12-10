# Progress: branch `followup-studies`

Follow-ups to the permutation screen (`studies/permutations/`). Each step is committed and pushed when it is done; this file is updated with it.

| Step | What | Status | Where |
|---|---|---|---|
| D | Merge `gp-rules` and `permutations` into this branch (not into `main`) | done 2026-12-09 | merge commits `9522520`, `e064b8b` |
| A | Pre-registered confirmation on fresh graphs: winner `gakeys.sum.wr.s6` against the E8 winner `gakeys.peak.wr.s0`, duplicate children charged | done: **drop** (d +0.021 [−0.005, +0.046], p 0.040) | `studies/confirm-winner/RESULTS.md` |
| B | GOMEA at budgets that give it enough generations: is linkage worth it? | done: linkage content does not matter; trees converge early; GA wins at every budget | `studies/gomea-budget/README.md` |
| C | GP rule and beam search combined on 200-op graphs | done: no GP + beam combination beats the GA winner; drop | `studies/gp-beam/README.md` |
| — | Root README for this branch, `docs/experiment-design.md` section 11 | done 2026-12-09 | `README.md`, `docs/experiment-design.md` |

## Round 2: the two open directions (started 2026-12-10)

| Step | What | Status | Where |
|---|---|---|---|
| E | Population sizing: GOMEA and GA at fixed sizes 16–512, restart on stall, interleaved multistart (IMS) and an IMS parameter sweep | done: GOMEA needs 128–512 (IMS finds it at 10000/op); GA best with restarts; GA still ahead | `studies/ims/README.md` |
| F1 | Lifetime-overlap linkage, mechanism: do the new similarity sources agree with measured (direction-flip) linkage? | done: measured linkage lives on unordered pairs; overlap adds little beyond "unordered" | `studies/overlap-linkage/res/mech.csv` | `studies/overlap-linkage/` |
| F2 | Lifetime-overlap linkage in GOMEA: eight sources against size-matched random controls, fixed and IMS populations, truncated trees, with and without window and seed | running (started 2026-12-10 04:43) | `studies/overlap-linkage/` |
| G | Pre-registered confirmation on fresh graphs of whatever E and F point to | to do | `studies/confirm-ims-overlap/` |
| V | Figures in every README (static SVG, light and dark, values on every mark) | round 1 done; round 2 with its results | `studies/svgfig.py`, `studies/*/fig/` |
| — | READMEs, design doc section 11, root README | to do | |

## Log

- 2026-12-09 — D: branch created from `main` (0add7b3). `gp-rules` (8e683d2) and `permutations` (d4e513d) merged with `--no-ff`. Both merges conflicted only on the root `README.md`; `main`'s version was kept, and a branch README follows at the end. After the merge, `peakmem selftest`, `gp selftest` and `perm selftest` all pass.
- 2026-12-09 — Shared code: `studies/permutations/perm.hpp` (the screen's rule port, graphs, engines, configs, run grid); `GaConfig.charge_dups` in `src/ea.hpp`, off by default. `peakmem selftest` passes; 96 rerun rows match the screen exactly.
- 2026-12-09 — A: pre-registration, harness and analysis committed before the fresh graphs exist (`studies/confirm-winner/PREREGISTRATION.md`).
- 2026-12-09 — A: 20 fresh graphs written (`res/graphs.csv`, 5 per cell, kept in order f00–f04 in every cell); runs started.
- 2026-12-09 — B and C: harnesses `gb.cpp`, `gpb.cpp` and `studies/permutations/compare.py` written and self-tested before their runs. C's new idea: beam search pruned by the GP-seed incumbent (each pass keeps only steps below the best peak so far; a pass that cuts nothing proves optimality); on 3 small graphs it proves the exact optimum. The shared output gained a trailing `proved_opt` column (A's binary was built before this change; no method changed).
- 2026-12-09 — A done. Pre-registered verdict **drop**: d = +0.021 [−0.005, +0.046], Wilcoxon p = 0.040, 11/1/8 on 20 fresh graphs at 1000/op. The interval is below the 0.05 minimum effect. Exploratory: at 100/op +0.047 [+0.022, +0.072], 16/0/4; charging duplicates changes almost nothing (+0.002); each ingredient adds 0.004–0.019 alone.
- 2026-12-09 — B done (486 runs). With 85+ generations, learned and graph-distance groups still do not separate from size-matched random groups (intervals contain 0). Linkage trees converge early (identical peaks at 1000, 3000 and 10000/op); single-op groups beat every tree; the GA beats GOMEA at every budget (−0.069 at 10000/op with window and seed). Next fix for GOMEA: population sizing (interleaved multistart).
- 2026-12-09 — C done (432 runs, 8 fresh 200-op graphs). The incumbent bound and the GP op order leave the beam unchanged; beam is weak (H 0.696 vs 0.836); beam → GA ties the GA winner at 1000/op (+0.003 [−0.025, +0.036]) and loses at 100/op; the three-way portfolio loses. Drop.
- 2026-12-09 — Root README written for this branch (branch-specific, as on the other branches); the four new studies added to `docs/experiment-design.md` section 11. All steps done.
- 2026-12-10 — Round 2 started. `studies/ims/pop.hpp`: GOMEA and GA populations that run one generation at a time (rewritten from `gomea()` and `ga()`; the self-test checks that a single population of 32 gives the same best order, peak and step count as the originals, on 3 graphs, every linkage source, with and without window and seed, duplicates charged or free), the population schemes (fixed, restart on stall, IMS) and the new linkage sources. The shared output gained trailing `pops` and `max_pop` columns.
- 2026-12-10 — E started: 61 configs (5 engines × 8 schemes, plus a 7-variant IMS sweep for 3 engines) × 6 graphs × 3 seeds at 1000 and 10000 evals/op.
- 2026-12-10 — F1 done (18 small graphs, 6 families; measured linkage from 40 direction-flip backgrounds; 32 good orders per graph). Mean Spearman correlation with measured linkage, all pairs / unordered pairs only: graph distance among unordered pairs (Su) 0.486 / 0.204, unordered mask (Un) 0.463 / 0, static overlap (O) 0.435 / 0.016, overlap at peak in random orders (Opu) 0.391 / 0.057, overlap at peak in the population (Od) 0.289 / 0.080, graph distance (S) −0.002 / 0.204, learned (L) −0.184 / −0.079. Ordered (comparable) pairs carry almost no measured linkage (−0.463), which is why plain S scores near 0. The overlap sources mostly encode "these two ops are unordered"; Su and Un and their random controls were added to F2 so that this can be tested in GOMEA.
- 2026-12-10 — F2 harness `studies/overlap-linkage/ol.cpp` (57 configs) and analysis scripts for E and F committed; `studies/permutations/compare.py` refactored into a reusable `Data` class (output unchanged).
- 2026-12-10 — E, 1000/op stage done (1098 runs, 822 s). GOMEA's population of 32 was far too small: gomL mean H 0.646 at 32, 0.814 at 256; gomLc (window + seed) 0.872 at 128. IMS (start 8, c = 4) only grows GOMEA to about 62 within the budget and loses to the best fixed size (gomL −0.139 [−0.201, −0.082]); c = 2 helps (+0.076). For the GA, restart and IMS help: gaW.ims − gaW.f32 = +0.047 [+0.007, +0.103], 6/0/0; best overall gaW.ims.s30 0.927. GA still ahead of the best GOMEA (gomLc.ims − gaW.ims = −0.095). gomL at 256 (0.814) beats gomU at every size (best 0.781): linkage may matter once the population is large.
- 2026-12-10 — F2 extended before it started: every linkage source also at a fixed population of 256 (17 configs) and, with window and seed, 11 more; 85 configs.
- 2026-12-10 — V: figures for round 1. Shared drawing code `studies/svgfig.py` (forest plot, bars, small multiples; stdlib, self-test); `figures.py` + `fig/*.svg` in permutations (ranking, main effects), confirm-winner, gomea-budget and gp-beam, embedded in their READMEs. Checked by rendering each SVG in light and dark mode.
- 2026-12-10 — E done (10000/op: 1098 runs, 4.5 h). At 10000/op IMS ties GOMEA's best fixed size (gomL +0.003 [−0.021, +0.036] vs 512; gomLc +0.001 vs 128) and beats 32 by +0.210 (gomL). GA: restart on stall beats fixed 32 at both budgets (gaW +0.054 / +0.045, intervals above 0) and beats IMS at 10000/op (−0.015 [−0.031, −0.001]); best gaW.ims.s0 0.937, gaW.rs32 0.933. Best GOMEA (gomLc.ims 0.890) still trails gaW.rs32 (−0.044 [−0.082, −0.011]). Learned vs single-op under IMS: +0.016 [−0.019, +0.052]. Check: gaW.f32 run under round 1's name reproduces round 1's peaks exactly (12/12), so its 0.867 vs 0.896 is seed noise (RNG seed hashed from the config name). README and figures written.
