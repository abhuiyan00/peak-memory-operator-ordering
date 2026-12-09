# `studies/gomea-budget` — GOMEA with enough generations (exploratory)

In the pilot (E5, E7) and the permutation screen, GOMEA completed too few generations to be scored (5–15). Here every GOMEA config gets 1000, 3000 and 10000 evaluations per op (at least 12, 29 and 85 generations), so that the linkage question can be answered: **do groups from the graph, or learned groups, beat groups of the same sizes filled at random?**

## Design

- Graphs: the six randomly wired graphs of the permutation screen (master 20261212; n = 100 ×4, n = 200 ×2), 3 seeds, scored by H against the certified bound.
- GOMEA as in `src/gomea.hpp`: population 32, sum tie-break fitness. Linkage alone (no window, no seed):
  - `gomU` single-op groups
  - `gomS` groups by graph distance, `gomRS` the same tree with labels permuted
  - `gomL` learned groups (pGOMEA), `gomR` the same tree with labels permuted
- In the winner's context (random 10-step window, s6 seed): `gomL.sum.wr.s6`, `gomR.sum.wr.s6`.
- The GA at the same budgets, duplicates charged: `gakeys.sum.w0.s0` (bare) and `gakeys.sum.wr.s6` (the screen's winner).
- 486 runs, 17 minutes on 8 threads. Numbers from [`res/summary.txt`](res/summary.txt).

## Results

![Paired contrasts per budget: linkage vs random groups, tree vs single-op groups, GOMEA vs GA](fig/contrasts.svg)

Mean H by budget:

| Config | 1000/op | 3000/op | 10000/op | Generations at 10000/op |
|---|---|---|---|---|
| `gakeys.sum.wr.s6` (GA winner) | **0.896** | **0.897** | **0.898** | 38,131 |
| `gomL.sum.wr.s6` | 0.795 | 0.806 | 0.829 | 150 |
| `gakeys.sum.w0.s0` (bare GA) | 0.812 | 0.822 | 0.825 | 41,666 |
| `gomR.sum.wr.s6` | 0.775 | 0.789 | 0.817 | 134 |
| `gomU.sum.w0.s0` | 0.752 | 0.771 | 0.794 | 186 |
| `gomS.sum.w0.s0` | 0.728 | 0.728 | 0.728 | 103 |
| `gomRS.sum.w0.s0` | 0.710 | 0.710 | 0.710 | 96 |
| `gomR.sum.w0.s0` | 0.663 | 0.663 | 0.663 | 153 |
| `gomL.sum.w0.s0` | 0.650 | 0.650 | 0.650 | 144 |

Paired contrasts at 10000/op (mean H difference, 95 % two-level bootstrap, W/T/L over 6 graphs):

| Contrast | d | Interval | W/T/L |
|---|---|---|---|
| graph-distance vs random groups (`gomS` − `gomRS`) | +0.018 | [−0.035, +0.065] | 5/0/1 |
| learned vs random groups (`gomL` − `gomR`) | −0.014 | [−0.094, +0.058] | 3/0/3 |
| learned vs random, with window and seed | +0.013 | [−0.029, +0.052] | 4/0/2 |
| learned tree vs single-op groups (`gomL` − `gomU`) | −0.144 | [−0.204, −0.087] | 0/0/6 |
| graph-distance tree vs single-op groups | −0.066 | [−0.137, −0.013] | 1/0/5 |
| GOMEA vs GA, both with window and seed | −0.069 | [−0.127, −0.011] | 0/0/6 |

What this says:
- **Linkage content does not matter here, even with enough generations.** Learned and graph-distance groups do not separate from size-matched random groups at any budget (E5's "not scored" contrasts, now scored: both intervals contain 0).
- **The linkage trees converge early.** Without a window, `gomS`, `gomRS`, `gomL` and `gomR` reach exactly the same peaks at 1000, 3000 and 10000 per op: at 10000 per op `gomL` finds its best order within the first 1.4 % of the budget on average. Single-op groups converge more slowly and keep improving, so they beat every tree. The window keeps GOMEA moving (`gomL.sum.wr.s6` 0.795 to 0.829).
- **The GA beats GOMEA at every budget**, but the gap with window and seed shrinks from 0.101 to 0.069 as the budget grows.
- **The bottleneck is population sizing, not generations.** A population of 32 with the simplified forced improvement (no restarts) loses diversity fast. The fix named in `docs/experiment-design.md` section 11 is interleaved multistart (Harik & Lobo 1999), and the hypothesis 3 linkage (lifetime overlap among unordered ops) is still untested.

## Limits

6 graphs, 3 seeds, exploratory (no p-values, no verdict). The graphs are the screen's, not fresh. GOMEA no-ops are charged (as always); GA duplicates are charged here too.

## Rerun

`sh run.sh build`, `sh run.sh selftest`, `sh run.sh run` (17 min on 8 threads), `sh run.sh analyse`. Figure: `python figures.py` (`fig/contrasts.svg`).
