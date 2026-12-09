# Pre-registration: GP-evolved priority rules for peak-memory operator ordering (2026-12-09)

Written and committed before the confirmatory GP runs and before any test graph is generated. The harness (`gp.cpp`) and the analysis (`analyse.py`) are committed with this file.

## Why this study

Every method in the pilot searches per graph. Production compilers do not: PyTorch Inductor and XLA run a few fixed heuristic orders and keep the one with the least estimated peak (design doc, section 5). A better heuristic is the change a compiler can actually adopt, because it costs one pass.

Genetic-programming hyper-heuristics (GP-HH) evolve such heuristics as priority rules. They are established for job-shop and project scheduling (Branke, Nguyen, Zhang, Mei; Đurasević and Jakobović; at PWr, Myszkowski and co-authors on multi-skill RCPSP). Stephenson et al. (PLDI 2003) evolved compiler priority functions, but not for memory-aware scheduling.

Novelty check (web search 2026-12-09, see `RESEARCH.md`): no GP-evolved priority rule for peak-memory operator ordering was found.
- MoSAIC (arXiv 2610.15205) learns DAG list-scheduling rules from optimal schedules with Bayesian optimisation and an LLM, for makespan only.
- Lamprou et al. (arXiv 2611.36304) hand-design sorting keys (WeightedS++) for sequential peak memory of task graphs. They use no learning.
- Scopus / DBLP confirmation is still due before the thesis states it.

## Question

Can one priority rule, evolved by GP on training graphs and then frozen, order unseen graphs in one pass with a lower peak than the best of the five production-style heuristics?

## Rule language and scheduler (`gp.cpp`)

- List scheduler: at each step, run the ready op with the least priority.
  - Priorities within a relative 1e-9 count as equal.
  - Ties go to the smaller output, then the lower id, as in `order_greedy`.
  - A non-finite priority ranks last.
  - Self-test: the rules `OUT` and `OUT − FREE` reproduce `greedy_small` and `greedy_delta` order for order on 186 graphs.
- Terminals (12) for a ready op v. Size terminals are divided by the graph's mean op size, so a rule does not depend on the unit.
  - OUT: output size of v.
  - FREE: inputs freed by running v.
  - IN: all input sizes.
  - CREDIT: Σ size(u) / (consumers of u still to run), over the inputs u.
  - NSUCC: number of consumers.
  - UNLOCK: consumers that become ready when v runs.
  - SUCCOUT: output sizes of the consumers.
  - BLEVEL and TLEVEL: longest path to an output and from an input, each divided by the longest path.
  - CUR: memory held now.
  - PEAK: peak so far.
  - READY: number of ready ops.
  - One ephemeral random constant in [−1, 1).
- Functions: +, −, ×, protected ÷ (|b| < 1e-9 gives 1), min, max.

## GP (fixed here; ECJ / Koza-style defaults, not tuned)

- Generational GP. Population 500, 50 generations, one elite.
- Initialisation: ramped half-and-half, depths 2–6.
- Tournament size 7.
- Subtree crossover 0.85, subtree mutation 0.10 (grow, depth ≤ 4), reproduction 0.05.
- Node choice: an internal node with probability 0.9 (Koza).
- Maximum depth 8: a deeper child is replaced by its parent.
- Fitness: mean over the training graphs of peak(rule) / ref, where ref = the best of the five production heuristics (stock, BFS, DFS reverse post-order, post-order from the outputs, greedy_delta). Lower is better. Ties go to the smaller tree.
- 30 independent runs, run seeds `hash_mix(hash_mix(0x6770, hash_str("gp")), run)`, runs 0–29. Each run returns its best-of-run rule by training fitness.
- Evaluations per run: 500 + 49 × 499 = 24,951 rules, each evaluated on all training graphs.

**Control RS** (random search over rules): the same number of rule evaluations, drawn from the GP's own initial distribution (ramped half-and-half, depths 2–6), best by training fitness. 30 runs with seeds `hash_str("rs")`. RS and GP differ only in evolution.

## Graph sets

All sets use the five families with ordering freedom: pumpkin, layered, randwire, cells1 and cells3. The three size distributions are uniform, skewed and shapes. Chain is left out because it has no freedom.

- **Training (90 graphs):** the pilot's tuning graphs, master seed 1, tags u00–u02, at n = 50 and 100. The pilot never scored a method on them. Hashes match `results/instances.csv` (self-test prints one).
- **Validation (60 graphs):** master seed 20261208, tags v00–v01, n = 50 and 100. It is used only to choose one rule from the 30 run-bests.
- **Test (fresh):** master seed 20261209, tags g00, g01, …, at n = 50, 100 and 200. Size 200 never occurs in training.
  - Per cell (family × n × distribution), candidates are taken in order. The first 4 with headroom (ref > low) are selected, from at most 30 candidates per cell. That gives at most 180 graphs.
  - low = the exact optimum if the done-set DP finishes within 500,000 states (the E1 cap); otherwise the certified bound `lb_trap`.
  - Rejected candidates (no headroom: best-of-5 is optimal or certified) are kept for the do-no-harm check.
- **Real networks:** GoogLeNet, DARTS and RandWire-WS (`graphs/`). Exploratory, no selection.
- **Freshness check**, reported in RESULTS.md: no test graph hash may occur in `results/instances.csv`, in the training or validation sets, or in the leximax-confirm fresh graphs.

## Rule selection and freezing

- From the 30 GP run-bests, choose the one with the smallest validation fitness. Ties within 1e-12 go to the smaller tree, then the lower run index. This rule is called **GP**. RS is chosen the same way.
- `res/rules.txt` is written by `python analyse.py select` and holds GP, RS, all 60 run-bests, and `delta` (= `OUT − FREE`, a check that it equals greedy_delta on every test graph).
- `res/rules.txt` is committed before `gp test` runs.

## Metric and contrasts (unit = test graph)

- H = (ref − peak) / (ref − low). It can be negative: worse than the best of five. When low = `lb_trap`, H is a lower bound on the headroom closed.
- Rules are deterministic, so there are no seeds: one value per graph.

Confirmatory contrasts (Holm over the two, family-wise α = 0.05):
- **P1:** H(GP) > 0. One frozen rule beats the best of five production heuristics. d = H(GP).
- **P2:** H(GP) − H(RS) > 0. Evolution beats random search over the same rule language with the same budget.

For each contrast:
- One-sided Wilcoxon signed-rank on d, Pratt zero handling, exact null distribution (`analyse.py`, the same code as leximax-confirm).
- 95 % percentile bootstrap of the mean d over graphs: 10,000 replicates, `random.Random(20261209)`.
- Hodges–Lehmann estimate and win / tie / loss.

**Decision** (design doc section 3, minimum effect of interest 0.05):
- **keep:** the interval lies above 0 and the Holm-adjusted p < 0.05. If the interval lies inside (0, 0.05), the verdict is still keep, and RESULTS.md says the effect is below the minimum effect of interest.
- **drop:** the interval lies below 0.05 and is not above 0.
- **inconclusive:** otherwise. This includes an interval above 0 with Holm p ≥ 0.05.

## Exploratory (effect sizes and intervals only, no p-values)

1. H by size (50 / 100 / 200) and by family, including size 200, which was never trained on.
2. All 30 GP and 30 RS run-bests on the test set: the distribution of mean H, and how many of the 30 have mean H > 0. This shows whether the result depends on the one selected rule.
3. Best of six (the five heuristics plus GP): mean max(0, H(GP)) and the share of graphs improved.
4. Do-no-harm: on rejected candidates, the share where peak(GP) > ref, and the mean peak / ref.
5. Real networks: peak(GP) against ref and the optimum.
6. Time per order (µs): GP against greedy_delta.
7. Anchor: GA with random keys and a random 10-step exact window, 100 evaluations per operation, 3 seeds, on the selected test graphs. Reported: its H, the share of its gain that GP's single pass reaches, and the time ratio.
8. GP against greedy_delta alone (one pass against one pass).
9. Which terminals the selected rule and the 60 run-bests use.

## Pilot disclosed

Before this file was written:
- Two GP runs at population 200 × 50 generations, two at 500 × 60, and two RS runs at 200 × 50, on the training and validation sets only.
- Results: training fitness GP 0.951–0.968 and RS 0.986–0.988; validation GP 0.953–0.992. For comparison, greedy_delta alone scores 1.031 on training and 1.053 on validation.
- The pilot set the population size and showed that validation fitness varies between runs, which is why a validation set is used.
- No test graph existed then. The pilot files are in `res/pilot*`.
