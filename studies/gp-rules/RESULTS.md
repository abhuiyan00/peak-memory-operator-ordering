# Results: GP-evolved priority rules for peak-memory operator ordering (2026-12-09)

Protocol: `PREREGISTRATION.md` (commit 13337fc). Rules frozen in `res/rules.txt` (commit c737954) before any test graph was generated. Every number below is in `res/summary.txt`, written by `python analyse.py` from `res/test/*.csv`.

## Headline

**One frozen GP rule, applied in a single pass, beats the best of the five production-style heuristics on fresh graphs.**
- It closes a mean 0.25 of the headroom to the optimum or bound. The median is 0.45.
- It cuts the peak by 5.7 % on average against the best of five.
- It takes 50–210 µs per graph, about 1,300× less than the GA anchor.
- Verdict P1: **keep**.

Whether evolution beats random search over the same rule language is **inconclusive** (P2). Random search also finds rules that beat the best of five, so much of the gain comes from the rule language, in particular a structural feature that production heuristics lack (section 4).

## Test set and integrity

- 239 candidates were generated (master seed 20261209). 180 were selected, 4 in each of the 45 cells. 59 candidates had no headroom; 3 real networks were added.
- Freshness: 0 hash clashes with `results/instances.csv`, the leximax-confirm fresh graphs, or the training and validation sets.
- Lower reference: the exact optimum on 141 of the 180 selected graphs, the certified bound `lb_trap` on 39. On those 39, H is a lower bound.
- Checks that held on every graph:
  - The `delta` rule equals greedy_delta.
  - ref equals the best of five.
  - Every rule order was re-simulated, is legal, and is never below the optimum or the bound.

## Confirmatory contrasts (Holm over two)

| Contrast | Mean d, 95 % bootstrap | Median d / Hodges–Lehmann | Won / tied / lost | Wilcoxon exact p (Holm) | Verdict |
|---|---|---|---|---|---|
| P1: H(GP) > 0 (beats the best of five) | **+0.249** [+0.115, +0.371] | +0.453 / +0.393 | 118 / 29 / 33 | 1.1 × 10⁻⁹ (2.3 × 10⁻⁹) | **keep** |
| P2: H(GP) − H(RS) > 0 (evolution vs random search) | +0.163 [−0.040, +0.408] | 0.000 / +0.059 | 80 / 52 / 48 | 0.008 (0.008) | **inconclusive** |

- P2: the rank test is significant, but the interval of the mean includes 0. The predeclared rule needs both for keep.
- RS run-bests are mostly variants of one short rule (section 4). GP is better on 80 graphs and worse on 48.

## Exploratory (effect sizes only)

**1. Size and family.** Mean H of GP, with its 95 % bootstrap interval:

| Group | Graphs | GP mean H | RS mean H | GP below ref / above ref |
|---|---|---|---|---|
| n = 50 | 60 | +0.155 [−0.138, +0.401] | −0.143 | 57 % / 22 % |
| n = 100 | 60 | +0.308 [+0.101, +0.493] | +0.245 | 68 % / 17 % |
| n = 200 (never trained on) | 60 | +0.284 [+0.093, +0.457] | +0.155 | 72 % / 17 % |
| cells1 | 36 | +0.561 [+0.391, +0.718] | +0.126 | 69 % / 3 % |
| layered | 36 | +0.340 [+0.029, +0.613] | −0.117 | 67 % / 19 % |
| randwire | 36 | +0.292 [+0.191, +0.389] | +0.175 | 86 % / 11 % |
| cells3 | 36 | +0.034 [−0.314, +0.350] | +0.204 | 56 % / 28 % |
| pumpkin | 36 | +0.018 [−0.408, +0.362] | +0.041 | 50 % / 31 % |

- The rule carries over to size 200, which it never saw. It is strongest on cells1, layered and randomly wired graphs.
- On pumpkins and cells3 it is no better than the best of five on average.
- Median gap to the lower reference: best of five 18.2 %, GP 8.0 %.

**2. Not one lucky rule.**
- 24 of the 30 GP run-bests have mean test H > 0: median +0.158, range −0.064 to +0.359.
- RS: 23 of 30, median +0.117, range −0.359 to +0.158.
- Validation picks only moderately well: the Spearman correlation between validation fitness and test H is +0.30, and the selected rule ranks 7th of the 30 on test.

**3. Best of six** (the five heuristics plus GP, the way a compiler would add it). Mean H 0.459, graphs improved 118 of 180, mean peak / ref 0.925. By construction it is never worse than the best of five.

**4. Do-no-harm.** On the 59 rejected candidates, where the best of five is already optimal or certified, GP alone is worse on 10 (17 %): mean peak / ref 1.017, worst 1.25. Use the rule as a sixth candidate, never as a replacement.

**5. Real networks.**

| Network | ref (KiB) | Optimum (KiB) | GP (KiB) | GP's H |
|---|---|---|---|---|
| RandWire-WS | 3,824 | 3,346 | **3,585** | 0.50 |
| GoogLeNet | 3,920 | 3,920 | 3,920 | no headroom |
| DARTS | 1,764 | 1,764 | 1,764 | no headroom |

- On RandWire-WS, GP closes half the headroom in one pass. All 30 run-bests are at ref or better. greedy_delta and RS stay at 3,824.
- On GoogLeNet and DARTS, GP keeps the optimum, so it does no harm there.

**6. Cost.**
- Median µs per order: GP 52 / 110 / 214 at n = 50 / 100 / 200; greedy_delta 9 / 17 / 32.
- The cost grows with the number of steps × ready ops × rule size. The 113-node rule is what makes GP about 6× slower than greedy_delta.
- The three-terminal rule rs10 (item 10) costs 8 / 19 / 31 µs, the same as greedy_delta (median over all 242 graphs).

**7. Anchor: search.**
- GA with random keys and a random 10-step window, at 100 evaluations per operation and 3 seeds: mean H 0.875, median 0.151 s per run.
- GP alone reaches 28 % of that mean H; the best of six reaches 52 %. The GA beats GP on 135 of 180 graphs.
- The rule is a cheap first step for a compiler, not a replacement for search when search time is available.

**8. One pass against one pass.** GP − greedy_delta: mean H +1.055 [+0.764, +1.421], 138 / 22 / 20.

**9. What the rules use.**
- Every one of the 30 GP run-bests uses OUT, FREE and **BLEVEL**. CREDIT appears in 28, UNLOCK in 26.
- greedy_delta uses only OUT and FREE.
- The common new ingredient is BLEVEL, the length of the longest path left from the op to an output. It is a structural signal of where the op sits in the graph.

**10. Post hoc (added after the test run, not pre-registered).**
- H divides by ref − low, which is ≤ 2 on 10 selected graphs, so its mean is heavy-tailed. The ratio peak / ref has no such denominator:

| Method | Mean peak / ref | Median | Best | Worst |
|---|---|---|---|---|
| GP | 0.943 | 0.934 | 0.680 | 1.372 |
| RS (rs04) | 0.955 | 0.955 | 0.693 | 1.273 |
| rs10: run the op with the largest FREE + BLEVEL | 0.956 | 0.964 | 0.693 | 1.156 |
| greedy_delta | 1.051 | 1.000 | 1.000 | 1.655 |
| best of six | 0.925 | 0.934 | 0.680 | — |

- Most RS runs converge to rs10, a three-terminal rule: *run the ready op that frees the most memory plus has the longest remaining path to an output*.
- rs10 is readable, costs the same as greedy_delta (item 6), and on these graphs cuts the peak by 4.4 % on average against the best of five.
- The 113-node GP rule adds about 1.3 points on top of that. Evolution helps, but less than the choice of features does. This matches P2 being inconclusive.

## What this adds to the thesis

1. **A new kind of method for the problem.** To our knowledge it is the first GP hyper-heuristic for peak-memory operator ordering; the claim rests on a web search (`RESEARCH.md`, Scopus / DBLP still due). It produces one rule that orders an unseen graph in one pass, with no search per graph. This fits how production compilers work: they keep the best of a few heuristic orders.
2. **A finding about heuristics.** The production heuristics miss a structural signal. Adding the longest remaining path (BLEVEL) to the free-memory signal gives the gain, and both GP and random search over the rule language find it.
3. **Rigour.** The study was pre-registered, the test graphs were fresh and never trained on (including size 200 and a real network), random search with the same budget was the control, and the scores rest on exact optima or certified bounds.

## Limits

- **Graphs.** Abstract synthetic graphs from the same five families as training. Families were not held out; only size 200 and the real networks are out of distribution. The real networks are layer-level graphs built from the papers.
- **Selection.** Test graphs were selected for headroom, as in leximax-confirm. The no-headroom graphs are reported in item 4.
- **Bound-based scores.** On 39 graphs H is measured against `lb_trap`, so it is a lower bound.
- **Readability.** The selected rule has 113 nodes and cannot be read. The pilot used no parsimony pressure.
- **Validation.** The validation set was also used in the pilot to size the population (disclosed in the pre-registration). Validation only moderately predicts test performance (Spearman +0.30).
- **Novelty.** Web search only.

## Next steps (main study)

- Add parsimony pressure (for example a size penalty, or lexicographic parsimony), and keep rs10 as the readable baseline to beat.
- Hold out families during training, and add `torch.fx` exports and training graphs.
- Evolve a portfolio of complementary rules for a best-of-k, as in Đurasević and Jakobović's ensembles of dispatching rules. The fitness would reward only the gain over the existing heuristics.
- Seed the GA with the best-of-six order, and compare with WeightedS++ (Lamprou et al., arXiv 2611.36304).
