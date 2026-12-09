<h1 align="center">Evolved priority rules for peak-memory operator ordering</h1>

<p align="center">
  <b>Branch <code>gp-rules</code></b> · a pre-registered study for the master's thesis<br>
  <i>Evolutionary algorithms for operator ordering to reduce peak memory usage</i>
</p>

<p align="center">
  <img alt="C++20" src="https://img.shields.io/badge/harness-C%2B%2B20%20%2B%20OpenMP-00599C">
  <img alt="Python stdlib" src="https://img.shields.io/badge/analysis-Python%203%20stdlib-3776AB">
  <img alt="Pre-registered" src="https://img.shields.io/badge/protocol-pre--registered%20%C3%97%202-2ea44f">
  <img alt="Fresh test sets" src="https://img.shields.io/badge/test%20graphs-fresh%2C%20never%20trained%20on-8250df">
</p>

> **One rule. One pass. No search.** Genetic programming learns a priority rule for a list scheduler on training graphs. The frozen rule then orders any new graph in microseconds, the way a compiler heuristic does, and lowers its peak memory below the best of five production heuristics.

<table align="center">
  <tr>
    <td align="center" width="25%"><h3>−4.7 %</h3>mean peak against the best of five production heuristics</td>
    <td align="center" width="25%"><h3>9 nodes</h3>a rule a person can read, built from 3 features</td>
    <td align="center" width="25%"><h3>25 µs</h3>per order at 100 operators; greedy_delta takes 18 µs</td>
    <td align="center" width="25%"><h3>2 × keep</h3>"beats the best of five", on two separate fresh test sets</td>
  </tr>
</table>
<p align="center"><sub>Test set 2: 180 graphs drawn after the rule was frozen. Sizes 50, 100 and 200 operators; size 200 never occurs in training.</sub></p>

## The rule

The scheduler runs, at every step, the ready operator `v` with the **least** priority:

```text
priority(v) = (OUT − FREE) / BLEVEL / max(BLEVEL, OUT)
```

| Feature | Meaning |
|---|---|
| `OUT` | size of the tensor `v` produces (÷ the graph's mean tensor size) |
| `FREE` | input memory released when `v` runs, because `v` is the last reader |
| `BLEVEL` | longest path from `v` to a graph output (÷ the longest path in the graph) |

**How to read it.**
- `OUT − FREE` is the net memory change of running `v`. Ranked alone, it is the production heuristic greedy_delta.
- For most ops `OUT ≥ BLEVEL`, and the rule reads **(1 − FREE/OUT) / BLEVEL**: the *relative* memory change, divided by the length of the path still ahead.
  - Ops that free memory go first, and they go sooner the closer they are to an output.
  - Ops that grow memory wait. Among them, those with a long chain still ahead go first.
- Division is protected (`x / 0 = 1`).

**How it was chosen.**
- It is one of 30 GP runs with a price of 0.001 per node, picked on validation graphs before any test graph existed.
- All 30 runs use `FREE` and `BLEVEL`. None of the five production heuristics uses `BLEVEL`; that structural signal is the main finding of the study.

## Results

<p align="center">
  <img src="studies/gp-rules/fig/headline.svg" width="880" alt="Bar chart of mean peak memory saved against the best of five production heuristics on 180 fresh graphs: greedy_delta −4.5 %, rs10 +2.2 %, GPP (9 nodes) +4.7 %, GP (113 nodes) +5.0 %, best of six +6.6 %">
</p>

| Rule | Nodes | Mean peak vs best of five | Headroom closed, H [95 % CI] | Graphs better / tied / worse |
|---|---:|---:|---:|---:|
| greedy_delta (production) | 3 | +4.5 % | −0.440 [−0.601, −0.304] | 0 / 109 / 71 |
| rs10 (random search, readable) | 5 | −2.2 % | −0.087 [−0.299, +0.086] | 100 / 25 / 55 |
| **GPP (GP + parsimony)** | **9** | **−4.7 %** | **+0.184 [+0.064, +0.299]** | **112 / 27 / 41** |
| GP (plain, study 1) | 113 | −5.0 % | +0.198 [+0.081, +0.311] | 121 / 25 / 34 |
| Best of six (five + GPP) | — | −6.6 % | +0.403 | 112 / 68 / 0 |

- H is the share of the gap between the best of five and the optimum (or a certified lower bound) that a rule closes. 1 means optimal and below 0 means worse than the best of five.
- The optimum is exact on 144 of the 180 graphs.

**Primary hypotheses.** Each was fixed before its data existed. Holm correction within each study.

| Study | Hypothesis | Estimate [95 % CI] | Holm p | Verdict |
|---|---|---|---|---|
| 1 · test set 1 | P1: the evolved rule beats the best of five | H +0.249 [+0.115, +0.371] | 2.3 × 10⁻⁹ | **keep** |
| 1 · test set 1 | P2: evolution beats random search, same budget | ΔH +0.163 [−0.040, +0.408] | 0.008 | inconclusive |
| 2 · test set 2 | Q1: the 9-node rule beats the best of five | H +0.184 [+0.064, +0.299] | 6.3 × 10⁻⁷ | **keep** |
| 2 · test set 2 | Q2: the 9-node rule is within 1 % peak of the 113-node rule | −0.36 % [−1.70, +0.94] | 0.036 | inconclusive |

- Q2 is inconclusive because the interval reaches past the −1 % margin. On the same graphs the median difference is 0. On test set 1 the 9-node rule is ahead (−6.0 % against −5.7 %).
- The 113-node rule from study 1 holds up on the new test set: H +0.198 [+0.081, +0.311]. That replicates P1.

## Why a rule, and not a search

Every method on the main branch searches per graph: exact DP, beam search, GA, BRKGA, GOMEA, window LNS. Production compilers do not. PyTorch Inductor and XLA run a few fixed heuristic orders and keep the one with the lowest estimated peak, because a compile step cannot afford a search. A better *heuristic* is the change a compiler can actually adopt.

Genetic-programming hyper-heuristics evolve such heuristics as priority rules. They are established for job-shop and project scheduling (Branke, Nguyen, Zhang and Mei; Đurasević and Jakobović; at PWr, Myszkowski and co-authors for multi-skill RCPSP in 2026). A web search found no GP-evolved rule for **peak-memory** operator ordering (see [`RESEARCH.md`](studies/gp-rules/RESEARCH.md)). The closest work learns makespan rules (MoSAIC) or hand-designs memory keys (Lamprou et al.).

## How it works

```mermaid
flowchart LR
    T["Training<br/>90 graphs<br/>5 families · n 50, 100"] --> E["Evolve<br/>30 GP runs<br/>500 × 50 gens"]
    E --> S["Simplify<br/>never worse<br/>on training"]
    S --> V["Choose one<br/>on 60 validation<br/>graphs"]
    V --> F[("Freeze<br/>git commit")]
    F --> X["Fresh test set<br/>180 graphs · n 50–200<br/>+ 3 real networks"]
    X --> A["Exact Wilcoxon<br/>bootstrap · Holm<br/>keep / drop rule"]
```

1. **The scheduler.** At each step, run the ready operator with the least priority. The rule computes that priority from 12 features of the operator: its output size, the memory it frees, the longest path to an output, and so on ([full list](studies/gp-rules/README.md#rule-language)).
2. **The learner.** Tree GP with Koza-style settings, scored by the mean peak relative to the best of five production heuristics on the training graphs.
   - *Study 1* used plain GP.
   - *Study 2* adds a price per node (parsimony pressure, α = 0.001) and a simplification step, so the winning rule stays readable.
3. **The control.** Random search over the same rule language with the same 24,951 evaluations per run. It separates what evolution adds from what the features alone give.
4. **The protocol.**
   - Each study was pre-registered before its runs.
   - Rules were frozen in a commit before any test graph existed.
   - Each test set is fresh, and size 200 never occurs in training.
   - Scores are measured against exact optima or certified lower bounds.

## The price of readability

<p align="center">
  <img src="studies/gp-rules/fig/tradeoff.svg" width="880" alt="Scatter of rule size (log scale) against mean test peak relative to the best of five, for all 90 run-bests, coloured by the size price alpha; the chosen 9-node rule scores 0.953 and the chosen 113-node rule 0.950">
</p>

| Size price α | Runs | Nodes, median [range] | Test peak / best of five, median [best, worst] |
|---|---:|---|---|
| 0 (plain GP, study 1) | 30 | 70 [25, 155] | 0.962 [0.937, 0.993] |
| 0.0001 | 10 | 29 [23, 45] | 0.972 [0.945, 1.000] |
| 0.0003 | 10 | 22 [9, 29] | 0.970 [0.947, 1.003] |
| **0.001 (confirmatory)** | **30** | **9 [5, 17]** | **0.971 [0.950, 0.995]** |
| 0.003 | 10 | 5 [3, 9] | 0.979 [0.958, 1.015] |

- A price of 0.001 per node cuts the median rule from 70 nodes to 9. The median run loses about one point of peak.
- The rules picked on validation are 0.36 points apart.
- Simplification alone cannot do this: it takes the 113-node rule only to 65 nodes.
- At α = 0.003 the rules collapse to 3–5 nodes and lose the gain.
- With parsimony, GP beats the readable rule that random search found (rs10) by 2.5 points of peak [+1.5, +3.6]. Without parsimony, the evolution-vs-random-search contrast stayed inconclusive (P2).

## What this branch adds to the thesis

| Part | Where | Purpose |
|---|---|---|
| GP hyper-heuristic harness | [`gp.cpp`](studies/gp-rules/gp.cpp) | Rule language, list scheduler, GP, random-search control, parsimony, simplifier, test runner, self-test |
| Two pre-registrations | [`PREREGISTRATION.md`](studies/gp-rules/PREREGISTRATION.md), [`PREREGISTRATION-parsimony.md`](studies/gp-rules/PREREGISTRATION-parsimony.md) | Hypotheses, settings and decision rules, fixed before the data |
| Two fresh test sets | `res/test/`, `res/parsimony/test2/` | 180 selected graphs each, at n = 50, 100 and 200, plus GoogLeNet, DARTS and RandWire-WS |
| Statistics | [`analyse.py`](studies/gp-rules/analyse.py) | Exact Wilcoxon signed-rank (Pratt), percentile bootstrap, Hodges–Lehmann, Holm, superiority and non-inferiority verdicts |
| Results | [`RESULTS.md`](studies/gp-rules/RESULTS.md) | Both studies: confirmatory contrasts, exploratory tables, limits |
| Background | [`RESEARCH.md`](studies/gp-rules/RESEARCH.md) | Evolutionary computation at PWr, the novelty check, sources |
| Figures | [`figures.py`](studies/gp-rules/figures.py) → `studies/gp-rules/fig/` | The two charts on this page, drawn from the result files |

Everything else in the repository (`src/`, `results/`, `lab/`, `guide/`, the other studies) is the thesis code from `main`, unchanged on this branch.

## Rigour

Each step was committed before the next one could see its data, so the order can be checked in `git log`:

| Commit | Step |
|---|---|
| `13337fc` | Study 1 pre-registered: harness, analysis, hypotheses, decision rule |
| `c737954` | 30 GP + 30 random-search runs; rule chosen on validation and frozen |
| `26ca7da` | Test set 1 generated and scored |
| `dc67367` | Study 2 pre-registered: parsimony addendum, pilot disclosed |
| `b8d526e` | Parsimony runs; 9-node rule chosen on validation and frozen |
| next commit | Test set 2 generated and scored; results, figures, READMEs |

- **Fresh data.** No test graph shares a hash with the thesis experiments, the training set, the validation set or the earlier test set.
- **Every order checked.** Every order is checked for legality, re-simulated, and checked to be no lower than the certified bound or the exact optimum.
- **Determinism.** Test set 1 was regenerated during study 2 and gave the same graphs and the same peaks.
- **Statistics.**
  - One-sided exact Wilcoxon signed-rank test (Pratt zeros).
  - 95 % percentile bootstrap, 10,000 replicates.
  - Holm correction.
  - A pre-stated keep / drop / inconclusive rule with a minimum effect of interest.
  - Exploratory results are reported as effect sizes only.

## Reproduce

Git Bash, from the repository root. Needs g++ (WinLibs, as `build.ps1`) and Python 3, with no packages.

```sh
sh studies/gp-rules/run.sh build && sh studies/gp-rules/run.sh selftest
sh studies/gp-rules/run.sh par-evolve    # study 2: 60 GP runs, about 15 min on 8 threads
sh studies/gp-rules/run.sh par-simplify
sh studies/gp-rules/run.sh par-select    # writes the frozen rules
sh studies/gp-rules/run.sh par-test      # fresh test set 2, seconds
sh studies/gp-rules/run.sh par-analyse   # prints the analysis; writes res/parsimony/summary.txt
```

Study 1 and every phase are listed in the [technical guide](studies/gp-rules/README.md#phases-runsh). Runs are deterministic: seeds come from names, and threads only share the work inside one generation.

## Limits

- **Use the rule as a sixth candidate, not a replacement.** On the 38 test graphs where the best of five is already optimal, the 9-node rule alone is worse on 12 (32 %). The best of six is never worse, by construction.
- **Q2 is open.** The data cannot yet say whether the 9-node rule stays within 1 % of the 113-node rule.
- **One real network loses its gain.** On RandWire-WS the 113-node rule lowers the peak from 3,824 to 3,585 KiB, but the 9-node rule stays at 3,824. GoogLeNet and DARTS are already optimal for every method.
- **Graphs.**
  - The graphs are abstract and synthetic, from the same five families as training. Families were not held out.
  - Only size 200 and the real networks are out of distribution.
  - The real networks are layer-level graphs built from the papers, not framework exports.
- **Novelty.** The claim rests on a web search; Scopus and DBLP checks are still due.

Full discussion: [`RESULTS.md`](studies/gp-rules/RESULTS.md).

## Repository map

| Path | What |
|---|---|
| `studies/gp-rules/` | **This branch's study**: harness, protocol, data, analysis, figures |
| `src/` | `peakmem`: exact DP, certified lower bounds, heuristics, beam, GA / BRKGA / GOMEA, window LNS (read-only here) |
| `graphs/` | Benchmark graphs, including the three real networks used above |
| `results/` | Experiments E0–E8 of the main thesis, pinned by `results/SHA256SUMS` |
| `docs/experiment-design.md` | Thesis questions and protocol; the study is logged in §11 |
| `lab/`, `guide/`, `studies/*` | Interactive lab, thesis figures and the earlier follow-up studies, as on `main` |

## References

- J. R. Koza, *Genetic Programming*, MIT Press, 1992. Tree GP, ramped half-and-half, parsimony.
- B.-T. Zhang and H. Mühlenbein, "Balancing accuracy and parsimony in genetic programming", *Evolutionary Computation* 3(1), 1995.
- S. Luke and L. Panait, "Lexicographic parsimony pressure", GECCO 2002.
- M. Stephenson, S. Amarasinghe, M. Martin and U.-M. O'Reilly, "Meta optimization: improving compiler heuristics with machine learning", PLDI 2003.
- J. Branke, S. Nguyen, C. Pickardt and M. Zhang, "Automated design of production scheduling heuristics: a review", *IEEE TEVC* 20(1), 2016.
- M. Đurasević and D. Jakobović, ensembles of GP-evolved dispatching rules, 2019 (GP Bibliography entry `Durasevic2019`).
- K. Paliszek-Sałada, P. B. Myszkowski, M. Đurasević and K. Gmyrek, BNTGP: a GP hyper-heuristic for multi-objective MS-RCPSP, PPSN 2026.
- Lamprou et al., "Memory-aware scheduling of large task graphs", arXiv 2611.36304, 2026.
- R. Poli and N. F. McPhee, "Parsimony pressure made easy", GECCO 2008.
- MoSAIC: learned DAG list-scheduling rules, arXiv 2610.15205.
