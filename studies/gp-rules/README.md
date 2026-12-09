# `studies/gp-rules` — technical guide

The harness, protocol, data and analysis behind the GP rules study. For the story and the headline results, start at the [branch README](../../README.md). This page is the reference for anyone who wants to check, rerun or extend the study.

**Contents:** [Documents](#documents) · [Audit trail](#audit-trail) · [Rule language](#rule-language) · [Harness](#harness-gpexe) · [Phases](#phases-runsh) · [Data dictionary](#data-dictionary) · [Checks](#checks-and-determinism) · [Extending](#extending)

## Documents

| Document | What it holds | Fixed |
|---|---|---|
| [`PREREGISTRATION.md`](PREREGISTRATION.md) | Study 1: rule language, GP settings, graph sets, contrasts P1 and P2, decision rule | Before any run or test graph |
| [`PREREGISTRATION-parsimony.md`](PREREGISTRATION-parsimony.md) | Study 2: size penalty, simplification, test set 2, contrasts Q1 and Q2 | Before the parsimony runs and before test set 2 |
| [`RESULTS.md`](RESULTS.md) | Results of both studies, limits, next steps | After the tests |
| [`RESEARCH.md`](RESEARCH.md) | What PWr staff publish in this area, the novelty check, sources | 2026-12-09 |
| [`res/summary.txt`](res/summary.txt), [`res/parsimony/summary.txt`](res/parsimony/summary.txt) | The analysis printouts. Every number in `RESULTS.md` comes from them | Written by `analyse.py` |

## Audit trail

Each step was committed before the next one could see its data, so the order can be checked in `git log`.

| Commit | Step |
|---|---|
| `13337fc` | Study 1 pre-registered (harness, analysis, protocol). No test graph exists |
| `c737954` | 30 GP + 30 random-search runs; rules chosen on validation and frozen in `res/rules.txt` |
| `26ca7da` | Test set 1 generated and scored; results |
| `dc67367` | Study 2 pre-registered (parsimony addendum, harness changes, disclosed pilot) |
| `b8d526e` | Parsimony runs; rule chosen on validation and frozen in `res/parsimony/rules.txt` |
| next commit | Test set 2 generated and scored; results, READMEs and figures |

## Rule language

A rule maps the features of one ready operator `v` to a number. The list scheduler runs the ready op with the **least** number, then updates the state.

- Ties: priorities within a relative 1e-9 go to the smaller output, then the lower id, as in `order_greedy`. A non-finite priority ranks last.
- Because of that tie rule, the rule `OUT` is exactly `greedy_small` and `OUT − FREE` is exactly `greedy_delta`. The self-test checks this order for order on 186 graphs.

| Terminal | Meaning for ready op `v` | Unit |
|---|---|---|
| `OUT` | output size of `v` | ÷ mean op size |
| `FREE` | input memory freed when `v` runs (`v` is the last consumer) | ÷ mean op size |
| `IN` | all input sizes of `v` | ÷ mean op size |
| `CREDIT` | Σ size(u) / consumers of u still to run, over inputs u | ÷ mean op size |
| `NSUCC` | number of consumers of `v` | count |
| `UNLOCK` | consumers that become ready when `v` runs | count |
| `SUCCOUT` | output sizes of `v`'s consumers | ÷ mean op size |
| `BLEVEL` | longest path from `v` to an output | ÷ longest path |
| `TLEVEL` | longest path from an input to `v` | ÷ longest path |
| `CUR` | memory held now | ÷ mean op size |
| `PEAK` | peak so far | ÷ mean op size |
| `READY` | number of ready ops | count |
| constant | ephemeral random constant in [−1, 1) | — |

- Functions: `+ − × ÷ min max`. Division is protected: |b| < 1e-9 gives 1.
- `CUR`, `PEAK` and `READY` are the same for every ready op at a given step. Alone they cannot change the order; they matter only inside products, quotients, min and max.
- Size terminals are divided by the graph's mean op size, so one rule works on abstract sizes and on KiB.

## Harness (`gp.exe`)

One C++20 translation unit, [`gp.cpp`](gp.cpp), over the project headers in `src/` (read-only).

| Command | What it does |
|---|---|
| `gp selftest` | Scheduler equivalences, operators, prefix round trip, simplifier, parsimony path, determinism, training-graph hash |
| `gp sets <dir>` | Writes the training and validation manifests |
| `gp evolve <gp\|rs> <run0> <count> <dir> [pop] [gens]` | Plain GP, or the random-search control with the same evaluation count |
| `gp evolve gpp <run0> <count> <dir> <pop> <gens> <alpha>` | GP with the size penalty α; each run-best is simplified before validation |
| `gp simplify <rules.txt> <label> <out.txt>` | Simplifies one rule on the training set. The result is never larger and never worse there |
| `gp test <rules.txt> <dir> [master tag]` | Generates a test set (default: set 1, master 20261209, tags `g`) and scores every heuristic and every rule. Each order is checked for legality, re-simulated and checked against the bounds |
| `gp anchor <dir> <evals_per_op> <seeds>` | GA with random keys and a window, on the selected graphs of test set 1 (context only) |

## Phases (`run.sh`)

Git Bash, from anywhere. Needs g++ (WinLibs, as `build.ps1`) and Python 3; [`analyse.py`](analyse.py) and [`figures.py`](figures.py) use only the standard library.

```sh
sh studies/gp-rules/run.sh build         # 13 s
sh studies/gp-rules/run.sh selftest
# study 1
sh studies/gp-rules/run.sh sets
sh studies/gp-rules/run.sh evolve        # 30 GP + 30 RS runs, about 32 min on 8 threads
sh studies/gp-rules/run.sh select        # writes res/rules.txt (commit before test)
sh studies/gp-rules/run.sh test          # test set 1, 12 s
sh studies/gp-rules/run.sh anchor        # 29 s
sh studies/gp-rules/run.sh analyse       # res/summary.txt
# study 2: parsimony
sh studies/gp-rules/run.sh par-evolve    # 30 runs at alpha 0.001 + 3 x 10 sweep runs
sh studies/gp-rules/run.sh par-simplify  # GP simplified only (GPs)
sh studies/gp-rules/run.sh par-select    # writes res/parsimony/rules.txt (commit before par-test)
sh studies/gp-rules/run.sh par-test      # test set 2 (fresh) and test set 1 regenerated
sh studies/gp-rules/run.sh par-analyse   # res/parsimony/summary.txt, tradeoff.csv
python studies/gp-rules/figures.py       # fig/headline.svg, fig/tradeoff.svg
```

Every phase appends its output and wall time to `res/log.txt`.

## Data dictionary

| File | Columns | Notes |
|---|---|---|
| `res/evolve/train_graphs.csv`, `val_graphs.csv` | `instance_id, n, edges, gen_seed, graph_hash, ref, lb_trap, greedy_delta, stock` | 90 training graphs (master 1, tags u00–u02) and 60 validation graphs (master 20261208, v00–v01) |
| `res/evolve/runs_{gp,rs}_00_29.csv` | `kind, run, seed, pop, gens, evals, train_fit, val_fit, size, depth, time_s, rule, infix` | One run-best per row. Fitness = mean peak / ref, lower is better |
| `res/evolve/curve_*.csv` | `kind, run, step, best_train_fit, mean_size` | GP: one row per generation. RS: one row per batch of 256 rules |
| `res/parsimony/evolve/runs_gpp_a{α}_*.csv` | `…, alpha, …, raw_train_fit, raw_size, …, raw_rule` | `rule`, `size`, `train_fit` and `val_fit` are after simplification; the `raw_` columns are before |
| `res/rules.txt`, `res/parsimony/rules.txt` | `label prefix-rule` per line; `#` lines are comments | The frozen rules. Prefix notation, e.g. `SUB OUT FREE` |
| `res/parsimony/gp_simplified.txt` | as above | `GPs`: the 113-node GP rule after simplification only |
| `res/test/`, `res/parsimony/test{1,2}/test_graphs.csv` | `instance_id, cell, family, n, dist, edges, gen_seed, graph_hash, ref, lb_trap, opt, low, low_exact, selected, dp_states` | Every candidate. `selected = 1`: has headroom and counts in the contrasts. `low` = optimum if `low_exact`, else `lb_trap` |
| `…/test_peaks.csv` | `instance_id, method, peak, us` | Every heuristic and every rule on every graph, with the time per order |
| `res/test/anchor_*.csv` | `instance_id, method, evals_per_op, seed, peak, time_s` | GA anchor, 3 seeds per graph |
| `res/parsimony/tradeoff.csv` | `alpha, run, label, size, val_fit, test_peak_ratio, test_H` | Every run-best of every α on test set 2 (α = 0 is the plain GP) |

- The `rule` column (prefix) is the exact rule. The `infix` column is for reading. Before the parsimony commit the printer wrote `a / (b * c)` as `a / b * c`, so trust the prefix in `res/evolve/`.
- `res/pilot*/` holds the disclosed pilots (training and validation only).

## Checks and determinism

- **Seeds come from names**, e.g. `hash_mix(hash_mix(0x6770, hash_str("gpp")), run)`. OpenMP only spreads the fitness evaluations of one generation, so every run is reproducible. The parsimony runs of all α share seeds (common random numbers).
- **Self-test:**
  - `OUT` ≡ greedy_small and `OUT − FREE` ≡ greedy_delta on 186 graphs.
  - Random rules give legal orders, and their peaks match the simulator.
  - The prefix round trip is exact.
  - With α = 0 the run is the plain GP.
  - The simplifier never grows a tree and never worsens training fitness, and it removes known redundancy.
  - The infix printer brackets a right-hand quotient.
- **At test time, every order** is checked for legality, re-simulated, and checked to be no lower than the certified bound and the optimum.
- **In the analysis:**
  - `delta` must equal greedy_delta on every graph.
  - `ref` must equal the best of five.
  - No test graph may share a hash with any earlier set.
  - Test set 1, regenerated, must give the same graphs and the same peaks for the old rules.
- **`results/` and `src/` are untouched** by this study.

## Extending

- **New terminal:** add it to `Term` / `TERM_NAME` in `gp.cpp` and fill `f[...]` in `rule_peak`. Add it to `TERMS` in `analyse.py`.
- **New study arm:** write a pre-registration addendum first and commit it before the runs. Use a fresh test master seed and a new tag letter, and add the earlier sets to the freshness check.
