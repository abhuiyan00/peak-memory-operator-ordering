# Pre-registration: leximax acceptance in GA keys + random window, low budget (2026-12-06)

Written and committed before any confirmatory run. Context: `studies/exploration-2026-12-05/` found, at 100 full evaluations per operation, that the GA with leximax acceptance beat the same GA without it on 8 of 12 graphs, tied 2, lost 2 (sign test p = 0.11). Those 12 graphs are used. This study tests the claim once on fresh graphs.

## Hypothesis (single confirmatory contrast)

At 100 full evaluations per operation, `ga_keys_rndwin10_lexi` (A, candidate) closes more headroom against the certified lower bound than `ga_keys_p32_rndwin10` (B, control).

- H0: the per-graph paired differences d = H(A) − H(B) are symmetric about 0.
- H1 (one-sided): they are shifted above 0.

## Methods (unchanged from the exploration harness)

Both from `find_config` in `main_combo.cpp` (copied from `studies/exploration-2026-12-05/combos/main_combo.cpp`; the copy runs the project code in `src/` read-only).
- B: `make_ga("ga_keys_p32_rndwin10", keys_win(10))`. Random keys, uniform crossover, population 32, one exact random 10-step window on the best individual per generation, peak-only fitness (`FitMode::Peak`).
- A: `make_ga("ga_keys_rndwin10_lexi", keys_win(10), FitMode::Lexi)`. The same skeleton and parameters. Equal peaks are ordered by the memory profile sorted in descending order (leximax).
- Budget: `evals_per_op × n × n` step evaluations, so `evals_per_op × n` full evaluations. One counter (`Eval`) charges all work, window DP transitions included (design doc section 6).
- Run RNG seed: `hash_mix(hash_mix(hash_mix(1, hash_str(instance_id)), hash_str(config)), seed)`, seeds 0..9 per method and graph. Runs are deterministic. The seeds are not paired across methods, because the stream depends on the config name.

## Fresh graphs

- Family randwire (Watts–Strogatz ring k = 4, p = 0.75). Sizes n = 100 and 200. Tensor sizes uniform (1–9) and skewed (powers of two 1–64). 4 cells. Pumpkins dropped: every method saturates there.
- Generation: `gen_seed = hash_mix(20261206, hash_str(id))`, ids `randwire-n{100,200}-{uniform,skewed}-cNN`, generator `make_graph` from `src/` (the same generator as `make_instances`).
- Why they are fresh: every pilot graph (`results/instances.csv`, 936 graphs), every E8 graph (`results/e8_graphs.csv`: ids from `instances.csv` plus three real networks) and every exploration graph was generated with master seed 1 and tags `tNN` / `uNN`. The master seed 20261206 and the tag `cNN` are new. Check, reported in RESULTS.md: no fresh graph's `graph_hash` occurs in `results/instances.csv`, and no fresh id occurs in any CSV under `results/` or `studies/exploration-2026-12-05/`.
- Selection rule (applied in `fresh_graphs()`): per cell, candidates c00, c01, ... in order. Keep the first 5 with headroom against the bound (`ref > lb_trap`). With no headroom, H is undefined and the heuristic is proven optimal. The rule gives 20 graphs (10 at n = 100, 10 at n = 200). `ref` = best of the five production heuristics. `lb_trap` = certified bound max(simple, forward trap, reverse trap).
- The manifest (`res/fresh_graphs.csv`) is written after this commit. It runs no search method.

## Design and compute (sized from a timing pilot on non-confirmatory graphs)

- Primary: 20 graphs × 10 seeds × 2 methods at 100 evals/op = 400 runs.
- Timing pilot: `sh run.sh pilot`, on the 10 used exploration randwire graphs, 3 processes. Mean seconds per run, n100 / n200:
  - B at 100/op: 0.15 / 0.57.
  - A at 100/op: 0.18 / 0.67.
  - B at 1000/op: 1.43 / 5.29.
  - A at 1000/op: 2.17 / 7.94.
  - The pilot reproduces the exploration's `best_peak` on all 60 overlapping (graph, seed, config, budget) rows. So the copied harness is the same code.
- Estimate: primary ≈ 3 CPU-min; S1 ≈ 28 CPU-min; S2 ≈ 2 CPU-min plus about 3 min of graph preparation. Total ≈ 36 CPU-min, about 15 min wall at ≤ 3 processes. This fits the 45-minute budget, so the target design (20 × 10) is kept unchanged.

## Analysis (unit = graph)

- Per run: `H_lb = (ref − best_peak) / (ref − lb_trap)`, computed from the integer columns. It is a lower bound on the true headroom closed.
- Per graph and method: mean over the 10 seeds. Per graph: `d = mean H(A) − mean H(B)`, rounded to 1e-9 so that exact ties and zeros are detected.
- **Primary test.** Wilcoxon signed-rank on the 20 values d.
  - Pratt zero handling: zeros are ranked, then dropped.
  - Midranks for ties.
  - One-sided (H1: d > 0), α = 0.05.
  - The p-value comes from the exact null distribution: all 2^m sign assignments over the m non-zero ranks, counted by a DP over doubled ranks.
  - The normal approximation with tie correction (as in `guide/lib.js`) is printed as a check only.
- **Decision rule** (design doc section 3, minimum effect of interest 0.05).
  - Interval: 95 % two-level percentile bootstrap of the mean over graphs of d. 10,000 replicates, Python `random.Random(20261206)`. Each replicate draws 20 graphs with replacement, then, per drawn graph, 10 seeds with replacement for A and, independently, for B.
  - **keep**: the interval lies above 0 and the one-sided Wilcoxon p < 0.05. If the interval lies above 0 but p ≥ 0.05, the verdict is **inconclusive** and the conflict is reported. If the whole interval lies inside (0, 0.05), the verdict is keep, and RESULTS.md says explicitly that the effect is below the minimum effect of interest.
  - **drop**: the interval lies below 0.05 and is not above 0.
  - **inconclusive**: otherwise.
- Also reported:
  - Hodges–Lehmann estimate: median of the Walsh averages.
  - Mean d.
  - Win/tie/loss over graphs (tie: d = 0 after rounding).
  - Median over graphs of the Vargha–Delaney A12: P(H_A > H_B) + ½ P(=), over the 10 × 10 seed pairs.
  - Mean H per method.
  - Per-group medians of H and of the gap to the bound (n100 / n200).
  - Wall time per run.
- Validity checks:
  - Every final order is checked in the harness (it aborts otherwise): legal, `simulate(order) == best`, `best ≥ lb_trap`, `steps ≤ budget`.
  - A method that completes fewer than 10 generations on any run is flagged. The contrast is then not scored (design doc section 6). The pilot shows ≥ 250 generations at 100/op.
  - No graph or run is excluded after selection. A crashed run is rerun with the same seed (deterministic) and reported.

## Secondary (exploratory: effect, interval, W/T/L, HL; no p-values, no verdict)

- **S1**: the same contrast at 1000 evals/op, on the same graphs and seeds.
- **S2**: wall-clock-matched. For each graph g, `r_g = Σ_seeds t(A, 100) / Σ_seeds t(B, 100)` from the primary CSVs (`time_s`). B is rerun on g at `round(100 · r_g)` evals/op, seeds 0..9 (`python analyse.py wc-budgets`). Contrast: A at 100 against this B.
  - Matching uses steps scaled by measured time, not a time limit. It stays deterministic, but r_g inherits the timing noise of a shared machine.
  - B's run at the larger budget continues the same RNG stream as its 100/op run.
- Also reported: the wall-time ratio A/B at 100 and 1000/op, and generations and window calls per run.

## Exact commands (Git Bash, from `studies/leximax-confirm/`)

```
export PATH="/c/Users/farha/AppData/Local/Microsoft/WinGet/Packages/BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe/mingw64/bin:$PATH"
g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o combo.exe main_combo.cpp -lpsapi
sh run.sh pilot      # timing pilot, exploration graphs (already run, not confirmatory)
sh run.sh list       # res/fresh_graphs.csv
sh run.sh primary    # res/primary/*_100.csv          (confirmatory)
python analyse.py    # primary verdict, then secondaries once present; writes res/summary.txt
sh run.sh s1000      # res/s1000/*_1000_s{0,5}.csv    (S1)
sh run.sh wc         # res/wc/budgets.txt, res/wc/<instance_id>.csv (S2)
python analyse.py
```

Any deviation from this document is stated in RESULTS.md.
