# Results: the permutation-screen winner against the E8 winner (2026-12-09)

Protocol: [`PREREGISTRATION.md`](PREREGISTRATION.md), committed (3df2548) before the fresh graphs existed. Every number below comes from [`res/summary.txt`](res/summary.txt) (`python analyse.py`).

## Verdict

**Drop**, by the pre-registered rule. At 1000 evaluations per op with duplicate children charged, `gakeys.sum.wr.s6` closes H = 0.829 against 0.808 for `gakeys.peak.wr.s0`:

| | Value |
|---|---|
| Mean paired difference d | +0.021 (Hodges–Lehmann +0.019) |
| 95 % two-level bootstrap interval | [−0.005, +0.046] |
| Exact one-sided Wilcoxon | W+ = 152, p = 0.040 |
| Win / tie / loss over 20 graphs | 11 / 1 / 8; median A12 0.56 |
| Fewest generations in any run | 2,349 (rule needs ≥ 10) |

The interval lies below the minimum effect of interest (0.05) and is not above 0, so the rule says drop. The Wilcoxon test alone is significant at 0.05: the winner is probably a little better, but by less than the effect the design calls worth having. The screen's +0.058 at this budget was inflated by choosing the winner on the screen's own graphs.

![All contrasts: the pre-registered test and the exploratory secondaries, with the 0.05 minimum effect](fig/contrasts.svg)

## Secondary results (exploratory)

| Contrast | d | 95 % interval | W/T/L |
|---|---|---|---|
| S1: same contrast at 100 evals/op, charged | **+0.047** | [+0.022, +0.072] | 16/0/4 |
| S2: same contrast at 1000/op, duplicates free | +0.023 | [−0.003, +0.048] | 11/1/8 |
| S2: winner, free against charged duplicates | +0.002 | [−0.009, +0.012] | 5/15/0 |
| S2: E8 winner, free against charged duplicates | 0.000 | [−0.012, +0.012] | 0/20/0 |
| S3: winner against no GP rule in the seed (`.s5`) | +0.019 | [−0.004, +0.040] | 13/2/5 |
| S3: winner against no seed (`.s0`) | +0.015 | [−0.009, +0.039] | 9/0/11 |
| S3: winner against no sum tie-break (`peak.wr.s6`) | +0.011 | [−0.005, +0.026] | 16/1/3 |
| S3: winner against no window (`sum.w0.s6`) | +0.004 | [−0.013, +0.021] | 11/0/9 |

- **The budget matters.** At 100 evaluations per op the winner's gain (+0.047) is about twice the gain at 1000 and its interval clears 0; at n = 200 it wins 9 of 10 graphs. The extra ingredients help most when the budget is tight.
- **Charging duplicates changes almost nothing.** The E8 winner makes nearly no duplicates (identical results either way). The winner makes many (4,828 against 2,835 generations per run at n = 100) but gains only +0.002 H from the free ones. The caveat on leximax-confirm and the screen was real in generation counts, not in results.
- **No single ingredient carries the gain.** Each removal costs 0.004–0.019 H and no interval clears 0. The GP rule in the seed (+0.019, 13/2/5) and the sum tie-break (+0.011, 16/1/3) are the most consistent; the window adds nothing measurable at 1000/op on these graphs.
- **Size.** At n = 100 both configs are close to the bound (median gap 4.9 % and 4.6 %); the differences come from n = 200 (median gap 14.7 % against 15.8 %).

## Checks

- Freshness: 20 graphs, 5 per cell, every cell kept f00–f04 in order (all had headroom); no `graph_hash` occurs in `results/instances.csv`.
- Every run was checked in the harness (legal, re-simulated, ≥ bound, within budget). No run was excluded.
- Deviation: after the pre-registration, a trailing `proved_opt` column was added to the shared output code (`perm.hpp`) for `studies/gp-beam`. `cw.exe` was built before that change, so this study's CSVs do not have the column. No method changed.

## Rerun

`sh run.sh build graphs primary s1 s2 s3 analyse` one command at a time (see `run.sh`); about 22 minutes on 8 threads. Figure: `python figures.py` (`fig/contrasts.svg`).
