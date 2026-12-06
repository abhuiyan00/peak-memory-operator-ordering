# Results: leximax acceptance at low budget (confirmatory, 2026-12-06)

Pre-registration: `PREREGISTRATION.md`, commit 9120d20, made before any confirmatory run. All numbers below come from `python analyse.py`. Its full output is in `res/summary.txt`.

## What ran

- **Graphs.** `sh run.sh list` wrote `res/fresh_graphs.csv`.
  - 20 randwire graphs: n = 100 and 200, uniform and skewed, 5 per cell, ids `…-c00`..`c04`, master seed 20261206.
  - All of the first 5 candidates per cell had headroom, so no graph was rejected.
  - Freshness check: 0 hash matches against `results/instances.csv` (936 graphs). 0 fresh ids appear in any CSV under `results/` or `studies/exploration-2026-12-05/`.
  - The bound gap of the best heuristic is 20–88 % (median 52 %).
- **Primary.** `sh run.sh primary`: 2 methods × 20 graphs × seeds 0..9 at 100 evals/op, 400 runs, `res/primary/`.
- **S1.** `sh run.sh s1000`: the same at 1000 evals/op, 400 runs, `res/s1000/`.
- **S2.** `sh run.sh wc`: the control at a per-graph wall-clock-matched budget of 100–153 evals/op, 200 runs. Budgets are in `res/wc/budgets.txt`, rows in `res/wc/`.
- **Checks.** Every run passed the harness checks: legal order, simulated peak = reported peak, peak ≥ lb_trap, steps ≤ budget. Every run completed ≥ 239 generations (rule: ≥ 10). No run crashed and none was excluded.
- **Harness check.** The timing pilot (`res/pilot/`, used exploration graphs) reproduces the exploration's `best_peak` on all 60 overlapping rows. So the copied harness runs the same code as the exploration.

## Primary result (confirmatory)

A = `ga_keys_rndwin10_lexi`, B = `ga_keys_p32_rndwin10`, 100 full evaluations per op. Metric: H_lb = (ref − peak)/(ref − lb_trap), averaged over seeds per graph.

| | value |
|---|---|
| mean H_lb | A 0.804, B 0.761 |
| mean paired difference A − B | **+0.043** |
| 95 % two-level bootstrap interval | **[+0.025, +0.061]** |
| Hodges–Lehmann | +0.043 |
| Wilcoxon signed-rank, Pratt, one-sided, exact | W+ = 207, **p = 3.8 × 10⁻⁶** (normal approx 6.5 × 10⁻⁵) |
| win / tie / loss over graphs | **18 / 1 / 1** (n100: 8/1/1, n200: 10/0/0) |
| median A12 | 0.69 |
| median gap to bound, n100 / n200 | A 8.2 % / 11.8 %; B 9.8 % / 15.1 % |

**Verdict: keep.** The interval lies above 0 and p < 0.05.
- The point estimate (+0.043) is below the minimum effect of interest (0.05). The interval contains 0.05, so whether the gain reaches 0.05 is not settled. The gain is reliable but modest.
- The one loss (−0.014) and the one tie are both at n = 100.

## Secondary results (exploratory, no p-values)

- **S1, 1000 evals/op.**
  - Mean d = +0.018, interval [+0.001, +0.035], HL +0.019, W/T/L 15/1/4, median A12 0.65.
  - n100 is mixed: 6/1/3, median H A 0.811 against B 0.834. n200 favours A: 9/0/1, gap 9.5 % against 11.2 %.
  - This differs from the exploration, which found no difference at 1000/op (3/3/6 on 12 graphs).
  - A costs 1.8–2.2× B's wall time per run at this budget.
- **S2, wall-clock matched at 100/op.** B got `round(100 · t_A/t_B)` evals/op per graph.
  - Mean d = +0.033, interval [+0.016, +0.051], HL +0.034, W/T/L 18/1/1, median A12 0.66.
  - A's advantage shrinks by about a quarter but stays positive when B gets the extra time.
- **Wall time at 100/op.** A/B is 1.30 (n100) and 1.18 (n200).

## Deviations from the pre-registration

1. **Compute.** The pre-registration estimated about 36 CPU-min. The actual total was about 67 CPU-min and about 25 min wall, always ≤ 3 processes:
   - pilot 1.8, manifest 0.2, primary 4.0, S1 54.9, S2 6.3 CPU-min.
   - Runs on the shared machine took 1.6–2× the pilot's per-run time.
   - The overshoot only showed up after S1. The primary batch was unaffected. S2 was run as planned because it was small. The design was not shrunk.
2. **Pilot command.** The pilot was run with the command line that `sh run.sh pilot` contains, before `run.sh` existed. Its output is not in `res/log.txt`.
3. **Analysis script.** The pre-registration said "written after this commit" only for the manifest. The analysis script was also written after the pre-registration commit, but committed (268f16e) before any confirmatory run (data commit e8ad59c).
4. **Output format.** After the first primary analysis, the printed p-value format changed from 4 decimals to 3 significant digits, because "0.0000" hid the value. The computation did not change.

## Caveats

- **Uncharged duplicates may carry part of the gain.** The GA drops a child identical to an existing order without charge (design doc section 6, known inconsistency).
  - The control is charged about 32 full evaluations per generation at both budgets.
  - The leximax variant is charged 29–31 per generation at 100/op and 14–17 at 1000/op: its population converges and makes more duplicates.
  - So at equal charged budget the leximax GA runs about 3–10 % more generations at 100/op and about 2× more at 1000/op.
  - Part of the measured gain, especially in S1, may come from this accounting rather than from leximax acceptance itself. The main study should charge duplicates (or run both accountings) before it attributes the effect.
- **The metric is a lower bound.** H_lb bounds the true headroom closed from below. Gaps of 8–15 % to the bound remain, and it is open whether the bound or the search is weak there.
- **S2 timing is noisy.** It matches by scaling steps with wall times measured on a loaded, shared machine. At n200 the matched control ended up slightly slower per run than A (0.94 against 0.88 s), at n100 faster (0.26 against 0.30 s).
- **Scope.** One generator (randwire), n = 100 and 200, uniform and skewed sizes, population 32, window 10. Not tested: the "shapes" distribution, pumpkins, layered or cells graphs, real networks, or other population sizes.
- **Statistics.** Seeds are not paired across methods: each RNG stream depends on the config name. The exact Wilcoxon is a local implementation, because scipy is not installed. It is checked against brute-force sign enumeration in `python analyse.py selftest`.

## Reproduce

Build and run with the commands in `PREREGISTRATION.md` (section "Exact commands"). Runs are deterministic, so `best_peak` reproduces exactly. Wall times, and the S2 budgets derived from them, do not.
