# CP-SAT baseline for peak-memory operator ordering (study, 2026-12-06)

## Purpose

E8 left the randomly wired graphs beyond the exact wall 7–14 % above the certified bound `lb_trap`, and it was open
whether the bound or the search is weak there. Fomin, Koryabkin, Sheludko (arXiv 2610.23328, Oct 2026) report an exact
CP-SAT "cumulative" model that answers 91 of 94 peak-memory queries. This study builds such a model, checks it on graphs
with a known optimum, and runs it on the 27 synthetic E8 graphs with the certified bound and the best known order.

The paper's HTML (v1) does not give its model: it says only "an exact CP-SAT cumulative model with one worker and a
120 s limit", used to ask whether `OPT − 1` is feasible. The model below is our own.

## Model (`cpsat_peak.py`)

- `pos[v]` in `[#ancestors(v), n − 1 − #descendants(v)]`; `AllDifferent(pos)`; `pos[u] < pos[v]` for every edge.
- `end[v] = max(pos[w] : w consumes v)`; graph outputs end at `n − 1`.
- Tensor `v` = interval `[pos[v], end[v]]` (inclusive) with demand `s(v)`; `Cumulative(tensors) <= peak`; minimise `peak`.
  This is exactly the project's memory model (docs/experiment-design.md section 1): memory while a step runs = live
  tensors + the new output, inputs freed after their last consumer.
- `peak >= max(lb_trap, simple bound)`; with a hint order, `peak <= hint peak` and every `pos`, `end`, `peak` is hinted.
- The returned order is re-simulated in plain Python (legal permutation, recomputed peak equals the reported peak;
  the script asserts it).

## Setup and commands

Run from `studies/cpsat` (Git Bash on Windows; Python 3.13, Node 24, g++ from WinLibs on `PATH`):

```sh
python -m venv .venv && .venv/Scripts/python -m pip install -r requirements.txt       # ortools 9.15.6755
g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -o peakmem.exe ../../src/main.cpp
node export.mjs graphs <graph id>...            # e.g. randwire-n100-skewed-t03 -> graphs/<id>.txt (prints graph_hash)
sh make_hints.sh 1                              # peakmem solve on every graph -> orders/<id>.csv, solve_logs/<id>.txt
sh make_hints.sh 2 graphs/randwire-n1*.txt ...  # extra seed, keeps the better order (done for the 15 graphs listed in hints_log.txt)
.venv/Scripts/python run_study.py check         # -> export_check.csv
.venv/Scripts/python run_study.py validate      # 60 s, 3 workers, no hint       -> validation.csv
.venv/Scripts/python run_study.py main          # 120 s, 3 workers, hint + lb_trap -> e8_cpsat.csv, cpsat_orders/<id>.txt
.venv/Scripts/python run_study.py long <id>...  # 600 s                           -> e8_cpsat_long.csv
node xcheck.mjs e8_cpsat.csv e8_cpsat_long.csv  # re-simulate the CP-SAT orders with the lab's simulator
.venv/Scripts/python cpsat_peak.py graphs/<id>.txt --time 120 --workers 3 --hint orders/<id>.csv --lb <lb_trap> [--log]
```

Files: `export.mjs` (graph export), `cpsat_peak.py` (model, CLI), `run_study.py` (driver), `make_hints.sh` (hints),
`xcheck.mjs` (independent order check), `graphs/` (41 exported graphs), `orders/` (hint orders), `solve_logs/`
(peakmem output), `hints_log.txt` (seed-2 improvements), `cpsat_orders/` (CP-SAT orders; `.long.txt` from the 600 s
runs), CSVs below. `peakmem.exe` and `.venv/` are not committed.

## 1. Exporter check (`export_check.csv`)

All 41 exported graphs (27 synthetic E8 graphs, 14 validation graphs) match `results/instances.csv` in graph hash,
best heuristic `ref`, exact optimum (or `-1` where the DP stops at 500,000 done sets) and `lb_trap`, as reported by
`peakmem solve`. The E8 graphs are ordinary test instances of the 936-graph manifest (`src/exp_search.hpp` picks them
from `c.inst`), so the lab's port of the generators rebuilds them; no special E8 builder was needed.

## 2. Validation on graphs with a known optimum (`validation.csv`)

60 s, 3 workers, no hint, `lb_trap` as objective floor. 11 of the 14 have `lb_trap < opt`, so CP-SAT must prove the gap.

| graph | n | DP done sets | opt | lb_trap | CP-SAT status | peak | bound | time (s) |
|---|---|---|---|---|---|---|---|---|
| randwire-n50-uniform-t02 | 50 | 493,372 | 93 | 88 | FEASIBLE | 93 | 88 | 60.0 |
| randwire-n50-skewed-t05 | 50 | 180,736 | 442 | 429 | OPTIMAL | 442 | 442 | 33.2 |
| randwire-n50-shapes-t08 | 50 | 243,413 | 1232 | 1168 | FEASIBLE | 1232 | 1168 | 60.0 |
| randwire-n50-skewed-t01 | 50 | 7,625 | 474 | 474 | OPTIMAL | 474 | 474 | 1.0 |
| layered-n100-skewed-t05 | 100 | 2,828 | 182 | 170 | OPTIMAL | 182 | 182 | 5.0 |
| layered-n100-uniform-t05 | 100 | 2,181 | 31 | 29 | OPTIMAL | 31 | 31 | 6.1 |
| layered-n200-shapes-t07 | 200 | 7,204 | 704 | 640 | OPTIMAL | 704 | 704 | 16.8 |
| layered-n200-uniform-t00 | 200 | 5,668 | 41 | 39 | OPTIMAL | 41 | 41 | 31.8 |
| pumpkin-n100-shapes-t05 | 100 | 349,205 | 328 | 320 | FEASIBLE | 328 | 320 | 60.1 |
| pumpkin-n100-uniform-t05 | 100 | 415,739 | 26 | 26 | OPTIMAL | 26 | 26 | 13.0 |
| cells3-n100-skewed-t01 | 100 | 11,330 | 154 | 152 | OPTIMAL | 154 | 154 | 9.5 |
| cells3-n200-uniform-t07 | 200 | 7,187 | 38 | 34 | OPTIMAL | 38 | 38 | 31.0 |
| cells3-n200-shapes-t02 | 200 | 8,692 | 704 | 640 | OPTIMAL | 704 | 704 | 20.1 |
| cells3-n50-shapes-t02 | 50 | 24,869 | 448 | 448 | OPTIMAL | 448 | 448 | 1.9 |

- CP-SAT finds the optimum on 14/14 and never reports a value below it (the model is right).
- It proves optimality on 11/14. All 3 failures have `lb_trap < opt` and a large DP (243k–493k done sets). There the
  CP-SAT bound stays at `lb_trap` for the whole 60 s: it never proved anything above the certified bound.
- Where the DP needs few done sets (layered, cells3: 2k–11k) CP-SAT proves gaps of up to 10 % (640 → 704) in 5–32 s,
  even at 200 ops. Of the 4 graphs with 180k+ done sets and `lb_trap < opt` (randwire-n50, pumpkin-n100) it proves 1.
  CP-SAT difficulty follows the DP's done-set count, not the op count. The DP solves all 14 (it is the source of `opt`).

## 3. Main run: the 27 synthetic E8 graphs (`e8_cpsat.csv`)

120 s, 3 workers, `lb_trap` as objective floor, hint = best order of `peakmem solve` (4-method portfolio, 100,000
evaluations per op and method, seed 1; seed 2 on the 15 graphs where seed 1 stayed above the E8 best). The real-network
rows are skipped: the DP already solves them exactly. "E8 best" = the lowest peak any of the 5 E8 methods found in any
of its 5 runs. Gaps are relative to the bound (`lb_trap`, since CP-SAT never raised it).

| graph | lb_trap | E8 best (method) | hint | CP-SAT status | peak | bound | E8 gap | CP-SAT gap | time (s) |
|---|---|---|---|---|---|---|---|---|---|
| randwire-n100-uniform-t00 | 151 | 165 (ga_keys_p32_rndwin10) | 180 | FEASIBLE | 173 | 151 | 9.3 % | 14.6 % | 120 |
| randwire-n100-uniform-t01 | 146 | 148 (lns_only_rndwin10) | 149 | FEASIBLE | 148 | 146 | 1.4 % | 1.4 % | 120 |
| randwire-n100-uniform-t02 | 141 | 143 (lns_only_rndwin10) | 143 | FEASIBLE | 143 | 141 | 1.4 % | 1.4 % | 120 |
| randwire-n100-uniform-t03 | 173 | 188 (beam_search) | 188 | FEASIBLE | 188 | 173 | 8.7 % | 8.7 % | 120 |
| randwire-n100-uniform-t04 | 172 | 185 (beam_search) | 185 | FEASIBLE | 184 **new best** | 172 | 7.6 % | 7.0 % | 120 |
| randwire-n100-skewed-t00 | 511 | 543 (lns_only_rndwin10) | 543 | FEASIBLE | 543 | 511 | 6.3 % | 6.3 % | 120 |
| randwire-n100-skewed-t01 | 568 | 568 (beam_search) | 568 | OPTIMAL | 568 | 568 | 0.0 % | 0.0 % | 4 |
| randwire-n100-skewed-t02 | 364 | 371 (ga_keys_p32_rndwin10) | 373 | FEASIBLE | 373 | 364 | 1.9 % | 2.5 % | 120 |
| randwire-n100-skewed-t03 | 729 | 743 (beam_search) | 743 | FEASIBLE | 735 **new best** | 729 | 1.9 % | 0.8 % | 120 |
| randwire-n100-skewed-t04 | 485 | 503 (ga_keys_p32_rndwin10) | 522 | FEASIBLE | 522 | 485 | 3.7 % | 7.6 % | 120 |
| randwire-n100-shapes-t00 | 1752 | 1784 (ga_keys_p32_rndwin10) | 1800 | FEASIBLE | 1800 | 1752 | 1.8 % | 2.7 % | 120 |
| randwire-n100-shapes-t01 | 1824 | 1864 (brkga_p32) | 1920 | FEASIBLE | 1872 | 1824 | 2.2 % | 2.6 % | 120 |
| randwire-n100-shapes-t02 | 1656 | 1760 (ga_keys_p32_rndwin10) | 1888 | FEASIBLE | 1800 | 1656 | 6.3 % | 8.7 % | 120 |
| randwire-n100-shapes-t03 | 2088 | 2112 (ga_keys_p32_rndwin10) | 2280 | FEASIBLE | 2184 | 2088 | 1.1 % | 4.6 % | 120 |
| randwire-n100-shapes-t04 | 1688 | 1696 (ga_keys_p32_rndwin10) | 1744 | FEASIBLE | 1744 | 1688 | 0.5 % | 3.3 % | 120 |
| randwire-n200-uniform-t00 | 281 | 308 (ga_keys_p32_rndwin10) | 343 | FEASIBLE | 341 | 281 | 9.6 % | 21.4 % | 120 |
| randwire-n200-uniform-t01 | 299 | 316 (ga_keys_p32_rndwin10) | 339 | FEASIBLE | 329 | 299 | 5.7 % | 10.0 % | 120 |
| randwire-n200-skewed-t00 | 782 | 864 (ga_keys_p32_rndwin10) | 893 | FEASIBLE | 893 | 782 | 10.5 % | 14.2 % | 120 |
| randwire-n200-skewed-t01 | 848 | 924 (ga_keys_p32_rndwin10) | 961 | FEASIBLE | 956 | 848 | 9.0 % | 12.7 % | 120 |
| randwire-n200-shapes-t00 | 3504 | 4232 (ga_keys_p32_rndwin10) | 4328 | FEASIBLE | 4328 | 3504 | 20.8 % | 23.5 % | 120 |
| randwire-n200-shapes-t01 | 3320 | 3608 (ga_keys_p32_rndwin10) | 3712 | FEASIBLE | 3640 | 3320 | 8.7 % | 9.6 % | 120 |
| pumpkin-n200-uniform-t00 | 26 | 26 (beam_search) | 26 | OPTIMAL | 26 | 26 | 0.0 % | 0.0 % | 12 |
| pumpkin-n200-uniform-t01 | 23 | 23 (beam_search) | 23 | OPTIMAL | 23 | 23 | 0.0 % | 0.0 % | 42 |
| pumpkin-n200-skewed-t00 | 138 | 138 (beam_search) | 138 | OPTIMAL | 138 | 138 | 0.0 % | 0.0 % | 12 |
| pumpkin-n200-skewed-t01 | 131 | 131 (beam_search) | 131 | OPTIMAL | 131 | 131 | 0.0 % | 0.0 % | 9 |
| pumpkin-n200-shapes-t00 | 384 | 392 (beam_search) | 392 | FEASIBLE | 392 | 384 | 2.1 % | 2.1 % | 120 |
| pumpkin-n200-shapes-t01 | 320 | 328 (beam_search) | 328 | FEASIBLE | 328 | 320 | 2.5 % | 2.5 % | 120 |

- **Proved optimal: 5 of 27**, and all 5 only because the hint already sat on `lb_trap` (E8 had certified them too).
  CP-SAT proved nothing new: its bound stayed at `lb_trap` on 27/27 graphs.
- **Peaks**: better than every E8 method on 2 graphs (randwire-n100-uniform-t04: 185 → 184; randwire-n100-skewed-t03:
  743 → 735, gap to the bound 1.9 % → 0.8 %), equal on 11, worse on 14. CP-SAT improved its own hint on 11 graphs,
  but where the hint started above the E8 best it caught up only once (n100-uniform-t01).
- Median gap to `lb_trap` of the best E8 peak: 1.9 % (randwire n100), 9.3 % (n200), 0 % (pumpkin n200). The 7–14 % in
  docs/experiment-design.md are medians per method; the best of all methods and runs is closer.
- All 27 CP-SAT orders were re-simulated twice: by `cpsat_peak.py` (assert) and by the lab's simulator (`xcheck.mjs`).

## 4. Longer runs: 600 s on the largest remaining gaps (`e8_cpsat_long.csv`)

Same setup and hint, 600 s. One graph per size with the largest CP-SAT gap after 120 s.

| graph | lb_trap | E8 best | hint | 120 s: peak / bound | 600 s: status | peak | bound |
|---|---|---|---|---|---|---|---|
| randwire-n200-shapes-t00 | 3504 | 4232 | 4328 | 4328 / 3504 | FEASIBLE | 4328 | 3504 |
| randwire-n100-uniform-t00 | 151 | 165 | 180 | 173 / 151 | FEASIBLE | 176 | 151 |

Five times the time changes nothing that matters. The bound stays at `lb_trap`. On n200 the hint is not improved at
all; on n100 the 600 s run ends at 176, worse than the 120 s run's 173 (multi-worker CP-SAT is not deterministic) and
still above the E8 best 165. The third-largest gap (randwire-n200-uniform-t00, 21.4 %) was not run long, to save time.

## 5. Answer: weak bound or weak search?

**CP-SAT itself does not decide it: its bound is weaker than `lb_trap`, and its search is weaker than the E8 GA.**
Together with the E8 run data, the evidence points to **mostly a weak search on the randomly wired graphs**, and a
small (~2 %) bound gap on the pumpkins.

What CP-SAT shows directly:

- *Bound.* The cumulative model's bound never rose above `lb_trap`: 0 of 27 E8 graphs, in 120 s and in 600 s. It did not
  rise even on the 3 validation graphs where the DP puts the optimum 2.5–5.7 % above `lb_trap`. So its failure to close
  a gap says nothing against `lb_trap`.
- *Search.* From a hint, CP-SAT found 2 orders below every E8 run. On randwire-n100-skewed-t03 it cut the gap to the
  bound from 1.9 % to 0.8 %. In both cases 5–6 of the 25 E8 runs had agreed on the old value. So even values several
  runs agree on are not optimal: the E8 search is not saturated.

What the E8 runs add (`results/e8_runs.csv`, 5 methods × 5 runs per graph):

- The 7–14 % are medians per method. The best of all 25 runs is at median 1.9 % (randwire n100) and 9.3 % (n200)
  above `lb_trap`.
- That best is often a lone outlier: on 4 of 6 randwire-n200 graphs and 5 of 15 randwire-n100 graphs only 1 of 25 runs
  reaches it. The median run sits 13–31 % above `lb_trap` at 200 ops and up to 26 % at 100 ops. Runs that stop at
  widely different values are a sign of a search problem, not a bound problem. A fresh run would likely find yet
  another value.
- Pumpkin n200, shapes: 17–19 of 25 runs and 4–5 methods agree on 392 and 328 (2.1–2.5 % above `lb_trap`), and CP-SAT
  cannot improve them. On 4 pumpkin-n100 shapes graphs the DP shows exactly this: optimum 328, `lb_trap` 320.
  Here the residual gap is most likely the bound.
- At 50 ops, where the DP is exact, `lb_trap` is median 1.2 % (max 6.0 %) below the optimum (25 solved randwire-n50
  graphs), and the E7 methods reach the optimum on all 10 randwire-n50 graphs they ran on. A bound share of a few
  percent at 100–200 ops is plausible; the rest of a 9–21 % gap at 200 ops is not explained by it.

Not proved: no randwire graph beyond the wall has a known optimum, so the split cannot be measured. A stronger bound
(e.g. the DP with a larger cap on a few randwire-n100 graphs, or a done-set/flow relaxation) or much longer search
would settle it. More time on this CP-SAT model would not: 600 s did not move either side.

## Caveats

- Our model is not the paper's (it is not published in the HTML); a different formulation (time-indexed Booleans,
  explicit done-set variables, symmetry breaking, more workers) may prove more.
- 3 workers only (shared machine). The paper used 1 worker; its query sizes are not stated, so its 91/94 is not
  comparable to these graphs.
- Hints differ from the E8 best orders (E8 does not save orders); on 15 graphs the hint was worse than the E8 best,
  which handicaps CP-SAT there.
- One run per graph; CP-SAT with several workers is not deterministic, so peaks may differ by a few units on a re-run.
- The 4 trivially optimal pumpkins took 9–42 s although the hint equals the bound (presolve/hint repair time).
- Compute: hints ~15 min single-threaded, validation 6 min, main run 45 min, long runs 20 min (3 workers): about
  85 min, over the ~60 min target.
