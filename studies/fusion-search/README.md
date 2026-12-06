# Fusion search 2026-12-06 (exploratory, not pre-registered)

Follow-up to `studies/exploration-2026-12-05/memmodel/`. That study found that chain fusion is the only technique that moves the stem peak, but fusing every fusible chain was worse than no fusion on 4 of 20 synthetic graphs. Here we choose **which** edges to fuse, jointly with the order, and add a working-memory (scratch) cost for fused conv chains.

## Method

- **Model.** The thesis model: op v writes one tensor of size s(v). A tensor is freed after its last consumer; graph outputs stay. Step memory = live tensors + the new output (+ scratch, below). Peak = max step. Baseline = stock peak of the **unfused** graph in creation order. Every number below is a % of it.
- **Fusion decision.** One bit per fusible edge. The rule is memmodel's: u→v is fusible when u has one consumer, v has one input, and u is not the graph input. Chosen edges are contracted with memmodel's `fuse` (imported read-only).
- **Scratch.** A fused chain with ≥ 2 conv-like ops needs scratch = α × (largest intermediate tensor it removes) during its own step. α ∈ {0, 0.1, 0.25, 0.5}. Other chains cost 0: epilogue chains (producer → pool, add/sum, softmax), and prologue chains with one conv (pool → pool_proj, concat → conv, global_pool → classifier).
  - Conv-like on real graphs: names matching `conv|_1x1$|_3x3$|_5x5$|_reduce$|_proj$|^fc$|^classifier$|^stem1$`, except RandWire `convK_output` (a sum). Not conv-like: input, pools, concat, sums, softmax.
  - **On synthetic graphs every op is conv-like.** So every synthetic chain of ≥ 2 ops pays scratch.
  - Sizes are scaled by 20 internally, so α × size stays an integer and ties are exact.
- **Inner solve (best order of one fusion decision).** n50 and real graphs: an exact done-set DP with forced cuts. It is memmodel's DP with scratch added, pruned by the best heuristic or the incumbent. randwire-n100: **local search, not exact**. It is memmodel's `bestOrder` with cap 0: leximax random-insertion LS, 6000 iterations from each of the 6 heuristics.
- **Variants per graph and α.**
  - none: no fusion.
  - fuse-all: every fusible edge.
  - epilogue-only (real graphs): edges whose consumer is a pool, sum or softmax. This is 6 edges on GoogLeNet and 1 each on DARTS and RandWire.
  - joint: first-improvement bit-flip local search. It flips bits cyclically in edge order and accepts only strict improvements. It stops after a full pass without one. It runs once from none and once from all, and keeps the better.
  - enum: all 2^E subsets when E ≤ 16. This gives the true optimum, with ties counted.
- **Edge diagnostics** (`edges_*.csv`). At the best decision, each bit is flipped once. The table records the peak change, the op at the new peak, and the three largest live tensors at that step. This names the tensor a harmful fusion keeps alive.
- **Ties.** Ties go to fewer fused edges: the from-none LS accepts only strict gains, and enum keeps the lowest mask. "Fused edges (best)" therefore lists the edges that are **needed**, not every harmless one.

Graphs: GoogLeNet, DARTS-ImageNet, RandWire-WS small, and five each (t00–t04) of randwire-n50-skewed, layered-n50-skewed, cells3-n50-uniform and pumpkin-n50-uniform. randwire-n100-skewed t00–t02 were also run, with the LS inner solver.

## Validation (127/127 checks equal; the run aborts on any mismatch)

- At α = 0, "none" = memmodel variant A and "fuse-all" = A+D on all 26 graphs. Real graphs: memmodel's A+Dpool (consumer name matches `/pool/`) is also reproduced. The references are memmodel's stored `out_p1..3.csv`.
- memmodel itself was rerun on 5 graphs (GoogLeNet, DARTS, randwire-n50-skewed-t03, cells3-t01, pumpkin-t03) → `memmodel_rerun.csv`. All 34 rerun rows equal the stored best peaks. 12 of the checks above are against both sources.
- On every exact graph, none and fuse-all also equal the project's `exactOpt` (`lab/src/core/exact.js`).
- The stock peak equals the project's `simulate` (`lab/src/core/graph.js`).
- Internal checks: the DP order re-simulates to the DP value, the best bits reproduce their peak, and the live-set listing sums to the profile.
- randwire-n100: the LS copy reproduces memmodel's A / A+D peaks exactly (630, 568, 401).

## Results

Real graphs, peak as % of the stock peak:

| graph | α | stock | none | fuse-all | epilogue-only | joint LS | enum opt | fused edges (best) |
|---|---|---|---|---|---|---|---|---|
| googlenet | 0 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 | (1862 = bound) | 3/36 |
| googlenet | 0.1 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 | | 3/36 |
| googlenet | 0.25 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 | | 3/36 |
| googlenet | 0.5 | 3920 | 100.0 | 70.0 | 47.5 | 47.5 | | 3/36 |
| darts_imagenet | 0 | 1764 | 100.0 | 75.1 | 100.0 | 75.1 | 75.1 | 1/4 |
| darts_imagenet | 0.1 | 1764 | 100.0 | 75.1 | 100.0 | 75.1 | 75.1 | 1/4 |
| darts_imagenet | 0.25 | 1764 | 100.0 | 83.3 | 100.0 | 83.3 | 83.3 | 1/4 |
| darts_imagenet | 0.5 | 1764 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0/4 |
| randwire_ws_small | any | 4541 | 73.7 | 73.7 | 73.7 | 73.7 | 73.7 | 0/8 |

Synthetic groups: mean % of stock, and counts over the 5 graphs (3 for n100):

| group | α | none | fuse-all | joint (best) | fuse-all > none | fuse-all > joint | joint < min(none, all) | LS = enum |
|---|---|---|---|---|---|---|---|---|
| randwire-n50-skewed | 0 / 0.1 / 0.25 / 0.5 | 68.0 | 69.7 / 69.9 / 70.2 / 70.6 | 68.0 | 1 | 1 | 0 | 5/5 |
| layered-n50-skewed | 0 / 0.1 / 0.25 / 0.5 | 73.6 | 73.8 / 74.0 / 74.4 / 75.0 | 73.6 | 1 / 2 / 2 / 2 | 1 / 2 / 2 / 2 | 0 | 5/5 |
| cells3-n50-uniform | 0 / 0.1 / 0.25 / 0.5 | 78.6 | 80.4 / 80.4 / 80.8 / 82.3 | 78.6 | 1 / 1 / 2 / 3 | 1 / 1 / 2 / 3 | 0 | 5/5 |
| pumpkin-n50-uniform | 0 / 0.1 / 0.25 / 0.5 | 81.4 | 80.3 / 81.8 / 84.1 / 88.8 | 75.0 / 75.0 / 76.5 / 78.1 | 1 / 1 / 2 / 4 | 3 / 3 / 3 / 4 | 2 | n/a (E = 44) |
| randwire-n100-skewed (LS) | all | 57.3 | 57.3 | 57.3 | 0 | 0 | 0 | 3/3 (vs LS) |

All 24 graphs with at least one fusible edge, gain in percentage points of stock:

| α | mean (none − joint) | mean (fuse-all − joint) | max (fuse-all − joint) | fuse-all > none | fuse-all > joint | joint LS = enum optimum |
|---|---|---|---|---|---|---|
| 0 | 4.57 | 2.28 | 20.7 | 4 | 7 | 18/18 |
| 0.1 | 4.57 | 2.69 | 23.8 | 5 | 8 | 18/18 |
| 0.25 | 3.91 | 3.07 | 24.1 | 7 | 9 | 18/18 |
| 0.5 | 2.89 | 4.79 | 27.6 | 10 | 11 | 18/18 |

Full per-graph rows: `results_1.csv` (real, randwire, layered, n100) and `results_2.csv` (cells3, pumpkin). Per-edge flips: `edges_*.csv`. Every check: `validation_*.csv`. Generated tables and edge lists: `summary.md`.

## Findings

1. **Joint vs fuse-all vs none.**
   - The joint decision is never worse than either end, by construction.
   - It beats fuse-all on 7 of 24 graphs at α = 0 and on 11 at α = 0.5.
   - GoogLeNet: joint 47.5 % vs fuse-all 57.5 % (α ≤ 0.25) and 70.0 % (α = 0.5).
   - pumpkin-t04: joint 48 % vs fuse-all 69 % vs none 72 % at α = 0.
   - It beats **both** ends only on pumpkin, on 2 of 5 graphs: t00 and t04. There the best decision fuses most of each chain but leaves the edge just after a small early tensor unfused.
   - On randwire, layered and cells3 (exact enumeration, 15 graphs), the optimum fuses **nothing**. Fusion is neutral or harmful there: no fused subset ever beats the unfused optimum.
   - The first-improvement LS found the enumerated optimum in 72/72 enumerated cases (8 of them on n100, relative to the LS inner solver).
   - Starting from all mattered: it was strictly better in 7 of 96 rows, all on pumpkin. For pumpkin-t04 the from-none run stalls at 21 vs 14, because single head-edge fusions do not help until whole chains are fused. Starting from none was strictly better once (GoogLeNet α = 0.25: 1862 vs 1960).
2. **α sensitivity.**
   - The average fusion gain over none shrinks from 4.57 pp at α = 0 to 2.89 pp at α = 0.5.
   - The penalty for fusing blindly grows: fuse-all minus joint goes from 2.28 to 4.79 pp. Fuse-all is worse than no fusion on 4 graphs at α = 0 and 10 at α = 0.5.
   - GoogLeNet's gain does not shrink (47.5 % at every α), because its best set is epilogue-only, with zero scratch.
   - DARTS' gain depends on one conv–conv stem chain. It shrinks from 24.9 % to 16.7 % to 0 at α = 0, 0.25 and 0.5. At α = 0.5 the stem step is 588 input + 588 output + 588 scratch = 1764, the unfused peak.
3. **Which edges.**
   - GoogLeNet needs 3 epilogue edges: conv1→pool1 and conv2→pool2 (stem) and 3b_concat→pool3 (transition). Removing conv1→pool1 alone puts the peak back to 3920.
   - DARTS needs only stem0_conv1→stem0_conv2 (conv–conv, stem), for α ≤ 0.25. Its other three edges are at the cell tail and head, and are irrelevant.
   - RandWire needs no fusion. Its peak (conv3_node13, stage conv3) is not touched by any of its 8 fusible edges: all 256 subsets give 3346.
   - No inception-internal or DARTS cell-internal fusion is ever needed.
   - Pumpkin keeps most chain edges fused. It leaves unfused the edge after the smallest early tensor (t04: v2→v3 after v2 = 1, v25→v26 after v25 = 1, v37→v38 and v38→v39 around v38 = 2).
4. **Why fusing some edges hurts.**
   - A fused chain allocates its tail output while the head's input is still live. It can no longer pause at its smallest intermediate.
   - **GoogLeNet 3b_3x3_reduce→3b_3x3, +196:** **3a_concat (784)** stays live while the fused 3×3 output (588) is allocated, instead of the 392 reduce output. 3b_5x5_reduce→3b_5x5 is the same, also +196. This is exactly why fuse-all stops at 2254.
   - **pumpkin-t04:** the **source v0 (8)** must stay live until every chain head has run. Fused heads expose each chain's tail (3 + 1 + 2 + 6 → 20). Cut heads expose tiny tensors (peak 14 = v0 8 + v37 4 + v38 2).
   - **randwire-n50-t03 v29→v30 (32→64), +32:** **v27 (64)** stays live next to the fused 64 output.
   - **α > 0:** scratch adds a second cause. GoogLeNet pool1→conv2_reduce costs +294 at α = 0.25 and +1078 at α = 0.5: the chain conv1..conv2_reduce removes conv1's 3136 tensor and pays α × 3136.
   - Each case is listed in `summary.md`.
5. **GoogLeNet optimum, by hand (not by code).**
   - Consider the step where the last consumer of 3a_concat runs. Live then: 3a_concat (784), that consumer's output, and at least one live tensor in each of the other three branches (concat waits for them).
   - Minimum branch residues are 1x1 392, 3x3 path 392, 5x5 path 98, and pool path 196 (pool_proj, or the fused pool..pool_proj). Every choice of last consumer gives ≥ 1862.
   - So 1862 (47.5 %) is optimal for any fusion set and any α. The 36-edge local search reached it.

## Caveats / not verified

- **Pumpkin (E = 44) is not enumerated.** Its joint numbers are local optima of the bit-flip search, and the from-none vs from-all gap shows the landscape is not smooth. pumpkin-t00 at α = 0.25 has a best of 2/44 fused, but 42–43/44 at the other α: different local optima.
- **randwire-n100** uses the LS inner solver, so "optimum" there means relative to that LS. Its 0/3/1 fusible edges change nothing.
- **The scratch rule is literal.** "Largest removed intermediate" also counts intermediates that feed a pool (for example conv1's 3136 in conv1..conv2_reduce), so it is pessimistic for mixed chains. Single-conv prologue chains get 0, which is optimistic. Scratch exists only during the fused step. Tiling and recompute are not modelled.
- **Synthetic graphs treat every op as conv-like.** Their α results are the most pessimistic setting.
- Thesis model only: no in-place, no zero-copy concat, no arena. Whether a fused chain is a realisable kernel was not checked.
- memmodel's A+Dpool (`/pool/` on the consumer) also fused 9 GoogLeNet pool→pool_proj edges, so it was not purely epilogue. The 6-edge epilogue-only set here gives the same 1862.
- Compute: about 10 CPU-minutes (about 7 min wall, 2 processes); 300 k enumerated subsets.

## Rerun

From this folder (Git Bash), about 7 min with 2 processes: `bash run.sh`. It reruns memmodel on 5 graphs, then `fsearch.mjs` in 2 processes, then `summarize.mjs > summary.md`. One graph: `node fsearch.mjs test file:googlenet.txt` writes `results_test.csv`, `edges_test.csv` and `validation_test.csv`.
