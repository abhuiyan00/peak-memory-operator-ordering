# Pre-registration: population sizing and linkage content, round 2 (2026-12-10)

Written and committed before any fresh graph exists and before any confirmatory run.

Context: two exploratory studies on the six graphs of the permutation screen (master 20261212; 3 seeds; no p-values).
- `studies/ims` (population sizing).
- `studies/overlap-linkage` (linkage from lifetime overlap).

Four of their claims are tested here once, on fresh graphs. Every candidate, control and budget below was chosen after seeing those studies' data. This is why they need a confirmation.

| | Exploratory evidence (6 graphs × 3 seeds) |
|---|---|
| H1 | `gaW.rs32 − gaW.f32` at 1000/op: +0.054 [+0.009, +0.115], 6/0/0 (`studies/ims`) |
| H2 | `gomL.ims − gomL.f32` at 10000/op: +0.210 [+0.135, +0.294], 6/0/0 (`studies/ims`) |
| H3 | `gaW.rs32 − gomLc.ims` at 10000/op: +0.044 [+0.011, +0.082], 5/1/0 (`studies/ims`) |
| H4 | `gomL.ims.ctx − gomR.ims.ctx` at 10000/op: +0.016 [+0.001, +0.036], 5/1/0. This was the only one of 39 source-vs-control contrasts at 10000/op whose interval excluded 0 (`studies/overlap-linkage`). |

## Hypotheses (four confirmatory contrasts, one family)

Each is a one-sided test that the per-graph paired differences d = H(candidate) − H(control) are shifted above 0. H0 for each: the d are symmetric about 0.

- **H1 — restarts help the GA.** At 1000 evaluations per op, the GA winner restarted on stall (`gaW.rs32`, candidate) closes more headroom than the same GA with one fixed population of 32 (`gaW.f32`, control). `gaW.f32` is round 1's winner `gakeys.sum.wr.s6`.
- **H2 — population sizing rescues GOMEA.** At 10000 evaluations per op, GOMEA with a learned linkage tree and interleaved multistart (`gomL.ims`, candidate) closes more headroom than with a fixed population of 32 (`gomL.f32`, control).
- **H3 — the GA beats GOMEA even after sizing.** At 10000 evaluations per op, `gaW.rs32` (candidate) closes more headroom than the best GOMEA of round 2 (`gomLc.ims`, control): learned tree, IMS, exact window and s6 seed.
- **H4 — linkage content matters once the population is right.** At 10000 evaluations per op, `gomLc.ims` (candidate) closes more headroom than `gomRc.ims` (control). `gomRc.ims` is the same configuration whose learned tree has its op labels permuted each time it is built, so group sizes match exactly.

Prediction, stated now and not part of the decision rule: H1, H2 and H3 keep; H4 drop.

## Methods

All configs are defined in `ci.cpp` from `studies/ims/pop.hpp`. These are the same definitions as in `studies/ims/ims.cpp` and `studies/overlap-linkage/ol.cpp`, where `gomLc.ims`, `gomRc.ims` and `gomUc.ims` are named `gomL.ims.ctx`, `gomR.ims.ctx` and `gomU.ims.ctx`.

- **Check, done before this commit.** A scratch program ran every config of `ci.cpp` under its old name, on the screen's four n = 100 graphs, at 1000/op, seed 0, master 20261212. All 32 runs give exactly the best peak in `studies/ims/res/ims_1000.csv` or `studies/overlap-linkage/res/ol_1000.csv`.

The configs:

- **`gaW.*`:** GA with random keys and uniform crossover (`ga()` in `src/ea.hpp`).
  - Mutation probability 0.5.
  - Sum tie-break fitness (`FitMode::PeakSum`).
  - One exact 10-step window at a random place on the best individual per generation.
  - s6 seed: the better of the best-of-five order and the GP rule `GPP`.
  - Duplicate children charged n step evaluations.
  - Population schemes:
    - `f32`: one population of 32.
    - `rs32`: a population of 32, restarted from scratch (seed included) when its best has not improved for 10 generations or all its orders are identical.
    - `ims.s0`: IMS without a stall limit.
- **`gom*`:** GOMEA (`gomea()` in `src/gomea.hpp`, rewritten one generation at a time in `pop.hpp`). Sum tie-break.
  - `L`: learned linkage tree (pGOMEA).
  - `R`: the same tree with op labels permuted.
  - `U`: single-op groups.
  - `c` adds the exact window and the s6 seed as above. Without `c`: no window, random initial population.
- **IMS** (`ims`, Harik & Lobo 1999):
  - Populations of 8, 16, 32, ...; population i + 1 runs one generation per 4 generations of population i.
  - A population dies when a larger one has a better mean peak, when its best has not improved for 10 generations, or when all its orders are identical.
- **Budget:** `evals_per_op × n × n` step evaluations.
- **Run RNG seed:** `hash_mix(hash_mix(hash_mix(20261215, hash_str(instance_id)), hash_str(config)), seed)`, seeds 0..9 per config and graph. Runs are deterministic.
- **Validity:** the harness aborts unless every final order is legal, re-simulates to its peak, is ≥ `lb_trap` and used ≤ its budget.

## Fresh graphs

- **Family:** randwire (Watts–Strogatz ring k = 4, p = 0.75), n = 100 and 200, tensor sizes uniform (1–9) and skewed (powers of two 1–64). That gives 4 cells, as in `studies/confirm-winner`.
- **Generation:** `gen_seed = hash_mix(20261215, hash_str(id))`, ids `randwire-n{100,200}-{uniform,skewed}-gNN`, generator `make_graph` in `src/`.
- **Why fresh:** earlier masters are 1, 20261206, 20261208–20261210 and 20261212–20261214. Master 20261215 and tag `gNN` are new.
- **Freshness check, reported in the results:** no fresh graph's `graph_hash` occurs in `results/instances.csv`, `studies/confirm-winner/res/graphs.csv` or `studies/gp-beam/res/graphs.csv`.
- **Selection rule** (`fresh_graphs()` in `ci.cpp`):
  - Per cell, take candidates g00, g01, ... in order.
  - Keep the first 5 with headroom against the bound (`ref > lb_trap`).
  - This gives 20 graphs, 10 at n = 100 and 10 at n = 200.
- **Manifest:** `res/graphs.csv`, written after this commit. Writing it runs no search method.

## Design and compute

Primary:

| Run | Configs | Runs |
|---|---|---|
| 1000/op (H1) | `gaW.f32`, `gaW.rs32` | 400 |
| 10000/op (H2–H4) | `gomL.f32`, `gomL.ims`, `gomLc.ims`, `gomRc.ims`, `gaW.rs32` | 1000 |

Each run covers 20 graphs × 10 seeds.

Estimate from `studies/ims` and `studies/overlap-linkage` (8 threads):
- At 10000/op one run takes about 10 s at n = 100 and 70–95 s at n = 200.
- Primary: about 6 minutes at 1000/op and 1.6 h at 10000/op.
- Secondary: about 1.1 h.

## Analysis (unit = graph)

Unchanged from `studies/confirm-winner` and `studies/leximax-confirm`, except for the Holm adjustment over the family H1–H4. `analyse.py` imports the leximax-confirm helpers without changes.

- **Score:**
  - Per run: `H_lb = (ref − best_peak) / (ref − lb_trap)`.
  - Per graph and config: mean over the 10 seeds.
  - Per graph: `d = mean H(candidate) − mean H(control)`, rounded to 1e-9.
- **Tests:**
  - Exact one-sided Wilcoxon signed-rank on the 20 values d (H1: d > 0), Pratt zero handling, midranks for ties.
  - The four p-values are Holm-adjusted (step-down), for a familywise α = 0.05.
- **Interval:** 95 % two-level percentile bootstrap of the mean of d. 10,000 replicates with `random.Random(20261206)`: graphs with replacement, then seeds with replacement per config.
- **Decision rule** (design doc section 3; minimum effect of interest 0.05):
  - **keep**: interval above 0 and Holm-adjusted p < 0.05. If the whole interval lies inside (0, 0.05), the result says that the effect is below the minimum effect of interest.
  - **inconclusive**: interval above 0 but Holm-adjusted p ≥ 0.05; or any other case not covered here.
  - **drop**: interval below 0.05 and not above 0.
  - **not scored**: a config completes fewer than 10 generations in any run.
- **Also reported:** Hodges–Lehmann, win/tie/loss, median A12, mean H per config, per-size medians of H and of the gap to the bound, seconds and generations per run, populations per run and the largest population reached.
- **Exclusions:** no graph or run is excluded after selection.

## Secondary (exploratory: effect, interval, W/T/L, Hodges–Lehmann; no p-value, no verdict)

- **S1:** H1 at 10000 evals/op (`gaW.rs32` from the primary run against `gaW.f32`).
- **S2:** H1 at 100 evals/op.
- **S3:** `gaW.ims.s0 − gaW.rs32` at 10000 evals/op. `gaW.ims.s0` was the best GA scheme in `studies/ims` (0.937).
- **S4:** `gomLc.ims − gomUc.ims` at 10000 evals/op: learned tree against single-op groups, both with IMS, window and seed. Is a multi-op tree worth anything once the population is right?
- **S5:** `gomLc.ims − gomL.ims` at 10000 evals/op: what window and seed add to GOMEA with IMS.

## Exact commands (Git Bash)

```
sh studies/confirm-ims-overlap/run.sh build
sh studies/confirm-ims-overlap/run.sh selftest
sh studies/confirm-ims-overlap/run.sh graphs      # res/graphs.csv
sh studies/confirm-ims-overlap/run.sh primary     # res/p1000.csv, res/p10000.csv (confirmatory)
sh studies/confirm-ims-overlap/run.sh secondary   # res/s100.csv, res/s10000.csv
sh studies/confirm-ims-overlap/run.sh analyse     # res/summary.txt
```

Any deviation from this document is stated in the results.
