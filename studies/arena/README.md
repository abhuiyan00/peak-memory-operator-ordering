# Arena size versus live peak (exploratory, not pre-registered, 2026-12-06)

The thesis scores an order by its live peak: the largest sum of live tensors at one step. A static allocator gives
every tensor one offset for its whole lifetime, so it needs an arena of at least that size, often more
(fragmentation). This study measures how much more, and whether choosing the order with the arena in mind helps.

## Method

- `src/arena.hpp`, `arena_plan`: lifetimes as in `simulate()` (producer's step through the last consumer's step; graph
  outputs to the end), offsets by the TFLite Micro greedy planner (Pisarchyk & Lee, arXiv 2001.03288): largest tensor
  first (ties: earlier start, then lower id), each at the lowest offset clear of every placed tensor whose lifetime
  overlaps. Arena = max(offset + size). Self-test `t32` checks it (see Caveats for chains).
- For each graph, three orders, each scored by live peak and arena:
  (a) **heuristic**: the best production heuristic (`ref_order`);
  (b) **best**: the exact optimal order from the DP; where the DP stopped (27 E8 graphs), the random exact window
  (`lns_only`, k = 10) from (a) at E8's budget, one run;
  (c) **polished**: (b) after the arena-aware polish: 4,000 random legal insertions, a move kept only if the live peak
  does not rise and the arena falls.
- Graphs: the 75 tier test graphs (S, M, L cells, the same as `results/tiers.csv`) and the 30 E8 graphs (the same list as
  `results/e8_graphs.csv`): 105 in all.

## Command

From the project folder, after `.\build.ps1` (about 5 minutes on 1 thread; self-tests run first):

    ./peakmem.exe arena --out studies/arena --threads 1

Output is deterministic (seeds from instance ids; a second run gave byte-identical CSVs).

- `arena.csv`: one row per graph: `heur_*`, `best_*`, `polish_*` peak and arena, `best_source` (exact or
  window_rnd10), `polish_moves_kept`, `lb_trap` (certified bound).
- `arena_summary.csv`: per group, median and max of arena / peak of the same order, and how many graphs need an arena
  above the peak.
- `run_log.txt`: the summary the command prints.

## Results

Arena / peak of the same order, median / max per group:

| tier | group | graphs | (a) heuristic | (b) best | (c) polished | arena > peak, (b) / (c) |
|---|---|---|---|---|---|---|
| S | layered-n24-skewed | 10 | 1.004 / 1.103 | 1.043 / 1.107 | 1.000 / 1.107 | 8 / 4 |
| S | pumpkin-n24-skewed | 10 | 1.000 / 1.034 | 1.011 / 1.170 | 1.000 / 1.071 | 5 / 2 |
| S | randwire-n24-uniform | 10 | 1.033 / 1.109 | 1.078 / 1.185 | 1.042 / 1.086 | 8 / 6 |
| M | randwire-n50-skewed | 10 | 1.016 / 1.102 | 1.064 / 1.153 | 1.039 / 1.102 | 10 / 8 |
| M | cells3-n50-uniform | 10 | 1.143 / 1.308 | 1.194 / 1.320 | 1.066 / 1.273 | 10 / 8 |
| M | layered-n50-skewed | 10 | 1.004 / 1.172 | 1.025 / 1.223 | 1.000 / 1.189 | 6 / 4 |
| L | layered-n100-skewed | 5 | 1.024 / 1.100 | 1.071 / 1.212 | 1.000 / 1.071 | 5 / 2 |
| L | cells3-n100-uniform | 5 | 1.067 / 1.150 | 1.179 / 1.220 | 1.114 / 1.171 | 5 / 5 |
| L | pumpkin-n100-uniform | 5 | 1.080 / 1.235 | 1.154 / 1.208 | 1.042 / 1.200 | 3 / 3 |
| E8 | randwire-n100 | 15 | 1.009 / 1.116 | 1.059 / 1.224 | 1.025 / 1.091 | 15 / 13 |
| E8 | randwire-n200 | 6 | 1.019 / 1.051 | 1.060 / 1.133 | 1.026 / 1.058 | 6 / 6 |
| E8 | pumpkin-n200 | 6 | 1.117 / 1.250 | 1.142 / 1.200 | 1.010 / 1.200 | 6 / 3 |
| E8 | net (GoogLeNet, DARTS, RandWire-WS) | 3 | 1.000 / 1.083 | 1.000 / 1.000 | 1.000 / 1.000 | 0 / 0 |

Over all 105 graphs: (b) median 1.063, (c) median 1.020, max 1.273.

Mean saving of (c) against (a), live peak / arena: S 7.8–12.8 % / 8.7–13.6 %, M 12.3–18.9 % / 12.9–17.8 %,
L 15.8–20.4 % / 15.9–21.2 %, E8 synthetic 12.9–25.9 % / 18.3–24.8 %, nets 4.2 % / 6.7 % (ranges over the groups of a tier).

- **The live-peak optimum is not the arena optimum.** An exact optimal order needs 6 % more than its peak (median), up
  to 32 %; on 87 of 105 graphs it needs more than its peak. By median, optimal orders fragment more than heuristic
  ones in 12 of 13 groups (the nets tie): the DP returns one optimal order of many and knows nothing about offsets.
- **The polish removes about two thirds of the median excess** without giving back any live peak: median 1.02; 23 more
  graphs reach arena = peak. It keeps few moves (0.7–8 per graph on average), so it stalls early: the max hardly moves
  (1.32 to 1.27).
- **The ordering gain survives the arena.** The polished order's arena is 7–25 % (group means) below the heuristic order's
  arena, about the same as the live-peak saving; it is lower or equal on 104 of 105 graphs (one randwire-n24 graph: +3 %).
- The three real networks: arena = peak for the optimal orders; DARTS' heuristic order needs 8 % more than its peak.
  The 2026-12-05 exploration found 1.071 for its optimal RandWire-WS order, 1.000 here: the arena depends on which
  optimal order the DP returns.

## Caveats

- **Chains do not give arena = peak.** Greedy by size is not optimal even on a chain: sizes 8 3 5 10 give peak 15 and
  arena 18 (worked by hand in `t32`; even tensors at the bottom and odd ones at the top would fit in 15). `t32` checks the
  bound that does hold there, arena <= 3/2 peak (proof in the test comment). A throwaway check on 6,000 random chains
  (24–200 ops) found arena > peak on 87 % (uniform sizes), 24 % (skewed), 63 % (shapes), worst 1.47.
- One planner only. Other planners (best fit, offsets by lifetime, exact DSA by integer programming) can give smaller
  arenas; numbers here are for the TFLite-style greedy plan, not the best possible arena of an order.
- The polish is a simple strict-improvement search, not budget-matched to the thesis methods and not tuned. Accepting
  equal-arena moves (plateau drift) or a search on (arena, peak) would likely close more of the gap; not tried.
- (b) for the 27 non-exact E8 graphs is one window-LNS run, not a certified optimum.
- Memory model limits stay as in `docs/experiment-design.md` section 1: one output per op, no in-place ops, no
  alignment or op workspace.
- `peakmem solve --out` does not get an `offset` column: it would need a change to both the header and the row line
  and would change the existing file format. `solve` prints the arena of its best order instead.
