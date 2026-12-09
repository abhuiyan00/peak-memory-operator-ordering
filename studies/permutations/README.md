# `studies/permutations` — every combination of the search techniques (exploratory)

A screen of all combinations of the project's search techniques on fresh graphs beyond the exact wall, ranked best to worst. **Exploratory, not pre-registered.** Configs were picked for stage 2 on the same graphs, so the top of the ranking is biased upward; any claim needs fresh graphs.

## Design

| Factor | Levels |
|---|---|
| Engine (13) | `gakeys` GA random keys · `gappx` GA orders + PPX · `gapx` GA orders + PX-peak · `brkga` · GOMEA `gomS` structural / `gomL` learned / `gomR` size-matched random linkage, each also `+px` · `lns` exact window alone · `ls` local search (insertion, accept equal) |
| Fitness (3) | `peak` · `lexi` leximax · `sum` peak, then profile sum |
| Exact window (3) | `w0` off · `wr` random 10-step window · `wp` 10-step window at the peak. `lns` has no `w0`, `ls` only `w0` |
| Seed (3) | `s0` none · `s5` best of five heuristics · `s6` best of five + the GP rule `GPP` of branch `gp-rules`, `(OUT − FREE) / BLEVEL / max(BLEVEL, OUT)` |
| References | `ref.heur5` (H = 0) · `ref.gpp` · `ref.best6` · `ref.beam` · `ref.random` · `ref.greedyms` |

Config name = `engine.fitness.window.seed`, e.g. `gakeys.sum.wr.s6`. 303 configs in all.

- **Graphs:** 8 fresh graphs, master seed 20261212 (unused by earlier studies): randwire n100 uniform ×2 and skewed ×2, randwire n200 uniform and skewed, pumpkin n200 uniform and skewed. All have headroom (best of five 5–40 % above the certified bound).
- **Score:** `H = (ref − peak) / (ref − lb_trap)`: ref = best of five, lb_trap = certified bound. Seeds are averaged per graph; the graph is the unit.
- **Stage 1:** all 303 configs, 3 seeds, 100 evaluations per op (7,224 runs, 6 min on 8 threads).
- **Stage 2:** the top 15 of stage 1, the best config of every engine and the baselines (30 configs), 3 seeds, 1000 evaluations per op (720 runs, 9 min).
- Budget accounting, pop 32, window width 10 and every engine are the project's (`src/`, read-only). BRKGA with a window and local search with a seed are small copies in `perm.cpp`. Arena size (greedy-by-size) of each final order is recorded as a secondary measure.

## Results

![Stage 2 ranking: mean H of 30 configs at 1000 evaluations per op](fig/ranking.svg)

Stage 2 (1000 evaluations per op), from [`res/confirm_1000_summary.txt`](res/confirm_1000_summary.txt). Base = `gakeys.peak.wr.s0`, the E8 winner.

| # | Config | Mean H | Gap to bound | W/T/L vs base | Difference vs base, 95 % interval |
|---|---|---|---|---|---|
| 1 | `gakeys.sum.wr.s6` | **0.923** | 4.3 % | 4/2/2 | +0.058 [+0.008, +0.127] |
| 2 | `gakeys.sum.wp.s0` | 0.889 | 6.4 % | 2/3/3 | +0.024 [−0.017, +0.073] |
| 3 | `brkga.sum.wp.s0` | 0.887 | 6.5 % | 4/3/1 | +0.023 [−0.019, +0.071] |
| 4 | `brkga.lexi.wr.s6` | 0.886 | 6.0 % | 2/2/4 | +0.021 [−0.073, +0.128] |
| 12 | `gomS.sum.wp.s6` (best GOMEA, 14 generations) | 0.874 | 6.8 % | 3/2/3 | +0.009 |
| 15 | `gakeys.peak.wr.s0` (base) | 0.865 | 7.5 % | — | — |
| 16 | `lns.peak.wr.s6` | 0.864 | 7.1 % | 1/2/5 | |
| 22 | `ref.beam` | 0.843 | 8.3 % | 2/2/4 | |
| 25 | `ls.lexi.w0.s6` | 0.813 | 10.2 % | 2/1/5 | |
| 26–27 | `gapx.sum.wr.s6`, `gappx.lexi.wr.s6` | 0.80 | 8.7–9.2 % | 1/1/6 | |
| 28 | `brkga.peak.w0.s0` (prior art, REGAL-style) | 0.758 | 12.3 % | 0/0/8 | |
| 29–30 | `ref.random`, `ref.greedyms` | 0.43, 0.12 | | | |

Main effects in stage 1 (mean H over every config at that level, [`res/screen_100_summary.txt`](res/screen_100_summary.txt)):

![Stage 1 main effects: mean H per level of engine, fitness, window and seed](fig/main_effects.svg)

- **Engine:** gakeys 0.835 > brkga 0.795 > GOMEA 0.71–0.74 > lns 0.68 > ls 0.66 > gapx 0.66 > gappx 0.63.
- **Fitness:** sum 0.744 ≈ lexi 0.743 > peak 0.670. A tie-break of any kind is what helps; the profile sum is as good as leximax.
- **Seed:** s6 0.765 > s5 0.706 > s0 0.687. The GP rule seed helps every engine; the best-of-five seed alone slightly hurts `gakeys` (0.820 vs 0.839).
- **Window:** wr 0.738 > wp 0.720 > w0 0.700. Random placement beats aiming at the peak again (as in E6).
- **PX-peak** adds about 0 in GOMEA; learned linkage 0.738 vs random 0.706 (GOMEA had only 2 generations in stage 1).
- **Arena:** every search config ends at 1.07–1.12 × its live peak; no combination removes fragmentation.

Per graph:
- `gakeys.sum.wr.s6` proves the optimum on `randwire-n100-uniform-p00` (159 = lb_trap) in all 3 seeds.
- On `randwire-n200-skewed-p00`, beam search stays best (877 against 901 for the winner).
- On `randwire-n200-uniform-p00`, the window alone from the GP seed is best (318.7 against 343.0).

## Limits

- 8 graphs, 3 seeds; only the winner's interval excludes 0. Stage 2 was picked on the same graphs (winner's curse).
- GA duplicate children are not charged (docs/experiment-design.md section 6). Leximax and sum make more duplicates, so they get more generations: `gakeys.sum.wr.s6` 6,772 vs the base 4,521 at 1000 per op.
- GOMEA completes 2 generations at 100 per op and 13–15 at 1000 per op: still under-budgeted.
- Not screened: fusion (changes the graph; the best fusion on randwire is none, `studies/fusion-search/`), CP-SAT (stalls at the same wall, `studies/cpsat/`), arena polish (a post-step, `studies/arena/`).

## Rerun

Git Bash, from anywhere:

```sh
sh studies/permutations/run.sh build
sh studies/permutations/run.sh selftest   # rule port = greedy orders on 31 graphs, GPP known answer 3824, every config legal and deterministic
sh studies/permutations/run.sh screen     # stage 1 + analysis + pick
sh studies/permutations/run.sh confirm    # stage 2 + analysis
```

`res/pilot.csv` is the timing pilot (9 configs, 1 seed). Figures: `python studies/permutations/figures.py` (`fig/`, from the ranking CSVs).
