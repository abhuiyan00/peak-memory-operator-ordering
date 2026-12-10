# `studies/ims` — population sizing for GOMEA and the GA (exploratory)

Round 1 ran GOMEA with a population of 32 throughout. Its linkage trees converged within 15 generations, and more budget did not help (`studies/gomea-budget`). The textbook remedy is population sizing: GOMEA needs a population large enough to keep the building blocks alive. The parameter-free answer is interleaved multistart (IMS, Harik & Lobo 1999). This study asks:

1. How large must GOMEA's population be, and does IMS find that size by itself?
2. Does the same apply to the GA winner of round 1?
3. Once GOMEA has the right population, does it catch up with the GA?

## Design

- **Graphs:** the six randomly wired graphs of the permutation screen (master 20261212; n = 100 ×4, n = 200 ×2), 3 seeds, 1000 and 10000 evaluations per op. Scored by H, the share of headroom closed between the best of five heuristics and the certified lower bound.
- **Engines** (all with the sum tie-break; GA duplicate children charged):
  - `gomU`: GOMEA, single-op groups
  - `gomL`: GOMEA, learned linkage tree
  - `gomLc`: `gomL` plus a random 10-step exact window and the s6 seed
  - `ga`: GA with random keys
  - `gaW`: `ga` plus window and seed, which is round 1's winner `gakeys.sum.wr.s6`
- **Population schemes:**
  - fixed populations of 16–512;
  - `rs32`: restart a population of 32 when its best has not improved for 10 generations;
  - `ims`: IMS that starts at 8 and doubles. The population of size 2^(i+1)·8 runs one generation per c = 4 generations of the next smaller one. A population dies when a larger one has a better mean, when it stalls for 10 generations, or when it has converged.
  - IMS sweep for `gomL`, `ga` and `gaW`: c = 2 or 8, first population 4 or 32, stall limit 5, 30 or none.
- **Code:** `pop.hpp` rewrites `gomea()` and `ga()` so that they run one generation at a time.
  - The self-test checks that a single population of 32 reproduces the originals exactly: same best order, peak and step count, for every linkage source, with and without window and seed, and with duplicates charged or free.
  - 61 configs and 2196 runs. 1000/op took 14 min and 10000/op 4.5 h, on 8 threads.
- **Numbers:** from [`res/summary.txt`](res/summary.txt) (`python analyse.py`).

## Results

![Mean H by population scheme, one panel per engine, one line per budget](fig/sizes.svg)

Mean H per engine (best fixed size and best IMS variant chosen after the fact; max pop = largest IMS population reached, mean per run):

| Engine | 1000/op: fixed 32 | best fixed | restart | IMS | best IMS variant | max pop |
|---|---|---|---|---|---|---|
| `gomU` | 0.735 | 0.781 (128) | 0.731 | 0.671 | — | 62 |
| `gomL` | 0.646 | 0.814 (256) | 0.692 | 0.675 | 0.751 (c = 2) | 62 |
| `gomLc` | 0.809 | 0.872 (128) | 0.814 | 0.820 | — | 55 |
| `ga` | 0.828 | 0.845 (512) | 0.851 | 0.861 | 0.868 (stall 30) | 2503 |
| `gaW` | 0.867 | 0.872 (16) | 0.921 | 0.914 | 0.927 (stall 30) | 2731 |

| Engine | 10000/op: fixed 32 | best fixed | restart | IMS | best IMS variant | max pop |
|---|---|---|---|---|---|---|
| `gomU` | 0.771 | 0.873 (128) | 0.834 | 0.840 | — | 313 |
| `gomL` | 0.646 | 0.853 (512) | 0.785 | 0.856 | 0.856 (default) | 455 |
| `gomLc` | 0.833 | 0.888 (128) | 0.875 | 0.890 | — | 441 |
| `ga` | 0.829 | 0.848 (64) | 0.896 | 0.873 | 0.873 (default) | 16384 |
| `gaW` | 0.888 | 0.903 (16) | **0.933** | 0.918 | **0.937** (no stall limit) | 16384 |

![Paired contrasts at 10000 evaluations per op](fig/contrasts_10000.svg)

![Paired contrasts at 1000 evaluations per op](fig/contrasts_1000.svg)

What the data say:

- **Round 1's GOMEA was crippled by its population.**
  - `gomL` at 32 closes 0.646 at both budgets, because the tree converges and stops.
  - At 256–512 it closes 0.814–0.853.
  - IMS against fixed 32 at 10000/op: +0.210 [+0.135, +0.294], 6/0/0.
- **IMS finds the right size only when the budget allows it.**
  - At 10000/op IMS ties the best fixed size, which was chosen after the fact: `gomL` +0.003 [−0.021, +0.036], `gomLc` +0.001 [−0.028, +0.025].
  - At 1000/op IMS (c = 4) reaches only about 62 and loses to a fixed 128–256 (`gomL` −0.139 [−0.201, −0.082]).
  - c = 2 grows faster and recovers +0.076.
- **The GA prefers small populations and restarts.**
  - Fixed sizes barely matter for `ga`. For `gaW` the best fixed size is 16.
  - Restarting on stall beats a fixed 32: `gaW` +0.054 [+0.009, +0.115] at 1000/op and +0.045 [+0.009, +0.104] at 10000/op, 5–6 graphs of 6 better and none worse.
  - At 10000/op restarts also beat IMS (`gaW.ims − gaW.rs32` −0.015 [−0.031, −0.001]).
- **Even with the right population, GOMEA does not catch the GA.**
  - Best GOMEA (`gomLc.ims`, 0.890) against `gaW.ims` (0.918): −0.029 [−0.060, +0.001].
  - Against `gaW.rs32` (0.933): −0.044 [−0.082, −0.011].
- **Linkage is still not clearly worth it.**
  - Learned tree against single-op groups, both IMS: +0.004 at 1000/op and +0.016 [−0.019, +0.052] at 10000/op.
  - The question of whether linkage content matters at large populations goes to `studies/overlap-linkage`, which adds a fixed population of 256 for every linkage source and its random control.

![IMS parameter sweep at 10000 evaluations per op](fig/sweep.svg)

IMS settings matter at 1000/op (for `gomL`, c = 2 beats c = 4 by +0.076 [+0.014, +0.140]) and little at 10000/op (all `gomL` variants 0.833–0.856).

## Checks

- **Self-test:** a single population of 32 reproduces `gomea()` and `ga()` step for step (above).
- **Same method under a new name.**
  - `gaW.f32` is the same method as round 1's `gakeys.sum.wr.s6`, yet it closes 0.867 at 1000/op against 0.896 in `studies/gomea-budget`.
  - Each run's RNG seed is hashed from the config name, so the two names draw different random streams.
  - Run under the old name, `gaW.f32` gives exactly round 1's peaks: all 12 runs on the four n = 100 graphs are identical.
  - So the gap is seed-to-seed noise. With 6 graphs × 3 seeds, a difference in mean H of about 0.03 between unpaired configs is within noise. The bootstrap resamples seeds, so the intervals include this.

## Limits

- Three claims were confirmed on 20 fresh graphs under a pre-registered rule in [`studies/confirm-ims-overlap`](../confirm-ims-overlap/RESULTS.md): restarts help `gaW` (+0.038 at 1000/op), IMS rescues `gomL` (+0.135 at 10000/op), and `gaW.rs32` beats `gomLc.ims` (+0.040). On fresh graphs, IMS without a stall limit is slightly worse than restart for `gaW` (−0.011).
- Exploratory: these are the screen's graphs, the best fixed sizes and IMS variants were picked after the fact, and there are no p-values.
- Only 6 graphs, all randomly wired, with n of 100 and 200.
- IMS was tried with one doubling rule. Its death rule compares means, as in Harik & Lobo; other rules were not tried.

## Rerun

`sh run.sh build`, `sh run.sh selftest`, `sh run.sh run` (both budgets, about 4.7 h on 8 threads), `sh run.sh analyse`. Figures: `python figures.py` (`fig/`).
