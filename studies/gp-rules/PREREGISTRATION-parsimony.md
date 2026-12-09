# Pre-registration addendum: parsimony pressure for a readable rule (2026-12-09)

Written and committed before the parsimony runs and before test set 2 is generated. Everything not named here is as in `PREREGISTRATION.md`: rule language, list scheduler, GP operators and settings, training and validation graphs, the metric H and the decision rule for superiority.

## Why

The rule chosen in the first study (GP = run 7) beats the best of five production heuristics (P1: keep), but it has 113 nodes and nobody can read it. A compiler engineer will not adopt a heuristic they cannot read, check or explain. The thesis also needs to say *why* a rule works, not only *that* it works.

Simplification alone is not enough. The editing step below takes the GP rule from 113 to 65 nodes with the same training fitness (pilot). The pressure has to act during evolution.

## Question

Does GP with parsimony pressure find a rule that a person can read (at most 15 nodes) and that still beats the best of five on fresh graphs? How much peak does readability cost against the 113-node rule?

## What changes

**Parsimony pressure (linear size penalty).**
- Selection minimises training fitness + α × size. This applies to the tournament, the elite and the best-of-run rule. Size is the number of nodes.
- Confirmatory α = 0.001 per node. A node has to buy 0.1 % of the mean peak on training, so every 10 extra nodes must lower the mean peak by 1 %. The 113-node rule would pay 0.113, more than its whole training gain over greedy_delta (1.031 − 0.943 = 0.088).
- This is the classic parsimony coefficient (Koza 1992; Zhang and Mühlenbein 1995). Covariant parsimony (Poli and McPhee 2008) and double tournament (Luke and Panait 2002) were not used: they control bloat but do not aim at a fixed readability target.
- With α = 0 the code path is the plain GP. The self-test checks this, and plain GP run 0 rerun with the new code reproduces the committed run exactly.

**Simplification (editing) of each run-best, on the training set, before validation.**
- One step replaces a function node by one of its two subtrees or by the constant 0 or 1, or folds a subtree without terminals into its value.
- Take the first step, in prefix order of the node, that leaves the training fitness no worse. Repeat until no step qualifies.
- Every step shrinks the tree, so the result is never larger and never worse on training. It can change the rule's behaviour on unseen graphs; validation and test see the simplified rule.

**Runs.**
- 30 runs at α = 0.001, runs 0–29. Run seeds `hash_mix(hash_mix(0x6770, hash_str("gpp")), run)`; they do not depend on α.
- Population 500, 50 generations: the same 24,951 evaluations per run as the plain GP.

**Selection and freezing.**
- From the 30 simplified run-bests, choose the smallest validation fitness + α × size. Ties within 1e-12 go to the smaller tree, then the lower run. This rule is **GPP**.
- `python analyse.py select-parsimony` writes `res/parsimony/rules.txt` with:
  - GPP;
  - the frozen GP, RS, rs10 and gp00–gp29 from `res/rules.txt`;
  - GPs, the GP rule after simplification only;
  - every parsimony run-best;
  - `delta` as the greedy_delta check.
- The file is committed before `gp test` runs on test set 2.

**Exploratory α sweep.** α = 0.0001, 0.0003 and 0.003, runs 0–9 each, the same seeds. Together with α = 0.001 and the plain GP (α = 0) it maps the trade-off between rule size and peak.

## Test set 2 (fresh)

- Master seed 20261210, tags h00, h01, ….
- Same cells and selection rule as test set 1: the first 4 candidates with headroom per cell, at most 30 candidates per cell. The exact DP is capped at 500,000 states, else `lb_trap`. Plus the three real networks.
- Freshness: no graph hash may occur in `results/instances.csv`, the leximax-confirm fresh graphs, the training or validation sets, or test set 1.
- A new set is needed because test set 1 has been seen. Test set 1 is still regenerated and scored for comparison with `RESULTS.md` (exploratory).

## Confirmatory contrasts (unit = graph of test set 2; Holm over the two, family-wise α = 0.05)

**Q1: H(GPP) > 0.** The readable rule beats the best of five. d = H(GPP).
- Tests and decision as P1: one-sided exact Wilcoxon (Pratt) and a 95 % percentile bootstrap of the mean, 10,000 replicates, seed 20261209.
- keep / drop / inconclusive with minimum effect 0.05.

**Q2: GPP is non-inferior to GP.** d = (peak(GP) − peak(GPP)) / ref, margin 0.01: GPP may lose at most 1 % of the best-of-five peak.
- One-sided exact Wilcoxon on d + 0.01 (Pratt). 95 % percentile bootstrap of the mean d.
- **non-inferior:** the lower bound > −0.01 and the Holm p < 0.05.
- **inferior:** the upper bound < −0.01.
- **inconclusive:** otherwise.
- Q2 uses peak / ref, not H, because the mean of H is heavy-tailed (`RESULTS.md`, item 10) and a margin needs a scale in peak units. The margin keeps at least 80 % of GP's 5.7 % mean gain.

**Readability target** (descriptive, not a test): GPP has at most 15 nodes after simplification. It is reported as met or missed.

## Exploratory (effect sizes and intervals only)

1. Peak / ref and H by method on test set 2: GPP, GP, GPs, RS, rs10, greedy_delta, and the best of six with GPP.
2. GPP against rs10 (the readable rule random search found), against GPs, and against greedy_delta.
3. Replication of P1: the frozen GP rule on test set 2.
4. Simplification alone: the size of GPs and its test peak.
5. GPP by size (50 / 100 / 200) and by family.
6. Do-no-harm on the rejected candidates.
7. Real networks.
8. Time per order.
9. The terminals GPP and the 30 α = 0.001 run-bests use.
10. The trade-off over α: the size and test peak of every run-best, written to `res/parsimony/tradeoff.csv`.
11. Test set 1 regenerated: the same graphs and the same peaks for the old rules (a determinism check), and GPP's score there.

## Pilot disclosed

Before this file was written, on the training and validation sets only:
- **Seeds.** Runs 100 and 101, outside the confirmatory runs 0–29, at α = 0.001 and α = 0.0003, population 500 × 50 generations.
- **α = 0.001:** sizes 5 and 7, training 0.988 and 0.972, validation 0.991 and 0.961.
- **α = 0.0003:** sizes 15 and 17, training 0.971 and 0.961, validation 0.999 and 0.994.
- **Simplification of the GP rule:** 113 → 65 nodes, training fitness unchanged (0.94274).
- **Infix printer.** It printed `a / (b * c)` as `a / b * c`. It is fixed; the prefix `rule` column was always exact. The `infix` column in `res/evolve/` was written before the fix.
- **What the pilot decided.** It only confirmed that α = 0.001 gives readable rules that are not trivial. α = 0.001 was the intended price before the pilot. No test set 2 graph existed then. The pilot files are in `res/pilot_parsimony/`.
