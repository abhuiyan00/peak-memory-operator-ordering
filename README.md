<h1 align="center">Follow-up studies: which combination of techniques wins?</h1>

<p align="center">
  <b>Branch <code>followup-studies</code></b> · every search technique of the thesis combined, screened, sized and checked again on fresh graphs<br>
  <i>Evolutionary algorithms for operator ordering to reduce peak memory usage</i>
</p>

<p align="center">
  <img alt="C++20" src="https://img.shields.io/badge/solver-C%2B%2B20%20%2B%20OpenMP-00599C">
  <img alt="Studies" src="https://img.shields.io/badge/studies-7%20new%20%2B%20gp--rules%20merged-8250df">
  <img alt="Pre-registered" src="https://img.shields.io/badge/confirmations-2%20pre--registered-2ea44f">
</p>

> **One question: of all the techniques built so far, which combination orders a network's operations for the lowest peak memory?** Round 1 screened every combination of the techniques and tested the winner on fresh graphs: its gain was smaller than the screen suggested. Round 2 asked why GOMEA lost. The answer was population size, not linkage. Every claim that decides something was tested once more on fresh graphs, under a rule fixed before the runs. The progress log is [`PROGRESS.md`](PROGRESS.md).

<table align="center">
  <tr>
    <td align="center" width="25%"><h3>+0.135</h3>gain of GOMEA with population sizing (IMS) over a fixed population of 32; better on 20 of 20 fresh graphs: <b>keep</b></td>
    <td align="center" width="25%"><h3>+0.038</h3>gain of the GA restarted on stall over a fixed population at 1000 evals/op: <b>keep</b> (+0.068 at 10000/op)</td>
    <td align="center" width="25%"><h3>+0.040</h3>lead of the GA with restarts over the best sized GOMEA: <b>keep</b></td>
    <td align="center" width="25%"><h3>+0.007</h3>gain from linkage content (learned tree vs the same tree, labels permuted): below the 0.05 minimum effect, <b>drop</b></td>
  </tr>
</table>

![The headline contrast of every study on this branch: restarts help the GA, population sizing helps GOMEA, linkage content never did](docs/media/overview.svg)

Each row compares two methods on the same graphs. The dot is the mean difference in H, the line its 95 % interval, and a blue row's interval excludes 0. Bold rows were pre-registered and run on fresh graphs. The others are exploratory (6–8 graphs × 3 seeds). Built by [`studies/overview.py`](studies/overview.py) from each study's own results.

## What this branch holds

| Path | What it is | Kind |
|---|---|---|
| `studies/gp-rules/` | Merged from branch `gp-rules`: a GP-evolved list-scheduling rule, (OUT − FREE) / BLEVEL / max(BLEVEL, OUT) | pre-registered |
| [`studies/permutations/`](studies/permutations/README.md) | Round 1: every combination of the techniques, ranked best to worst | exploratory |
| [`studies/confirm-winner/`](studies/confirm-winner/RESULTS.md) | Round 1: the screen's winner against the E8 winner on fresh graphs, duplicate children charged | pre-registered |
| [`studies/gomea-budget/`](studies/gomea-budget/README.md) | Round 1: GOMEA at budgets that give it enough generations: does linkage matter? | exploratory |
| [`studies/gp-beam/`](studies/gp-beam/README.md) | Round 1: the GP rule and beam search combined on 200-op graphs | exploratory |
| [`studies/ims/`](studies/ims/README.md) | Round 2: population sizing (fixed sizes, restarts, interleaved multistart) for GOMEA and the GA | exploratory |
| [`studies/overlap-linkage/`](studies/overlap-linkage/README.md) | Round 2: linkage groups from lifetime overlap, each against size-matched random groups | exploratory |
| [`studies/confirm-ims-overlap/`](studies/confirm-ims-overlap/RESULTS.md) | Round 2: four claims of `ims` and `overlap-linkage` on fresh graphs, Holm-corrected | pre-registered |
| `src/ea.hpp` | New option `GaConfig.charge_dups` (off by default; earlier results are unchanged) | code |
| `studies/svgfig.py`, `studies/overview.py` | The figures in these READMEs, as SVG with a light and a dark theme (standard library only) | code |

All studies score an order by **H**, the share of the headroom between the best of five production heuristics and the certified lower bound that it closes (1 = proved optimal, 0 = no better than the heuristics).

## Round 1: which combination wins?

### 1. The screen (`studies/permutations/`)

303 configs on 8 fresh graphs beyond the exact wall (randomly wired with 100 and 200 ops, pumpkins with 200), 3 seeds, 100 evaluations per op; the top 30 again at 1000.

![Main effects of the screen: engine, fitness, window and seed](studies/permutations/fig/main_effects.svg)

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

![The screen winner against the E8 winner on 20 fresh graphs, with the exploratory secondaries](studies/confirm-winner/fig/contrasts.svg)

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

## Round 2: why did GOMEA lose?

### 5. Population sizing (`studies/ims/`)

6 graphs × 3 seeds at 1000 and 10000 evaluations per op. Fixed populations of 16–512, restart on stall, and interleaved multistart (IMS, Harik & Lobo 1999), for three GOMEA variants and the GA.

![Mean H by population scheme: GOMEA needs a large population, the GA a small one restarted](studies/ims/fig/sizes.svg)

- **Round 1's GOMEA was crippled by its population.** With 32 its learned tree converges and stops at H 0.646, at both budgets. At 256–512 it closes 0.81–0.85. IMS finds that size by itself at 10000/op (+0.210 over fixed 32), but not at 1000/op.
- **The GA prefers small populations and restarts.** Restarting a population of 32 on stall beats keeping it: +0.054 at 1000/op and +0.045 at 10000/op.
- **Even sized, GOMEA trails the GA with restarts** (−0.044).

### 6. Linkage from lifetime overlap (`studies/overlap-linkage/`)

Design doc §10, hypothesis 3: build GOMEA's linkage groups from which tensors are live at the same time. Nine sources, each against the same tree with op labels permuted, at populations of 32, 256 and IMS.

![Each linkage source against its size-matched random control at 10000 evaluations per op: no source beats its control](studies/overlap-linkage/fig/controls_10000.svg)

- **Linkage sits on unordered op pairs, and lifetime overlap among them barely tracks it** (Spearman ρ 0.02–0.08).
- **No source beats its random control.** At 10000/op 1 of 39 intervals excludes 0, about what chance gives. The 4 hits at 1000/op do not repeat at 10000/op.
- **Multi-op groups helped only early in the search.** At 1000/op and population 256 every tree, random ones included, beats single-op groups. At 10000/op single-op groups tie or win.
- **Hypothesis 3 is not supported.**

### 7. The confirmation (`studies/confirm-ims-overlap/`, pre-registered)

20 fresh graphs (randomly wired, n = 100 and 200) × 10 seeds. Four one-sided tests, Holm-adjusted, and the prediction stated before the runs: H1–H3 keep, H4 drop. All four came out as predicted.

| | Contrast | Difference [95 % interval] | W/T/L | Holm p | Verdict |
|---|---|---|---|---|---|
| H1 | GA: restart on stall − fixed 32, 1000/op | +0.038 [+0.020, +0.060] | 16/1/3 | 1.5e-04 | **keep** |
| H2 | GOMEA: IMS − fixed 32, 10000/op | +0.135 [+0.112, +0.160] | 20/0/0 | 3.8e-06 | **keep** |
| H3 | GA with restarts − best sized GOMEA, 10000/op | +0.040 [+0.025, +0.055] | 18/1/1 | 6.3e-05 | **keep** |
| H4 | GOMEA: learned tree − same tree, labels permuted | +0.007 [−0.001, +0.014] | 14/1/5 | 0.016 | **drop** |

![The four pre-registered tests and five exploratory secondaries on fresh graphs](studies/confirm-ims-overlap/fig/contrasts.svg)

- **H4 is a drop despite p = 0.016.** Its interval reaches below 0 and lies entirely below the 0.05 minimum effect.
- **The restart gain grows with the budget** (exploratory): 0 at 100/op, +0.038 at 1000, +0.068 at 10000. At 100/op on 200-op graphs restarts lose 8 of 10 graphs.
- **Plain restart beats IMS for the GA** on fresh graphs (−0.011 for IMS), and IMS takes 1.6–1.8× the time.
- **Once GOMEA is sized, single-op groups tie the learned tree** (+0.001). Neither the content nor the structure of the groups matters measurably.

## What follows from it

- **The method to carry forward:** GA with random keys + random exact window + sum tie-break + GP-rule seed, **restarted on stall** (population 32, 10 generations). Use the restart from 1000 evals/op upward. At 100/op keep one fixed population.
- **GOMEA's weak showing was population size, not linkage.** With IMS it gains 0.135, and linkage content then makes no measurable difference. It still trails the GA by 0.040 at equal evaluations.
- **Report results at more than one budget.** Several effects change size or sign between 100 and 10000 evaluations per op.
- **Open:**
  - The restart's stall limit (10 generations) was never tuned.
  - The GA with restarts takes 1.3–1.6× GOMEA's seconds per run at equal evaluations. A comparison at equal wall-clock time is still to do.

## Reproduce

Git Bash, from the project folder. Needs g++ (WinLibs, as `build.ps1`) and Python 3 (standard library only). Each study's `run.sh` takes one command at a time.

```sh
.\build.ps1 ; ./peakmem.exe selftest                     # the thesis solver (PowerShell for build.ps1)
sh studies/permutations/run.sh build && sh studies/permutations/run.sh selftest
sh studies/permutations/run.sh screen                   # 6 min on 8 threads
sh studies/permutations/run.sh confirm                  # 9 min
sh studies/confirm-winner/run.sh build                  # then: graphs, primary, s1, s2, s3, analyse (22 min)
sh studies/gomea-budget/run.sh build && sh studies/gomea-budget/run.sh run && sh studies/gomea-budget/run.sh analyse   # 17 min
sh studies/gp-beam/run.sh build && sh studies/gp-beam/run.sh run && sh studies/gp-beam/run.sh analyse                  # 7 min
sh studies/ims/run.sh build                             # then: selftest, run, analyse (4.7 h)
sh studies/overlap-linkage/run.sh build                 # then: selftest, mech, run, analyse (2 h)
sh studies/confirm-ims-overlap/run.sh build             # then: selftest, graphs, primary, secondary, analyse (2.9 h)
python studies/<study>/figures.py                       # each study's fig/*.svg
python studies/overview.py                              # docs/media/overview.svg
```

All runs are deterministic: seeds come from names, and every study prints the master seed of its graphs.

## Branches

| Branch | What it adds |
|---|---|
| `main` | The thesis code, experiments E0–E8 and the earlier follow-up studies |
| `feat/evidence-viewer` | A rebuilt Evidence view in the lab |
| `gp-rules` | The GP-rules study (merged here) |
| `permutations` | The screen alone (local only, not pushed; merged here) |
| **`followup-studies`** | **This branch: `main` + `gp-rules` + `permutations` + six follow-up studies in two rounds** |

## Status and limits

- **Not merged into `main`.** This root README is branch-specific; merging into `main` will conflict on `README.md`.
- **Small samples.** The screen, `gomea-budget`, `gp-beam`, `ims` and `overlap-linkage` use 6–8 graphs and 3 seeds and are exploratory. Only `gp-rules`, `confirm-winner` and `confirm-ims-overlap` are pre-registered.
- **Graphs.** All synthetic or built from papers; the memory model is the simulated live peak (arenas are 7–12 % larger). Both confirmations used randomly wired graphs only.
- The thesis design, earlier results and references are in [`docs/experiment-design.md`](docs/experiment-design.md); §11 lists these studies.
