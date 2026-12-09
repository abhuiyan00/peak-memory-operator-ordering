# Results: GP-evolved priority rules for peak-memory operator ordering (2026-12-09)

Two studies, each pre-registered, each with its own fresh test set:
- **Part 1, plain GP:** P1 keep, P2 inconclusive.
- **[Part 2](#part-2-parsimony-pressure-for-a-readable-rule), parsimony pressure:** a 9-node rule; Q1 keep, Q2 inconclusive.

# Part 1: plain GP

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
- **Readability.** The selected rule has 113 nodes and cannot be read. The pilot used no parsimony pressure. Part 2 fixes this.
- **Validation.** The validation set was also used in the pilot to size the population (disclosed in the pre-registration). Validation only moderately predicts test performance (Spearman +0.30).
- **Novelty.** Web search only.

## Next steps (main study)

- ~~Add parsimony pressure, and keep rs10 as the readable baseline to beat.~~ Done in Part 2.
- Hold out families during training, and add `torch.fx` exports and training graphs.
- Evolve a portfolio of complementary rules for a best-of-k, as in Đurasević and Jakobović's ensembles of dispatching rules. The fitness would reward only the gain over the existing heuristics.
- Seed the GA with the best-of-six order, and compare with WeightedS++ (Lamprou et al., arXiv 2611.36304).

# Part 2: parsimony pressure for a readable rule

Protocol: `PREREGISTRATION-parsimony.md` (commit dc67367). Rules frozen in `res/parsimony/rules.txt` (commit b8d526e) before test set 2 was generated. Every number below is in `res/parsimony/summary.txt`, written by `python analyse.py parsimony`.

## Headline

**A 9-node rule, chosen on validation from 30 GP runs with a price of 0.001 per node, beats the best of five on 180 fresh graphs.**

```text
priority(v) = (OUT − FREE) / BLEVEL / max(BLEVEL, OUT)      run the ready op with the least priority
```

- It closes a mean 0.18 of the headroom (median 0.30) and lowers the mean peak by 4.7 % against the best of five. Verdict Q1: **keep**.
- Readability target (at most 15 nodes): **met**, with 9 nodes and 3 features.
- Whether it stays within 1 % peak of the 113-node rule is **inconclusive** (Q2). The mean difference is −0.36 points and the median is 0, but the interval [−1.70, +0.94] reaches past the margin.
- The 113-node rule of Part 1 holds up on the new graphs (H +0.198), which replicates P1.

## How to read the rule

- `OUT − FREE` is the net memory change of running `v`, the quantity greedy_delta ranks by.
- For most ops `OUT ≥ BLEVEL`, and the rule reads (1 − FREE / OUT) / BLEVEL: the relative change, divided by the length of the path still ahead.
  - Ops that free memory run first, and sooner the closer they are to an output.
  - Ops that grow memory wait. Among them, those with a long chain ahead go first.
- Division is protected: an op that feeds only outputs has BLEVEL = 0, and its first quotient is 1.
- All 30 run-bests at α = 0.001 use FREE and BLEVEL. 17 use OUT. No other feature appears in more than 7.

## Test set 2 and integrity

- 218 candidates (master seed 20261210, tags h00, h01, …). 180 were selected, 4 in each of the 45 cells. 38 candidates had no headroom; 3 real networks were added.
- Freshness: 0 hash clashes with `results/instances.csv`, the leximax-confirm fresh graphs, the training and validation sets, or test set 1.
- Lower reference: the exact optimum on 144 of the 180 selected graphs, `lb_trap` on 36.
- Checks that held on every graph:
  - `delta` equals greedy_delta.
  - ref equals the best of five.
  - Every rule order was re-simulated, is legal, and is never below the optimum or the bound.
- Test set 1, regenerated in this phase, gave the same graphs and the same peaks for GP, RS, rs10 and greedy_delta.

## Confirmatory contrasts (Holm over two)

| Contrast | Mean d, 95 % bootstrap | Median d / Hodges–Lehmann | Won / tied / lost | Wilcoxon exact p (Holm) | Verdict |
|---|---|---|---|---|---|
| Q1: H(GPP) > 0 (beats the best of five) | **+0.184** [+0.064, +0.299] | +0.301 / +0.300 | 112 / 27 / 41 | 3.1 × 10⁻⁷ (6.3 × 10⁻⁷) | **keep** |
| Q2: (peak(GP) − peak(GPP)) / ref > −0.01 (non-inferior to GP) | −0.0036 [−0.0170, +0.0094] | 0.000 / 0.000 | 60 / 54 / 66 | 0.036 (0.036) | **inconclusive** |

- Q2: the shifted rank test is significant, but the lower bound of the interval (−0.017) lies below the margin (−0.01). The predeclared rule needs both for non-inferiority.

## Exploratory (effect sizes only)

**1. By method on test set 2** (180 selected graphs):

| Method | Nodes | Mean peak / ref | Median | Mean H | Share H > 0 |
|---|---:|---:|---:|---:|---:|
| GPP | 9 | **0.953** | 0.959 | +0.184 | 0.62 |
| GP (Part 1) | 113 | 0.950 | 0.957 | +0.198 | 0.67 |
| GPs (GP simplified only) | 65 | 0.948 | 0.957 | +0.207 | 0.67 |
| RS (Part 1) | 15 | 0.987 | 1.000 | −0.184 | 0.49 |
| rs10 | 5 | 0.978 | 0.981 | −0.087 | 0.56 |
| greedy_delta | 3 | 1.045 | 1.000 | −0.440 | 0.00 |
| best of six (five + GPP) | — | 0.934 | — | +0.403 | 0.62 |

**2. Pairwise, in points of peak** ((peak of the other − peak of GPP) / ref; positive = GPP lower):
- GPP against rs10: +2.5 [+1.5, +3.6], 65 / 90 / 25. Readable evolution beats the readable rule random search found.
- GPP against GPs: −0.5 [−1.8, +0.8], 59 / 55 / 66.
- GPP against greedy_delta: +9.1 [+7.3, +11.0], 126 / 30 / 24.

**3. Replication of P1.** The frozen GP rule on test set 2: mean H +0.198 [+0.081, +0.311], 121 / 25 / 34, mean peak / ref 0.950. On test set 1 it scored +0.249.

**4. Simplification alone** takes GP from 113 to 65 nodes with the same training fitness. The test peak barely moves (0.950 → 0.948). The result is still unreadable, so the pressure has to act during evolution.

**5. By size and family** (GPP, mean H with its 95 % interval):

| Group | Graphs | Mean H | Mean peak / ref | Below / above ref |
|---|---:|---|---:|---|
| n = 50 | 60 | +0.134 [−0.112, +0.361] | 0.949 | 60 % / 27 % |
| n = 100 | 60 | +0.222 [+0.043, +0.394] | 0.964 | 58 % / 23 % |
| n = 200 (never trained on) | 60 | +0.197 [+0.000, +0.375] | 0.946 | 68 % / 18 % |
| layered | 36 | +0.355 [+0.074, +0.593] | 0.939 | 69 % / 14 % |
| pumpkin | 36 | +0.236 [−0.070, +0.496] | 0.945 | 64 % / 25 % |
| cells1 | 36 | +0.188 [−0.085, +0.432] | 0.972 | 42 % / 17 % |
| randwire | 36 | +0.154 [+0.030, +0.273] | 0.944 | 75 % / 25 % |
| cells3 | 36 | −0.010 [−0.346, +0.301] | 0.967 | 61 % / 33 % |

**6. Do-no-harm.** On the 38 rejected candidates, where the best of five is already optimal or certified, GPP alone is worse on 12 (32 %). Its mean peak / ref there is 1.017 and its worst is 1.11. GP alone is worse on 10 (26 %). Both belong in a best-of-six, never alone.

**7. Real networks.**
- GoogLeNet and DARTS: every method stays at the optimum.
- RandWire-WS: GPP stays at the best of five (3,824 KiB), while GP reaches 3,585 KiB (optimum 3,346). Readability costs the one real-network gain.

**8. Cost.**
- Median µs per order at n = 50 / 100 / 200: GPP 13 / 25 / 51, greedy_delta 10 / 18 / 36, GP 59 / 109 / 246.
- GPP is about 1.4× greedy_delta and about 4.5× faster than GP.

**9. The trade-off over α** (every run-best on test set 2; `res/parsimony/tradeoff.csv`, figure `fig/tradeoff.svg`):

| α | Runs | Nodes, median [range] | Test peak / ref, median [best, worst] | Median of mean H |
|---|---:|---|---|---:|
| 0 (Part 1) | 30 | 70 [25, 155] | 0.962 [0.937, 0.993] | +0.058 |
| 0.0001 | 10 | 29 [23, 45] | 0.972 [0.945, 1.000] | −0.045 |
| 0.0003 | 10 | 22 [9, 29] | 0.970 [0.947, 1.003] | −0.014 |
| 0.001 | 30 | 9 [5, 17] | 0.971 [0.950, 0.995] | −0.008 |
| 0.003 | 10 | 5 [3, 9] | 0.979 [0.958, 1.015] | −0.087 |

- The price cuts the median rule from 70 to 9 nodes at a cost of about 0.9 points of peak for the median run.
- Below α = 0.001 the rules grow, but the median test peak does not improve.
- At α = 0.003 the rules collapse to 3–5 nodes. Several of them are the rs10 family, −(FREE + BLEVEL), which loses ground.
- Validation still matters. The median α = 0.001 run is worse than the best of five on mean H, but the run chosen on validation (0.953) is among the best of its arm (best 0.950).

**10. Test set 1** (the graphs of Part 1). GPP mean peak / ref 0.940 (H +0.199), GP 0.943 (+0.249), GPs 0.942 (+0.254), rs10 0.956 (+0.117). On these graphs the 9-node rule has the lower mean peak.

## What Part 2 adds to the thesis

1. **A readable, adoptable heuristic.** Three features and nine nodes, a few lines of code in any compiler's scheduler. It costs about 1.4× greedy_delta and lowers the peak below the best of five on unseen graphs of every size tried.
2. **An explanation.** The rule says *why* it works: rank by the relative memory change, scaled by the remaining path length. This is the structural signal (BLEVEL) that Part 1 found in every evolved rule, now in a form a reader can check.
3. **The cost of readability, measured.** The α sweep maps rule size against test peak. Readability costs under one point of peak, but the one real-network gain of the 113-node rule is lost.
4. **Replication.** P1 holds on a second fresh test set.

## Limits

- **Q2 is open.** Test set 2 cannot tell whether the 9-node rule stays within 1 % of the 113-node rule. Test set 1 favours the 9-node rule; test set 2 slightly favours the 113-node rule.
- **Do-no-harm.** GPP alone is worse than the best of five on 32 % of the graphs with no headroom.
- **The α sweep is exploratory.** It has 10 runs per α, and α = 0.001 was chosen before the sweep, not tuned by it.
- The other limits of Part 1 still apply: synthetic graphs, families not held out, bound-based H on 36 graphs, and a novelty claim from a web search only.

## Next steps

- Evolve a small portfolio (best-of-k) of readable rules, with a fitness that rewards only the gain over the existing heuristics. This targets the do-no-harm gap and the RandWire-WS loss.
- Hold out families during training, and add `torch.fx` exports.
- Compare with WeightedS++ (Lamprou et al.), which is also a readable sorting key.
