# GP rules: evolved priority rules for peak-memory operator ordering

Genetic programming evolves the priority rule of a list scheduler on training graphs. The frozen rule then orders unseen graphs in **one pass**, with no search, the way a compiler heuristic does.

- Design, contrasts and decision rules: `PREREGISTRATION.md`, committed (13337fc) before the confirmatory runs and before any test graph existed.
- Background research on PWr and the novelty check: `RESEARCH.md`.
- Results: `RESULTS.md`. Raw numbers: `res/summary.txt`.

**Result.** On 180 fresh graphs, one frozen rule beats the best of five production heuristics:
- headroom closed +0.249 (95 % interval +0.115 to +0.371), mean peak −5.7 %, at 50–210 µs per graph → **keep**;
- against random search over the same rules with the same budget → **inconclusive**.

## Files

| File | What |
|---|---|
| `gp.cpp` | Harness, one translation unit over `src/` (read-only): rule language, list scheduler, GP, random-search control, graph sets, test and anchor runs, self-test |
| `analyse.py` | Rule selection (`select`), the confirmatory contrasts and the exploratory tables. Stdlib only |
| `run.sh` | The phases in order |
| `res/evolve/` | Run-bests and convergence curves of the 30 GP and 30 random-search runs; training and validation manifests |
| `res/rules.txt` | The frozen rules: GP and RS (chosen by validation), every run-best, and `delta` as a check |
| `res/test/` | Test-graph manifest (every candidate, with its selection flag), the peak of every method on every graph, and the GA anchor |
| `res/pilot*/` | The disclosed pilot (training and validation sets only) |

## Reproduce

Git Bash, from anywhere. Needs g++ (WinLibs, as `build.ps1`) and Python 3.

```
sh studies/gp-rules/run.sh build
sh studies/gp-rules/run.sh selftest   # rule OUT == greedy_small, OUT - FREE == greedy_delta on 186 graphs; operators, round trip, determinism
sh studies/gp-rules/run.sh sets
sh studies/gp-rules/run.sh evolve     # about 40 min on 8 threads
sh studies/gp-rules/run.sh select     # writes res/rules.txt
sh studies/gp-rules/run.sh test
sh studies/gp-rules/run.sh anchor
sh studies/gp-rules/run.sh analyse    # prints and writes res/summary.txt
```

Runs are deterministic: seeds come from names, and OpenMP only spreads the fitness evaluations of one generation.

## Caveats

- Abstract synthetic graphs, as in the pilot. The three real networks are layer-level graphs built from the papers, not framework exports (design doc, section 4).
- The test graphs are selected for headroom, as in leximax-confirm. Graphs where the best of five is already optimal are reported separately (do-no-harm check).
- When the DP does not finish, H is measured against the certified bound `lb_trap`, so it is a lower bound on the headroom closed.
- Novelty rests on a web search. Scopus / DBLP confirmation is still due (`RESEARCH.md`).
