# Results: population sizing and linkage content, round 2 (2026-12-10)

Protocol: [`PREREGISTRATION.md`](PREREGISTRATION.md), committed (c489359) before the fresh graphs existed. The graph manifest [`res/graphs.csv`](res/graphs.csv) was committed (a10b21d) before any run. Every number below comes from [`res/summary.txt`](res/summary.txt) (`python analyse.py`).

## Verdicts

All four came out as predicted: H1, H2 and H3 keep, H4 drop.

| | Contrast | d (Hodges–Lehmann) | 95 % interval | W/T/L | Wilcoxon p | Holm p | Verdict |
|---|---|---|---|---|---|---|---|
| H1 | `gaW.rs32 − gaW.f32`, 1000/op | +0.038 (+0.033) | [+0.020, +0.060] | 16/1/3 | 7.4e-05 | 1.5e-04 | **keep** |
| H2 | `gomL.ims − gomL.f32`, 10000/op | +0.135 (+0.135) | [+0.112, +0.160] | 20/0/0 | 9.5e-07 | 3.8e-06 | **keep** |
| H3 | `gaW.rs32 − gomLc.ims`, 10000/op | +0.040 (+0.038) | [+0.025, +0.055] | 18/1/1 | 2.1e-05 | 6.3e-05 | **keep** |
| H4 | `gomLc.ims − gomRc.ims`, 10000/op | +0.007 (+0.008) | [−0.001, +0.014] | 14/1/5 | 0.016 | 0.016 | **drop** |

d is the mean paired difference in H over 20 graphs. The fewest generations in any run were 2,517 (H1), 44 (H2) and 50 (H3, H4); the rule needs at least 10.

![Every contrast: the four pre-registered tests and the five exploratory secondaries, with the 0.05 minimum effect](fig/contrasts.svg)

- **H1: restarts help the GA.** The gain shrank from the exploratory +0.054 to +0.038, as expected after choosing the candidate on the screen's own graphs. The interval clears 0 and reaches past 0.05, so the rule keeps it without the small-effect note. It is more consistent at n = 100 (9/1/0) than at n = 200 (7/0/3). Restarts cost 4–10 % more seconds per run.
- **H2: IMS rescues GOMEA.** This is the largest effect, and IMS wins on all 20 graphs. With one population of 32, GOMEA stops far from the bound: median gap 11.5 % (n = 100) and 16.6 % (n = 200), against 4.6 % and 9.0 % with IMS. The effect shrank from +0.210 to +0.135.
- **H3: the GA still beats GOMEA after sizing.** The GA with restarts wins on 18 of 20 graphs. At n = 100 its median H is 0.925 against 0.846. Both get the same evaluation budget, but the GA takes 1.3–1.6× the seconds per run.
- **H4: linkage content does not matter.** The Wilcoxon p (0.016) survives Holm. But the interval reaches below 0 and lies entirely below the 0.05 minimum effect, so the rule says drop. The learned tree is perhaps a little better than the same tree with its op labels permuted, by far less than the effect the design calls worth having. In exploration this was the one interval in 39 that excluded 0 (+0.016); here it halved.

## Secondary results (exploratory)

| Contrast | d | 95 % interval | W/T/L |
|---|---|---|---|
| S1: H1 at 10000 evals/op | **+0.068** | [+0.040, +0.102] | 19/1/0 |
| S2: H1 at 100 evals/op | +0.000 | [−0.016, +0.017] | 9/1/10 |
| S3: GA, IMS without stall limit − restart, 10000/op | −0.011 | [−0.024, −0.000] | 6/3/11 |
| S4: GOMEA, learned tree − single-op groups, 10000/op | +0.001 | [−0.017, +0.015] | 13/1/6 |
| S5: GOMEA with IMS, with − without window + seed, 10000/op | +0.009 | [−0.002, +0.020] | 13/3/4 |

- **The restart gain grows with the budget.** It is 0 at 100 evals/op, +0.038 at 1000 and +0.068 at 10000, where restarts win on 19 of 20 graphs. A run has 2.3 populations on average at 100/op, 17 at 1000/op and 170 at 10000/op. Restarts only help once a population has time to converge. At 100/op and n = 200 they lose 8 of 10 graphs: a restart throws away progress that the budget cannot repay.
- **Plain restart beats IMS for the GA.** IMS without a stall limit was the best GA scheme in exploration (`studies/ims`, 0.937 on 6 graphs). On fresh graphs it is slightly worse than restart (−0.011, interval just below 0) and takes 1.6–1.8× the seconds.
- **A multi-op tree is worth nothing once the population is sized.** The learned tree ties single-op groups (S4, +0.001), as in `studies/overlap-linkage` at 10000/op. Together with H4, neither the content nor the structure of the linkage groups matters measurably.
- **Window and seed add little to GOMEA with IMS** (S5, +0.009, interval reaches below 0).
- **Population sizes.** GOMEA's IMS reaches a largest population of 328–458 on average (at most 512). The GA's IMS without a stall limit reaches 8,724 on average (at most 16,384).

## What follows

- **GA:** restart on stall replaces a fixed population from 1000 evals/op upward. At 100 evals/op a fixed population is as good or better.
- **GOMEA:** its weak showing in round 1 was population size, not linkage. Once IMS sizes the population, a learned tree, the same tree with labels permuted, and single-op groups all perform the same.
- **Best method:** the GA with restarts, +0.040 over the best sized GOMEA on fresh graphs.

## Checks

- **Freshness:** 20 graphs, g00–g04 in every cell (all had headroom). No `graph_hash` occurs in `results/instances.csv`, `studies/confirm-winner/res/graphs.csv` or `studies/gp-beam/res/graphs.csv`.
- **Same methods as in exploration:** before the pre-registration, every config ran under its old name and gave exactly the exploratory peaks, 32 of 32.
- **Runs:** 2,400, each checked in the harness (legal, re-simulated, ≥ bound, within budget). No graph or run was excluded.
- **Deviations from the protocol:** none in method or analysis. After the pre-registration, `analyse.py` was refactored (0e2f3a4) so that `figures.py` can reuse its contrasts. The same calls moved into functions, and the computation is unchanged.
- **Compute:** primary 1.5 h (288 s at 1000/op, 5,203 s at 10000/op), secondary 1.3 h, on 8 threads. The pre-registration estimated 1.7 h and 1.1 h.

## Rerun

Run `sh run.sh build selftest graphs primary secondary analyse` one command at a time (see [`run.sh`](run.sh)); about 2.9 hours on 8 threads. Figure: `python figures.py` (`fig/contrasts.svg`).
