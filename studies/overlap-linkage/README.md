# `studies/overlap-linkage` — linkage from lifetime overlap (exploratory)

Hypothesis 3 of the design doc (section 10) proposed a new source of linkage groups for GOMEA. It would build them from *lifetime overlap among unordered ops*, meaning which tensors compete for memory, instead of graph distance or learned positions. Each source would be tested against size-matched random groups.

Round 1 could not test this. With a population of 32, every linkage tree converged within 15 generations (`studies/ims`). This study asks:

1. Which similarity between ops tracks the linkage that is actually there?
2. Does a linkage tree built from it beat the same tree with its op labels permuted, at a population large enough to use it?
3. Do multi-op groups beat single-op groups at all?

## Design

- **Mechanism** (`ol mech`, [`res/mech.csv`](res/mech.csv)):
  - Graphs: 18 small graphs, 6 families × 3, n = 24–50.
  - Measured linkage per op pair: a direction-flip test over 40 background orders, half random and half improved by local search. Two ops are linked in an order if moving one helps or hurts differently once the other has moved.
  - Each similarity source is compared with this measured linkage by Spearman rank correlation, over all pairs and over unordered pairs only.
- **Linkage sources** (all built into a linkage tree by UPGMA, as in round 1):

  | Source | Similarity of ops i and j |
  |---|---|
  | `U` | none: single-op groups |
  | `S` | graph distance (round 1) |
  | `L` | learned from the population (round 1's pGOMEA linkage) |
  | `O` | size(i) · size(j) if i and j are unordered, else 0: static lifetime overlap |
  | `Op` | share of 64 random orders in which both tensors are live at the peak step |
  | `Opu` | the same, unordered pairs only |
  | `Od` | the same as `Opu`, measured in the current population each generation |
  | `Su` | graph distance, unordered pairs only (added after the mechanism check) |
  | `Un` | 1 for every unordered pair: the mask alone |

  Every source except `U` has a random control `R…`: the same tree with op labels permuted, so group sizes match exactly.
- **Search:** the six randomly wired graphs of the screen (master 20261212; n = 100 ×4, n = 200 ×2), 3 seeds, 1000 and 10000 evaluations per op. Scored by H, the share of headroom closed between the best of five heuristics and the certified lower bound.
- **Population schemes:** fixed 32 (round 1), fixed 256 (the best fixed size for GOMEA in `studies/ims` at 1000/op), and IMS as in `studies/ims`.
  - Extra variants: IMS with groups of at most 8 ops (`t8`, truncated trees); IMS and 256 with the random 10-step exact window and the s6 seed (`ctx`).
  - References: the GA winner `gaW` with fixed 32 and with IMS.
- **Scale:** 85 configs and 1530 runs per budget. 1000/op took 12.5 min and 10000/op 1.8 h, on 8 threads.
- **Numbers:** from [`res/summary.txt`](res/summary.txt) (`python analyse.py`).

## Results

### 1. Measured linkage sits on unordered pairs; overlap adds little beyond that

![Spearman correlation of each similarity source with measured linkage](fig/mechanism.svg)

- Ordered pairs carry almost no linkage. The unordered mask alone (`Un`) scores ρ = 0.46, and `comparable` scores −0.46.
- Among unordered pairs, lifetime overlap barely tracks linkage: `O` 0.02, `Opu` 0.06, `Od` 0.08. Graph distance does better at 0.20.
- Round 1's learned linkage `L` is anti-correlated: −0.18 over all pairs.

### 2. No linkage source reliably beats its random control

![Each source against its size-matched random control, 10000 evaluations per op](fig/controls_10000.svg)

![Each source against its size-matched random control, 1000 evaluations per op](fig/controls_1000.svg)

- At 10000/op, 1 of 39 intervals excludes 0: `gomL.ims.ctx − gomR.ims.ctx` +0.016 [+0.001, +0.036].
- At 1000/op, 4 of 39 exclude 0. All four are under IMS:
  - `O − RO` +0.078 [+0.024, +0.132]
  - `L.t8 − R.t8` +0.066 [+0.013, +0.121]
  - `Su − RSu` +0.058 [+0.010, +0.123]
  - `Opu.ctx − ROpu.ctx` +0.032 [+0.001, +0.068]
- None of these repeats at the other budget. At 10000/op the same contrasts give −0.004, +0.007, +0.023 and +0.009.
- With 39 intervals at 95 %, about 2 are expected to exclude 0 by chance.
- At a fixed population of 256 without window and seed, no source is more than 0.017 from its control at either budget.

### 3. Group structure mattered only early in the search, and the effect reverses

![Each tree against single-op groups, 10000 evaluations per op](fig/structure_10000.svg)

![Each tree against single-op groups, 1000 evaluations per op](fig/structure_1000.svg)

- **1000/op, population 256:** every multi-op tree beats single-op groups by +0.09 to +0.13, random controls included (`L − U` +0.134 [+0.071, +0.200]). In that budget a population of 256 gets only about 2 generations with a tree and 4 with single ops.
- **10000/op, population 256:** single-op groups tie or win. `L − U` is −0.026 [−0.088, +0.028]; `O − U` is −0.091 [−0.144, −0.043].
- **10000/op, IMS:** `L − U` +0.016 [−0.019, +0.052], `Su − U` +0.003. The overlap trees lose by 0.03–0.05.
- **Population 32:** every tree loses to single ops at both budgets (−0.09 to −0.23). The trees converge and stop.

Mean H by source and population scheme. The full table, with population 32, `t8`, `S`, `Op`, `Un` and 256 + ctx, is in [`res/summary.txt`](res/summary.txt):

| Source | 1000/op: 256 | IMS | IMS + ctx | 10000/op: 256 | IMS | IMS + ctx |
|---|---|---|---|---|---|---|
| `U` | 0.681 | 0.671 | 0.782 | **0.864** | 0.840 | 0.881 |
| `L` / `R` | 0.814 / 0.816 | 0.675 / 0.701 | 0.796 / 0.764 | 0.838 / 0.823 | **0.856** / 0.841 | **0.895** / 0.879 |
| `Su` / `RSu` | 0.803 / 0.792 | 0.737 / 0.679 | 0.774 / 0.774 | 0.828 / 0.823 | 0.843 / 0.820 | 0.864 / 0.867 |
| `O` / `RO` | 0.772 / 0.771 | 0.690 / 0.612 | 0.736 / 0.705 | 0.773 / 0.772 | 0.798 / 0.802 | 0.839 / 0.852 |
| `Opu` / `ROpu` | 0.768 / 0.780 | 0.656 / 0.645 | 0.738 / 0.706 | 0.775 / 0.785 | 0.793 / 0.784 | 0.813 / 0.805 |
| `Od` / `ROd` | 0.783 / 0.770 | 0.672 / 0.669 | 0.725 / 0.740 | 0.784 / 0.784 | 0.806 / 0.818 | 0.818 / 0.852 |

The GA winner `gaW` closes 0.867 (fixed 32) and 0.914 (IMS) at 1000/op, and 0.888 and 0.918 at 10000/op.

### 4. Smaller groups help some trees, but just as much when the groups are random

- At 10000/op, truncating trees to groups of at most 8 ops helps `Opu`: +0.056 [+0.017, +0.101], 6/0/0. It also helps `Od` (+0.041) and `O` (+0.034), but those intervals include 0.
- The random controls gain as much: `Opu.t8 − ROpu.t8` is +0.016 [−0.019, +0.058].

### 5. The best GOMEA here still trails the GA

- Best GOMEA: `gomL.ims.ctx`, 0.895 at 10000/op.
- Against `gaW.ims` (0.918): −0.024 [−0.052, −0.002], 0/1/5.
- Against `gaW.f32` (0.888): +0.007 [−0.038, +0.060].
- `studies/ims` found the same gap with a different seed stream.

### What follows

- **Hypothesis 3 is not supported.** Linkage groups from lifetime overlap do no better than the same groups with labels permuted, at any population scheme or budget tried.
- What helped GOMEA was population size (`studies/ims`), not the content of its groups.
- The only content effect left standing is `L` under IMS with window and seed (+0.016 at 10000/op, 1 hit of 39). It is not worth a confirmation run on its own.
- It was tested anyway, as H4 of the family in [`studies/confirm-ims-overlap`](../confirm-ims-overlap/RESULTS.md): +0.007 [−0.001, +0.014] on 20 fresh graphs, **drop**. Single-op groups also tie the learned tree there (+0.001).

## Checks

- **Self-test** (`sh run.sh selftest`, "ok (85 configs)"):
  - comparable pairs are symmetric and agree with a direct reachability search;
  - `Op` ≥ `Opu` and both are ≤ 1;
  - comparable pairs are 0 in `Opu` and `O`;
  - the live-tensor sets add up to the simulated memory at every step;
  - every config runs.
- **Population 32 gives identical H at both budgets** for every tree. This is expected: run seeds do not depend on the budget, and a population of 32 converges before 1000/op is used up. `U` keeps improving (0.735 to 0.771), because single-op groups never make a population identical.
- **Engine:** `ims/pop.hpp`, whose single population of 32 reproduces round 1's `gomea()` step for step (`studies/ims`).

## Limits

- Exploratory: the screen's 6 graphs, all randomly wired, 3 seeds, no p-values.
- 39 source-vs-control contrasts per budget, so a few chance hits are expected. None is corrected for multiplicity.
- The mechanism graphs are small (n ≤ 50). The search graphs are larger (n = 100–200).
- Only UPGMA trees and truncation at 8 were tried. Marginal-product groups or other tree builders were not.

## Rerun

`sh run.sh build`, `sh run.sh selftest`, `sh run.sh mech`, `sh run.sh run` (both budgets, about 2 h on 8 threads), `sh run.sh analyse`. Figures: `python figures.py` (`fig/`).
