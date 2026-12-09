# `studies/gp-beam` — the GP rule and beam search combined on 200-op graphs (exploratory)

In the permutation screen, on 200-op graphs the best order came from beam search (randwire-n200-skewed) or from the exact window started at the GP rule's order (randwire-n200-uniform), not from the overall winner. This study tests whether combining the GP rule with beam search beats the GA winner on 200-op graphs.

## Design

- Graphs: 8 fresh randomly wired graphs with 200 ops (master 20261214, `randwire-n200-{uniform,skewed}-b00..b03`), 3 seeds, 100 and 1000 evaluations per op, scored by H against the certified bound. 432 runs, 7 minutes on 8 threads.
- Configs (seed s6 = the better of best of five and the GP rule `GPP`; GA duplicates charged):

| Config | What it does |
|---|---|
| `beam` | Iterated beam search over done sets (widths 1, 2, 4, ...), as `beam_search` in `src/ea.hpp` |
| `beam.gppops` | The same, with the DP scanning ops in the GP rule's order, which decides ties between equal states |
| `beam.ub` | Beam pruned by the incumbent: the s6 seed is scored first, and each pass keeps only steps below the best peak so far; a pass that cuts nothing proves the incumbent optimal |
| `beam.ub.gppops` | Both |
| `lns.peak.wr.s6` | The exact random window alone, from the s6 seed |
| `gakeys.sum.wr.s6` | The screen's winner (GA keys, sum tie-break, random window, s6 seed) |
| `beam.ub>lns` | `beam.ub.gppops` on half the budget, then the window from its best order |
| `beam.ub>ga` | `beam.ub.gppops` on half the budget, then the GA winner seeded with its best order |
| `port3` | Thirds: `beam.ub.gppops`, the window from s6, the GA winner; best of the three |

- Self-test: on three small graphs where the exact DP finishes, `beam.ub.gppops` proves the exact optimum.

## Results

![Paired contrasts at 1000 and 100 evaluations per op: beam variants and combinations against the GA winner](fig/contrasts.svg)

From [`res/summary.txt`](res/summary.txt):

| Config | Mean H, 100/op | Mean H, 1000/op | vs GA winner at 1000/op (95 % interval, W/T/L) |
|---|---|---|---|
| `beam.ub>ga` | 0.750 | **0.839** | +0.003 [−0.025, +0.036], 3/1/4 |
| `gakeys.sum.wr.s6` | **0.790** | 0.836 | — |
| `beam.ub>lns` | 0.752 | 0.822 | −0.014 [−0.047, +0.024], 3/0/5 |
| `port3` | 0.740 | 0.810 | −0.025 [−0.064, +0.007], 3/0/5 |
| `lns.peak.wr.s6` | 0.701 | 0.759 | −0.076 [−0.136, −0.022], 1/0/7 |
| `beam`, `beam.gppops`, `beam.ub`, `beam.ub.gppops` | 0.627–0.638 | 0.696 | −0.139 [−0.190, −0.089], 0/0/8 |

What this says:
- **Neither GP idea changes the beam.** The incumbent bound never changed the kept states (identical to plain beam at both budgets): the beam keeps the states with the lowest peak so far, so the states the bound removes would have been cut anyway. The GP op order changed ties on 2 of 8 graphs at 100/op (+0.012) and on none at 1000/op. No beam run at n = 200 proved optimality (proved_opt = 0 in every run).
- **Beam search is weak on these graphs** (0.696 against 0.836). Its win on one screen graph does not carry over to fresh graphs, and neither does the window-from-GP-seed win.
- **Pipelines and portfolios do not beat the GA winner.** Beam then GA ties it at 1000/op and loses at 100/op; splitting the budget three ways costs 0.025–0.050.
- Conclusion: drop the GP + beam combinations. The GA winner stays the method on 200-op graphs; beam search stays a cheap reference.

## Limits

8 graphs, 3 seeds, exploratory. Beam search uses at most 4,000,000 states per pass and 256 ops (the DP's mask).

## Rerun

`sh run.sh build`, `sh run.sh selftest`, `sh run.sh run` (7 min on 8 threads), `sh run.sh analyse`. Figure: `python figures.py` (`fig/contrasts.svg`).
