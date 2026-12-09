<h1 align="center">Follow-up studies: which combination of techniques wins?</h1>

<p align="center">
  <b>Branch <code>followup-studies</code></b> · every search technique of the thesis combined, screened and checked again<br>
  <i>Evolutionary algorithms for operator ordering to reduce peak memory usage</i>
</p>

<p align="center">
  <img alt="C++20" src="https://img.shields.io/badge/solver-C%2B%2B20%20%2B%20OpenMP-00599C">
  <img alt="Studies" src="https://img.shields.io/badge/studies-4%20new%20%2B%20gp--rules%20merged-8250df">
  <img alt="Pre-registered" src="https://img.shields.io/badge/confirmation-pre--registered-2ea44f">
</p>

> **One question: of all the techniques built so far, which combination orders a network's operations for the lowest peak memory?** This branch merges `main` and the GP-rules study, screens every combination of the techniques, and then tests the winner on fresh graphs under a rule fixed before the runs. The answer is smaller than the screen suggested. The progress log is [`PROGRESS.md`](PROGRESS.md).

<table align="center">
  <tr>
    <td align="center" width="25%"><h3>303</h3>combinations screened: engine × fitness × window × seed</td>
    <td align="center" width="25%"><h3>+0.021</h3>gain of the winner over the E8 winner on 20 fresh graphs: below the 0.05 minimum effect, so <b>drop</b></td>
    <td align="center" width="25%"><h3>+0.047</h3>the same gain at a 10× tighter budget, where its interval clears 0 (exploratory)</td>
    <td align="center" width="25%"><h3>0</h3>gain from linkage contents, and from GP-rule + beam search combinations</td>
  </tr>
</table>

## What this branch holds

| Path | What it is | Kind |
|---|---|---|
| `studies/gp-rules/` | Merged from branch `gp-rules`: a GP-evolved list-scheduling rule, (OUT − FREE) / BLEVEL / max(BLEVEL, OUT) | pre-registered |
| [`studies/permutations/`](studies/permutations/README.md) | Every combination of the techniques, ranked best to worst | exploratory |
| [`studies/confirm-winner/`](studies/confirm-winner/RESULTS.md) | The screen's winner against the E8 winner on fresh graphs, duplicate children charged | pre-registered |
| [`studies/gomea-budget/`](studies/gomea-budget/README.md) | GOMEA at budgets that give it enough generations: does linkage matter? | exploratory |
| [`studies/gp-beam/`](studies/gp-beam/README.md) | The GP rule and beam search combined on 200-op graphs | exploratory |
| `src/ea.hpp` | New option `GaConfig.charge_dups` (off by default; earlier results are unchanged) | code |

All studies score an order by **H**, the share of the headroom between the best of five production heuristics and the certified lower bound that it closes (1 = proved optimal, 0 = no better than the heuristics).

## Results

### 1. The screen (`studies/permutations/`)

303 configs on 8 fresh graphs beyond the exact wall (randomly wired with 100 and 200 ops, pumpkins with 200), 3 seeds, 100 evaluations per op; the top 30 again at 1000.

| Factor | Best level | Effect on mean H |
|---|---|---|
| Engine | GA with random keys | GA keys 0.835 > BRKGA 0.795 > GOMEA 0.71–0.74 > window alone 0.68 > local search 0.66 > GA on orders 0.63–0.66 |
| Fitness | a tie-break: sum ≈ leximax | +0.07 over peak only |
| Seed | best of five + GP rule | +0.06–0.08, for every engine |
| Exact window | random place | random 0.738 > at the peak 0.720 > off 0.700 |

Winner: **`gakeys.sum.wr.s6`**, GA keys + sum tie-break + random 10-step window + seed with the GP rule. H 0.923 against 0.865 for the E8 winner at 1000/op, but chosen on the same 8 graphs.

### 2. The confirmation (`studies/confirm-winner/`, pre-registered)

| | Winner | E8 winner | Difference [95 % interval] | W/T/L | Verdict |
|---|---|---|---|---|---|
| 1000/op, duplicates charged (primary) | 0.829 | 0.808 | +0.021 [−0.005, +0.046], Wilcoxon p = 0.040 | 11/1/8 | **drop** |
| 100/op (exploratory) | 0.810 | 0.763 | +0.047 [+0.022, +0.072] | 16/0/4 | — |

- The winner is probably a little better, but by less than the 0.05 the design calls worth having. The screen's +0.058 came from choosing on its own graphs.
- The gain is larger when the budget is tight and on 200-op graphs.
- Charging duplicate children changes almost nothing (+0.002), which settles the accounting caveat from the pilot and leximax-confirm.
- No single ingredient carries the gain: each adds 0.004–0.019 alone.

### 3. GOMEA with enough generations (`studies/gomea-budget/`)

- With 85+ generations, learned and graph-distance groups still do not beat size-matched random groups (intervals contain 0).
- The linkage trees converge early: the same peaks at 1000, 3000 and 10000 per op. Single-op groups beat every tree.
- The GA beats GOMEA at every budget. GOMEA's bottleneck is population sizing, not generations.

### 4. GP rule + beam search (`studies/gp-beam/`)

- Pruning beam search by the GP-seed incumbent, or scanning ops in the GP rule's order, leaves it unchanged; beam search is weak on fresh 200-op graphs (0.696 against 0.836).
- Beam then GA ties the GA winner; a three-way portfolio loses. Dropped.

## What follows from it

- The method to carry forward stays **GA with random keys + random window**. The sum tie-break and the GP-rule seed are cheap and point the right way, but they are small gains.
- Two directions remain open:
  - GOMEA with interleaved multistart population sizing.
  - Linkage from lifetime overlap among unordered ops (design doc §10, hypothesis 3).
- Tighter budgets (100 per op), or time-to-target, separate methods better than 1000 per op does.

## Reproduce

Git Bash, from the project folder. Needs g++ (WinLibs, as `build.ps1`) and Python 3 (standard library only).

```sh
.\build.ps1 ; ./peakmem.exe selftest                     # the thesis solver (PowerShell for build.ps1)
sh studies/permutations/run.sh build && sh studies/permutations/run.sh selftest
sh studies/permutations/run.sh screen                   # 6 min on 8 threads
sh studies/permutations/run.sh confirm                  # 9 min
sh studies/confirm-winner/run.sh build                  # then: graphs, primary, s1, s2, s3, analyse (22 min)
sh studies/gomea-budget/run.sh build && sh studies/gomea-budget/run.sh run && sh studies/gomea-budget/run.sh analyse   # 17 min
sh studies/gp-beam/run.sh build && sh studies/gp-beam/run.sh run && sh studies/gp-beam/run.sh analyse                  # 7 min
```

All runs are deterministic: seeds come from names, and every study prints the master seed of its graphs.

## Branches

| Branch | What it adds |
|---|---|
| `main` | The thesis code, experiments E0–E8 and the earlier follow-up studies |
| `feat/evidence-viewer` | A rebuilt Evidence view in the lab |
| `gp-rules` | The GP-rules study (merged here) |
| `permutations` | The screen alone (local only, not pushed; merged here) |
| **`followup-studies`** | **This branch: `main` + `gp-rules` + `permutations` + three follow-up studies** |

## Status and limits

- **Not merged into `main`.** This root README is branch-specific; merging into `main` will conflict on `README.md`.
- **Small samples.** The screen and studies B and C use 6–8 graphs and 3 seeds and are exploratory. Only `confirm-winner` and `gp-rules` are pre-registered.
- **Graphs.** All synthetic or built from papers; the memory model is the simulated live peak (arenas are 7–12 % larger).
- The thesis design, earlier results and references are in [`docs/experiment-design.md`](docs/experiment-design.md); §11 lists these studies.
