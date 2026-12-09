# Pre-registration: the permutation-screen winner against the E8 winner, duplicates charged (2026-12-09)

Written and committed before any fresh graph exists and before any confirmatory run. Context: the permutation screen (`studies/permutations/`, exploratory) ranked 303 combinations on 8 graphs. Its winner `gakeys.sum.wr.s6` beat the E8 winner `gakeys.peak.wr.s0` at 100 evaluations per op (+0.076 H, 6/2/0) and at 1000 per op (+0.058 H [+0.008, +0.127], 4/2/2). The winner was chosen on those graphs, and the GA's duplicate children were free, which favoured the winner (6,772 against 4,521 generations). This study tests the claim once on fresh graphs, with duplicates charged.

## Hypothesis (single confirmatory contrast)

At 1000 full evaluations per operation, with duplicate children charged, `gakeys.sum.wr.s6` (A, candidate) closes more headroom against the certified lower bound than `gakeys.peak.wr.s0` (B, control).

- H0: the per-graph paired differences d = H(A) − H(B) are symmetric about 0.
- H1 (one-sided): they are shifted above 0.

## Methods

Both from `all_configs(true)` in `studies/permutations/perm.hpp`, run on the project code in `src/`.
- B: GA skeleton (`ga()` in `src/ea.hpp`), random keys + uniform crossover, population 32, mutation probability 0.5, one exact 10-step window at a random place on the best individual per generation, peak-only fitness (`FitMode::Peak`), random initial population.
- A: the same skeleton and parameters, with two changes:
  - Fitness `FitMode::PeakSum`: equal peaks are ordered by the sum of the memory profile.
  - Seed: the first individual of the initial population is the better of the best-of-five order and the order of the GP rule `GPP` (`(OUT − FREE) / BLEVEL / max(BLEVEL, OUT)`, frozen in `studies/gp-rules/res/parsimony/rules.txt`; ties keep the best-of-five order). The seed is scored through `Eval` like every other individual. Computing the five heuristics and the rule is not charged, the same as for the reference `ref`.
- Accounting (both): `GaConfig.charge_dups = true`. A child equal to an order already in the population or among the children costs n step evaluations, as a GOMEA no-op does (design doc section 6). Everything else is charged as in the pilot, window DP transitions included.
- Budget: `evals_per_op × n × n` step evaluations.
- Run RNG seed: `hash_mix(hash_mix(hash_mix(20261213, hash_str(instance_id)), hash_str(config)), seed)`, seeds 0..9 per config and graph. Runs are deterministic.

## Fresh graphs

- Family randwire (Watts–Strogatz ring k = 4, p = 0.75), n = 100 and 200, tensor sizes uniform (1–9) and skewed (powers of two 1–64): 4 cells. Pumpkins are left out: in the screen every strong method saturated there (as in leximax-confirm).
- Generation: `gen_seed = hash_mix(20261213, hash_str(id))`, ids `randwire-n{100,200}-{uniform,skewed}-fNN`, generator `make_graph` in `src/`.
- Why fresh: earlier masters are 1 (pilot, E8, exploration), 20261206 (leximax-confirm), 20261208–20261210 (gp-rules) and 20261212 (permutation screen). Master 20261213 and tag `fNN` are new. Check, reported in the results: no fresh graph's `graph_hash` occurs in `results/instances.csv`.
- Selection rule (`fresh_graphs()` in `cw.cpp`): per cell, candidates f00, f01, ... in order. Keep the first 5 with headroom against the bound (`ref > lb_trap`). This gives 20 graphs (10 at n = 100, 10 at n = 200).
- The manifest (`res/graphs.csv`) is written after this commit. It runs no search method.

## Design and compute

- Primary: 20 graphs × 10 seeds × 2 configs at 1000 evals/op = 400 runs.
- Estimate from the screen's stage 2 (`gakeys` at 1000 per op: 3.8 s per run at n = 100, 10.9 s at n = 200): about 50 CPU-minutes, about 7 minutes on 8 threads. All secondaries together add about 25 minutes.

## Analysis (unit = graph)

Unchanged from `studies/leximax-confirm/PREREGISTRATION.md`; `analyse.py` imports that study's helpers without changes.
- Per run: `H_lb = (ref − best_peak) / (ref − lb_trap)`, a lower bound on the headroom closed. Per graph and config: mean over the 10 seeds. Per graph: `d = mean H(A) − mean H(B)`, rounded to 1e-9.
- **Primary test.** Exact one-sided Wilcoxon signed-rank on the 20 values d (H1: d > 0), Pratt zero handling, midranks for ties, α = 0.05.
- **Interval.** 95 % two-level percentile bootstrap of the mean of d: 10,000 replicates, `random.Random(20261206)`; graphs with replacement, then seeds with replacement per config.
- **Decision rule** (design doc section 3, minimum effect of interest 0.05):
  - **keep**: interval above 0 and Wilcoxon p < 0.05. If the whole interval lies inside (0, 0.05), the result says that the effect is below the minimum effect of interest.
  - **inconclusive**: interval above 0 but p ≥ 0.05; or any other case not covered here.
  - **drop**: interval below 0.05 and not above 0.
  - **not scored**: a config completes fewer than 10 generations in any run (the screen shows thousands at 1000 per op).
- Also reported: Hodges–Lehmann, win/tie/loss, median A12, mean H per config, per-size medians of H and of the gap to the bound, seconds and generations per run.
- Validity: the harness aborts unless every final order is legal, re-simulates to its peak, is ≥ `lb_trap` and used ≤ its budget. No graph or run is excluded after selection.

## Secondary (exploratory: effect, interval, W/T/L, Hodges–Lehmann; no p-value, no verdict)

- **S1**: the same contrast at 100 evals/op, duplicates charged.
- **S2**: the same contrast at 1000 evals/op with duplicates free (the pilot's accounting). Also each config free against charged. This measures how much the free duplicates mattered.
- **S3 ablation**: at 1000 evals/op with duplicates charged, A against A minus one component. Candidates for removal: the GP rule in the seed (`gakeys.sum.wr.s5`), the whole seed (`gakeys.sum.wr.s0`), the sum tie-break (`gakeys.peak.wr.s6`), the window (`gakeys.sum.w0.s6`).

## Exact commands (Git Bash)

```
sh studies/confirm-winner/run.sh build
sh studies/confirm-winner/run.sh graphs     # res/graphs.csv
sh studies/confirm-winner/run.sh primary    # res/primary_1000.csv (confirmatory)
sh studies/confirm-winner/run.sh s1         # res/s1_100.csv
sh studies/confirm-winner/run.sh s2         # res/s2_free_1000.csv
sh studies/confirm-winner/run.sh s3         # res/s3_ablation_1000.csv
sh studies/confirm-winner/run.sh analyse    # res/summary.txt
```

Any deviation from this document is stated in the results.
