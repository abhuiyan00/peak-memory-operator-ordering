# Experiment design — evolutionary operator ordering for peak memory (pilot)

Thesis: *Evolutionary algorithms for operator ordering to reduce peak memory usage*.
This document fixes the questions, the rules for deciding them, and the protocol **before** the search experiments run.
Results live in `results/*.csv`; the visual guide (the interactive lab in `lab/`, built to `lab/dist/index.html`) and the thesis figures (`guide/figures/*.svg`) draw every picture from those files.

## 1. Problem and memory model

A network is a directed acyclic graph of operations. Operation `v` outputs one tensor of size `s(v)`.
An order is legal if every operation comes after its inputs. All legal orders compute the same result.

Memory while step `t` runs = tensors still needed + the new output.
An input is freed after the step if that step was its last consumer. Graph outputs are never freed.
Peak = the largest step memory. Goal: the legal order with the smallest peak.

**Key fact used everywhere.** The memory of a step depends only on *which* operations are already done (the done set, an order ideal `D`) and on the operation that runs — not on the order inside `D`.
So an order is a path through the lattice of done sets, and its peak is the highest step on the path.
The toy graph has 29 done sets, 56 steps and 90 paths.

Limits of the model (threats to validity, section 9): one output per operation, no in-place operations, sum of live tensors instead of allocator arena size, simulated peak instead of the peak a compiler realizes.

## 2. What the literature review changed

Updated 2026-12-06 with a literature search of 2026-12-05. "Verified" = source page opened; "snippet only" = seen in search results, page not opened.

| Finding | Status | Consequence |
|---|---|---|
| REGAL (Paliwal et al., ICLR 2020) runs BRKGA with one random-key priority per operation and a topological decoder to minimise peak memory, 5000 evaluations per graph. | confirmed | The originally planned genome is prior art. It is the mandatory baseline. |
| qGOMEA (Guijt et al., SWEVO 2022): on real-world-like permutation problems a random linkage tree often matched the learned tree. | confirmed | Any linkage claim needs a size-matched random control. |
| Fomin, Koryabkin, Sheludko (arXiv 2610.23328, Oct 2026): stock orders are already optimal on most standard inference networks. All 16 MCU models (up to 134 ops) and all 7 YOLOs are certified optimal under the default order (peak = inputs + output of one op; "further savings require splitting tensors"). Server inference: 0 % gain in 21 of 22 configurations (BERT, GPT-2, Llama, ViT among them), DeepLabV3 10.0 %. Compiled training: median 1.3 %, max 7.6 % on CPU, up to 7.4 % on GPU (25 of 49 improved). Recomputation: 0 on tiny models, 5.2–6.1 % on ReDimNet for < 0.4 % extra MACs. | preprint, unreviewed; still v1, no venue (verified 2026-12-05) | Benchmarks must be branchy. Every study starts by measuring headroom. On standard real networks order alone has almost nothing to gain; stem peaks need fusion or tensor splitting (matches E8 and the 2026-12-05 exploration, section 10). |
| Exact methods: DP over done sets (Liberis & Lane 2019; Serenity, MLSys 2020), hierarchical DP (HMCOS, DAC 2022), fusion + ILP (Zhong et al., ICCAD 2023). They stall on large irregular graphs. | confirmed | Score against the exact optimum where it exists; show where the exact method stops. |
| Fomin et al. also give an exact CP-SAT cumulative model (91 of 94 queries solved, median 0.02 s, 3 timeouts at 120 s) and an exact "capacity search" (depth-first search over ideals with min-cut closure). | verified 2026-12-05 (v1) | The pilot's "exact wall" is a limit of the done-set DP, not of exact methods. CP-SAT / capacity search is a required exact baseline beyond the DP wall. Tried 2026-12-06 with an own CP-SAT model: it stalled at the same wall (section 11); the capacity search is untried. |
| Weighted peak-memory ordering is strongly NP-hard even on "pumpkins" (parallel chains between one source and one sink) and out-trees (Jin et al., arXiv 2312.13526). | confirmed; arXiv v1 only, venue unconfirmed (rechecked 2026-12-05) | The pumpkin family is a principled hard benchmark. Peak alone cannot compare partial schedules. |
| Partition crossover for permutations exists for sum-type objectives only (Chicano, Whitley, Ochoa, Tinós, PPSN 2024). Optimal recombination for permutation problems exists, including makespan, a max objective (Eremeev & Kovalenko, survey; Kovalenko 2016). No recombination for precedence-constrained peak-memory schedules was found. | web search 2026-11-17 and 2026-12-05; Kovalenko 2016 metadata verified, its makespan coverage snippet only | C2 partly survives: claim only "first PX-style recombination for precedence-constrained peak-memory schedules". Confirm in Scopus / DBLP before submission. |
| GOMEA / linkage EA on precedence-constrained orders: only permutation GOMEA on flowshop (no precedence), hybrid linkage learning for permutations (HLL: Przewozniczek et al., GECCO 2021 companion) and MO-P3 for process planning with a binary encoding were found. | web search 2026-12-05 (HLL verified) | C4 survives. The direction-flip linkage test (section 10) is an empirical-linkage idea: cite HLL. Confirm in Scopus / DBLP before submission. |
| Exact-subproblem LNS on precedence-constrained scheduling is established (LSSPER: Palpant, Artigues, Michelon, Annals of OR 2004, CP/MIP re-solve on RCPSP), and so are DP-searched exponential neighbourhoods (dynasearch: Congram, Potts, van de Velde, 2002). HMCOS and Zhong et al. partition the graph and solve parts exactly, but not inside an EA. | LSSPER verified 2026-12-05; dynasearch snippet only | C3 (exact window inside an EA) is novel only within peak-memory scheduling. Cite LSSPER and dynasearch as the origin of the idea. |
| SwapAdvisor (Huang, Jin, Li, ASPLOS 2020) evolves operator schedule, memory allocation and swap decisions together with a custom GA. Shobaki et al. (ACM TACO 2022) compare ACO with exact branch-and-bound for register-pressure (max-live, a peak) DAG sequencing; ACO wins on large instances where branch-and-bound times out. The same ACO runs in parallel on a GPU, 27× faster (Shobaki et al., CGO 2024). | SwapAdvisor: abstract checked 2026-12-05; Shobaki TACO 2022 and CGO 2024: verified 2026-12-05 (CGO DOI unverified) | "No EA since REGAL" is wrong. The nearest metaheuristic prior art for a peak-type DAG objective is SwapAdvisor (GA, with swapping, so a different objective) and Shobaki's ACO (a bottleneck objective, metaheuristic against exact): both must be cited. |
| Production compilers take a best-of over a few heuristic orders and never search: PyTorch Inductor and XLA keep the order with the least estimated peak from a small fixed set (section 5); TFLite Micro and ExecuTorch planners place tensors for a fixed order and never reorder; IREE has a `min-peak-memory` partitioning favour (12 vs 22 MB transients on JAX MNIST training), with live-range reordering listed as future work; ONNX Runtime offers execution orders DEFAULT / PRIORITY_BASED / MEMORY_EFFICIENT; TVM Relax `StaticPlanBlockMemory` plans storage only. | sources read 2026-12-05 (main branches); XLA GPU path, ONNX Runtime and TVM snippet only | Best-of is the right production reference. Section 5 states which compiler sets it covers and which equivalences are unchecked. |
| Fomin et al.: PyTorch Inductor's regenerated program misses its own predicted peak in 22 of 54 CPU configurations. A TFLM-style greedy arena exceeds the live peak: MNASNet-0.5 163.8 vs 131.1 KB (+25 %), MobileNetV1-0.25 64.5 vs 55.3 KB (+17 %). | verified 2026-12-05 (v1) | A simulated peak may not be realized by a compiler: construct-validity threat (section 9). |
| Related numbers: Serenity's DP order 1.68× smaller peak than TFLite, 1.86× with graph rewriting. OLLA: ordering alone 22.5 % average against PyTorch, joint ordering + placement 30.4 % (batch 1). Pisarchyk & Lee: greedy-by-size offsets for a fixed order equal the lower bound on 5 of 6 networks, DeepLabV3 +7.7 %. msf-CNN (NeurIPS 2025): patch-based fusion on MCUs, 50 % less RAM than MCUNetV2 / StreamNet. LATTICE (arXiv 2607.17422, v3): NPU memory-pressure-aware topological scheduling, 18.3 % peak cut against the best baseline. Selvitopi et al. (arXiv 2511.02257): reordering lattice-QCD tensor contractions, up to 2.1× peak cut. | verified 2026-12-05 (LATTICE, Selvitopi: abstract only) | Ordering gains are real but depend on the graph; fusion and placement are separate levers. |
| No 2024–2026 learned (GNN / RL / LLM) method for peak-memory operator ordering beyond NTO (Gagrani et al., NeurIPS 2022) was found. | web search 2026-12-05 | NTO stays the only learned reference. |
| Fomin et al. also give "trap" lower bounds, each a series of minimum cuts, that certify 94 % of their held-out graphs optimal. | verified on arXiv 2026-11-17 (v1, unreviewed) | Implemented (section 5): certified bounds replace the loose bound, so graphs beyond the exact wall can be scored. |

## 3. Research questions, candidate contributions, decision rules

Each candidate must survive its own experiment against a named control inside the same algorithm skeleton.
Primary metric: **headroom closed** `H = (ref − peak) / (ref − opt)`, where `ref` is the best production-style heuristic and `opt` the exact optimum (`H = 1`: optimum, `H = 0`: no better than the heuristic).
Decision uses the 95 % bootstrap interval of the paired difference in `H`, minimum effect of interest 0.05: interval above 0 → **keep**; interval below 0.05 → **drop**; otherwise **inconclusive**, carried to the main study. A contrast whose method completed fewer than 10 generations is **not scored** (section 6). The code applies "keep" first, so an interval inside (0, 0.05) counts as keep; the main study should state that case explicitly and require the Holm-adjusted p below 0.05 as well (no current verdict depends on either point).

| ID | Question | Candidate | Control (same skeleton) | Experiment |
|---|---|---|---|---|
| RQ0 | Is the simulator right? | — | brute force over all 90 toy orders | E0 |
| RQ1 | Where is there anything to gain, and where do exact methods stop? | — | chain family (no freedom) | E1 |
| RQ2 | Does a peak-only fitness blind the search? | **C1** leximax: compare whole sorted memory profiles | accept-equal peak-only; profile-sum tie-break | E2 |
| RQ3 | Evolve priorities or orders? | — | one GA skeleton, only encoding + crossover differ; BRKGA as external baseline | E3 |
| RQ4 | Does stitching orders at shared done sets help? | **C2** PX-peak | PPX; "copy better parent"; "random block choice" | E4 |
| RQ5 | Is there linkage, and does knowing it help? | **C4** gene-pool optimal mixing with structural / learned groups | size-matched random groups; single-operation groups | E5 |
| RQ6 | Does an exact re-solve around the peak pay off? | **C3** peak-window exact LNS | random-window LNS; LNS without EA | E6 |
| RQ7 | Which ingredient carries the result? | all | leave-one-out and add-one-in; BRKGA reference | E7 |

Six confirmatory contrasts (Holm-corrected, family-wise α = 0.05): leximax vs accept-equal · PX-peak vs PPX · structural vs random groups · learned vs random groups · peak-window vs random-window · full method vs BRKGA.
Everything else is exploratory and reported as effect sizes with intervals, without p-values.

Early evidence, stated honestly before the runs:
- C2 was brute-forced on 11,400 parent pairs: the child is always legal, equals the best of all `2^q` splices, and is never worse than the better parent. Strict gain was 0.3 % of pairs with random parents and 6–7 % with local-optimum parents on layered graphs. Expectation: modest.
- C1 removed every plateau on the toy graph but did not help a hill climber there; accepting equal moves did better. Expectation: likely negative.
- C3 works by hand on the toy (15 → 14 with a 4-step window). Expectation: positive.
- C4 unknown; prior art suggests random groups may match.

## 4. Graphs

Seeded generators, every graph with one source and one sink, created branch by branch so that creation order ("stock") is a legal order:

| Family | Structure | Role |
|---|---|---|
| chain | no freedom | negative control: every method must return the same peak |
| pumpkin | 4 parallel chains | the toy generalised; strongly NP-hard family |
| layered | layers of width 4, 1–2 inputs from the previous layer, 30 % skip edges | NTO-style synthetic graphs |
| randwire | Watts–Strogatz ring (k = 4, p = 0.75), edges low → high | RandWire-style irregular wiring |
| cells1 | stacked cells, one joint operation between cells | decomposable best case (every order passes the joints) |
| cells3 | stacked cells, three joint operations | same cells, decomposition removed |

Sizes 24, 50, 100, 200 operations. Three tensor-size distributions: uniform 1–9; skewed powers of two 1–64; "shapes" (CNN-like funnel).
10 test + 3 tuning instances per cell (family × size × distribution): 936 graphs. Instance ids and seeds are in `results/instances.csv`.

**Retention rule (frozen before any search method ran).** A cell is kept if every test instance was solved exactly and the best production heuristic is above the optimum on at least half of them.
**Tier rule.** Per size, each family's retained cell with the largest mean headroom, then the three families with the largest headroom:

| Tier | Size | Cells (from `results/tiers.csv`) | Instances × seeds | Budget (full evaluations) |
|---|---|---|---|---|
| S | 24 | layered-skewed, pumpkin-skewed, randwire-uniform | 10 × 10 | 10,000 |
| M (confirmatory) | 50 | randwire-skewed, cells3-uniform, layered-skewed | 10 × 10 | 25,000 |
| L (exploratory) | 100 | layered-skewed, cells3-uniform, pumpkin-uniform | 5 × 5 | 100,000 |

Headline numbers are always given with the retained share; heuristic-versus-optimum numbers are reported on the unfiltered set.

**Real networks** (`graphs/*.txt`, written by `node graphs/make.mjs` from the published definitions; one node per layer, ReLU and batch norm folded into the layer before, float32, batch 1, sizes in KiB):

| Graph | Ops | Source | Note |
|---|---|---|---|
| GoogLeNet (Inception v1), 224 × 224 | 83 | Szegedy et al., CVPR 2015, Table 1 | LRN omitted as in Table 1 |
| DARTS (DARTS_V2), ImageNet mobile setting: 14 cells, C = 48 | 186 | Liu et al., ICLR 2019; genotype and `NetworkImageNet` from github.com/quark0/darts | one node per module; SepConv internals not modelled |
| RandWire-WS(32, 4, 0.75), small regime, C = 78 | 105 | Xie et al., ICCV 2019, Table 1 | the random graphs are one seeded sample of the paper's generator |

They are not framework exports: shapes come from the papers' layer tables. A `torch.fx` export of the same networks (needs Python) is the check the main study should add.

## 5. Methods

Reference orders (no search): stock (creation order), layer order (BFS), depth-first reverse post-order, post-order from the outputs, greedy list scheduler (grow memory least). **best-of** these five is the only headline reference. It mirrors production compilers, which also keep the best of a few heuristic orders (sources read 2026-12-05, reference 16):
- PyTorch Inductor (`reorder_for_peak_memory`, on by default) keeps the order with the least estimated peak among stock, LPMF (greedy "least peak memory first"), BFS and DFS.
- XLA's `DefaultMemoryScheduler` keeps the best of List, DFS and PostOrder, scored by the HeapSimulator; a BFS scheduler exists but is not in the default. On GPU XLA uses the latency-hiding scheduler under a memory limit (snippet only).
- Neither runs an exact method or a search.

Our best-of covers XLA's default set only if XLA's List scheduler ≈ our greedy, and Inductor's set only if LPMF ≈ our greedy (and their BFS / DFS ≈ ours). These equivalences are **unchecked**. XLA also scores by heap simulation (an arena), Inductor by its own estimate, this pilot by the sum of live tensors.
Exact: DP over done sets, pruned by best-of, split at forced cuts (done sets every order passes). A segment wider than 256 operations (the DP's bit mask) ends the solve as "not solved", like the state cap. The DP's wall is not the wall of exact methods: the CP-SAT cumulative model of Fomin et al. solves 91 of 94 of their queries (median 0.02 s), and their capacity search is also exact. An own CP-SAT cumulative model, tried 2026-12-06, proved no E8 graph beyond the DP wall and never raised the bound above `lb_trap` (section 11); the capacity search is untried.
Lower bounds (no search, `cut_bounds` in `src/exact.hpp`): the simple bound (inputs + output of one operation; all graph outputs), the event-cut bound and the forward and reverse trap bounds of Fomin et al. Each inner problem — the least memory held over done sets between two given sets — is one minimum cut (minimum-weight closure); the trap bounds take a greedy pass of n admissions, which is exact because the values only fall as the done set grows. Certified bound = max(simple, forward, reverse); self-test t29 checks every cut against brute force and the order cut ≤ trap ≤ optimum. On the toy all bounds give 12 (optimum 13).
Graph files: `peakmem solve <graph.txt>` reads a graph (one op per line: name, size, inputs), runs the heuristics, the bounds and the exact DP, and, where the DP cannot finish, a portfolio (beam search, random exact window, BRKGA, the full mixing method); it prints the result and writes the best order with its memory profile per step.

Budget-matched baselines: random search, randomised greedy multi-start, restarted local search (insertion moves), beam search over done sets (width-limited DP), BRKGA (random keys + priority decoder).
One GA skeleton for all encoding comparisons (same initial sampler, selection, replacement, mutation rate): keys + uniform crossover, orders + PPX, orders + PX-peak, plus the two PX controls.
GOMEA skeleton for C4: implicit re-encoded keys, linkage tree by UPGMA, gene-pool optimal mixing, simplified forced improvement.
C3 and C2 are switches available in both skeletons.

Parameters are literature defaults recalled from the BRKGA and pGOMEA papers and **must be checked against the papers before the thesis cites them**. Every population method runs at the same two population sizes and both are shown; no method is tuned on test instances.

## 6. Cost accounting

One counter (`Eval`) for every method. Unit: one step evaluation `memory(D, v)`.
- Full evaluation of an order: `n` steps.
- Exact window or beam search: the DP transitions examined.
- PX-peak child: charged `n` (conservative, against the own method); a sensitivity run charges 0.
- A mixing trial costs `n` even when the decoded order is unchanged (building a candidate is work); the no-op share is reported. An earlier draft left no-ops free: converged populations then spun almost without cost and a run took hours, which a self-test now forbids.
- Known inconsistency (audit 2026-11-17): the GA drops a child identical to an existing order *without* charge, while a GOMEA no-op is charged `n`. Keys decode many children to existing orders (57–67 % of single-key resamples change nothing, E3), so the GA gets extra selection steps per evaluation. This can tilt comparisons between GA variants whose duplicate rates differ (C2: a PX-peak child often equals its better parent; keys against orders in E3) and the GA-versus-GOMEA rows of E7. Main study: charge duplicates like no-ops, or report the duplicate share and run both accountings.
Charts use *equivalent full evaluations* = steps / `n`. Wall-clock is secondary and noisy.
A population method that completes fewer than 10 generations in a cell is flagged, not scored; the figures and the verdict table apply this rule since 2026-11-17.

## 7. Statistics

- Unit of analysis: the graph instance. Seeds are collapsed to one value per (method, instance) before any test; seeds are never treated as independent instances.
- Per confirmatory contrast: Wilcoxon signed-rank on instance-level paired differences of mean `H` at the full budget (Pratt zero handling), Holm correction over the six tests.
- Reported with every contrast: Hodges–Lehmann median difference, 95 % two-level bootstrap interval (instances, then seeds), win / tie / loss over instances, per-instance Vargha–Delaney A12 summarised by its median.
- Anytime behaviour: multi-target ERT / ECDF (gap targets 10 %, 5 %, 1 %, 0 %), only on instances that budget-matched random search does not already solve in 90 % of runs.
- The pilot is hypothesis-generating. Confirmation needs fresh instances in the main study; the pilot reports between-instance and between-seed variance so that the main study can be sized.

## 8. Reproducibility

Build and run (PowerShell, from the project folder): `.\build.ps1`, then `.\peakmem.exe selftest`, in Git Bash `./peakmem.exe run all | tee results/run_log.txt` (Windows PowerShell's `Tee-Object` writes UTF-16, which the build cannot read; the run log records the time per experiment; `--quick` for a short smoke run), then `cd results && sha256sum *.csv run_log.txt > SHA256SUMS`, then `node guide\build.mjs` (figures and `guide/lab-data.json`; it refuses to build if a file no longer matches `SHA256SUMS`, which turns the check for silent disk damage into an exact one), then in `lab`: `npm install`, `npm test`, `npm run build`. `node graphs\make.mjs` rewrites the real-network graphs; `.\peakmem.exe solve graphs\randwire_ws_small.txt --out order.csv` orders one graph file.
A CSV whose write fails (disk full, failing drive) now stops the run instead of leaving a truncated file.
`peakmem run all --seed 1` regenerates every CSV. Seeds derive from names (`hash(master, instance id, method name, run)`), so adding a method or instance never changes other rows.
Runs are single-threaded; threads only spread runs; output with 1 and 8 threads is byte-identical (checked).
Own random generator (splitmix64, pinned by a known-answer test) instead of `<random>` distributions, whose output differs between library versions.
Self-tests run before every experiment and abort on failure; an independent checker re-simulates every final order (`legal`, `peak ≥ optimum ≥ certified bound`), so every run also tests the bounds.

## 9. Threats to validity

- **External.** The search experiments E2–E7 use synthetic graphs with abstract tensor sizes. E8 adds three real networks (GoogLeNet, DARTS, RandWire-WS), built from the papers' layer tables at layer granularity, not exported from a framework; NASNet-A, HRNet and transformer blocks via `torch.fx` / `timm` export remain for the main study.
  Fomin et al. find almost no reordering headroom on standard real networks (section 2: 0 % in 21 of 22 server inference configurations, compiled training median 1.3 %). Usefulness on real networks is therefore limited to irregular wiring and, possibly, training graphs.
- **Construct.** Simulated peak, not allocator arena size; HMCOS reports cases where the two rank schedules differently. Size of the gap: in the 2026-12-05 exploration a greedy-by-size arena is 0–17 % above the live-peak optimum, and 0–3 % when the order is chosen for the arena (section 10). In the literature a TFLM-style greedy arena exceeds the live peak by 25 % (MNASNet-0.5) and 17 % (MobileNetV1-0.25) (Fomin et al.), while greedy-by-size offsets reach the lower bound on 5 of 6 networks (DeepLabV3 +7.7 %; Pisarchyk & Lee). Arena scoring is in progress (section 11). One output per operation, no in-place operations (the exploration found in-place and zero-copy concat ≈ 0 on the live peak).
- **Construct: realization.** A simulated peak need not be realized by a compiler: PyTorch Inductor's regenerated program misses its own predicted peak in 22 of 54 CPU configurations (Fomin et al., unreviewed preprint). The pilot never runs an order in a real runtime.
- **Conclusion.** Small pilot: few instances per cell; kill rules use intervals, not significance alone. Tier S is close to trivial (methods saturate) and serves ground truth, not ranking.
- **Internal.** Narrow graphs are cheap for the exact DP (hundreds to thousands of done sets at 100–200 operations), so on them an EA can at best match a method that is orders of magnitude cheaper. Claims about usefulness are limited to graphs beyond the exact wall. That wall is the done-set DP's: CP-SAT and capacity search are exact and may reach further (Fomin et al.: 91 of 94 queries, median 0.02 s), so "beyond the wall" claims need an exact baseline. An own CP-SAT model hit the same wall on the E8 graphs (section 11); the capacity search remains to be tried.
- **Selection.** Dropping no-headroom cells biases any EA-versus-heuristic number upward; the rule was frozen first and the retained share is stated.
- **Novelty** (web search 2026-11-17 and 2026-12-05; Scopus / DBLP check still due, DBLP blocked automated access).
  - "No EA since REGAL" is wrong. Nearest metaheuristic prior art for a peak-type DAG objective: SwapAdvisor (GA over schedule, allocation and swaps, ASPLOS 2020) and Shobaki et al.'s ACO for register-pressure DAG sequencing (TACO 2022, CGO 2024).
  - C4 (GOMEA / linkage EA on precedence-constrained orders): survives. Found only permutation GOMEA on flowshop without precedence, HLL, and MO-P3 for process planning with a binary encoding.
  - C2 (PX-style recombination for DAG schedules with a max objective): partly survives. Optimal recombination for permutation problems, including makespan, exists (Eremeev & Kovalenko; Kovalenko 2016). Claim only "first for precedence-constrained peak-memory schedules".
  - C3 (exact-window LNS inside an EA): novel only within peak-memory scheduling. Exact-subproblem LNS on precedence scheduling (LSSPER, 2004) and DP-searched neighbourhoods (dynasearch, 2002) are established; HMCOS and Zhong et al. use partition + exact solving, but not inside an EA.

## 10. Findings so far (E0, E1 — from the CSVs)

- **E0.** C++ simulator, brute force and exact DP agree on all 90 toy orders: peaks 13 (2 orders), 14 (1), 15 (3), 16 (6), 17 (2), 18 (8), 19 (26), 20 (6), 23 (36). Stock and post-order reach 13; layer order 23; depth-first and greedy 15; lower bound 12.
- **E1 headroom.** Chain: 0 % everywhere (control holds). Layered: best-of is 12–24 % above the optimum. Cells3: 4–23 %. Pumpkin: 4–22 %. Randwire: 6–24 % where solved. Cells1 (decomposable): 4–9 %, often none.
- **E1 exact wall.** With a cap of 500,000 done sets the DP solves every layered and cells graph up to 200 operations (median 5,700–11,300 done sets at 200), pumpkins up to 100 (median 376,000), randwire fully only at 24 (21 of 30 at 50, none at 100). Difficulty follows graph width, not size.
- **Consequence.** Search methods are scored on tiers S / M / L against the exact optimum. The honest place for a metaheuristic is beyond the wall (randwire ≥ 100, pumpkin 200, wider layers); there the pilot can only report gaps to a loose bound, which is the main study's job.

### Search experiments (E2–E7), full run of 13 minutes on 4 cores

Numbers are mean headroom closed `H` over graphs. Scored: 29 of 30 graphs at 50 operations and 14 of 15 at 100 (the others have no headroom: the best heuristic is already optimal). The guide shows medians, intervals and every method. The table was recomputed independently in Python from the raw CSVs and agrees.

| Contrast (50 operations) | Idea | Control | Difference, 95 % interval | Won / tied / lost | Verdict by the predeclared rule |
|---|---|---|---|---|---|
| C1 leximax vs accept-equal (local search) | 0.975 | 0.928 | +0.047 (+0.013 to +0.093) | 14 / 13 / 2 | **keep** |
| C2 PX-peak vs PPX (GA) | 0.757 | 0.763 | −0.006 (−0.068 to +0.049) | 12 / 5 / 12 | **drop** |
| C3 peak window vs random window (GA) | 0.923 | 0.946 | −0.023 (−0.057 to +0.003) | 3 / 21 / 5 | **drop** |
| C4a groups from the graph vs random groups | 0.867 | 0.857 | +0.011 (−0.021 to +0.044) | 12 / 7 / 10 | **not scored** (7.5 and 6.9 generations) |
| C4b learned groups vs random groups | 0.846 | 0.850 | −0.004 (−0.038 to +0.031) | 7 / 9 / 13 | **not scored** (7.7 and 7.6 generations) |
| Full method vs BRKGA | 0.966 | 0.928 | +0.038 (−0.005 to +0.083) | 13 / 12 / 4 | **not scored** (full method 7.7 generations) |

**Correction (audit, 2026-11-17).** The first version of this table gave C4a and C4b "drop" and the full method "inconclusive", although every mixing method at population 32 and 50 operations completed only 5–8 generations (mean 6.9–7.7), and section 6 fixed before the runs that such a method is flagged, *not scored*. The build now applies the rule; the numbers stay in the table as exploratory. Holm's correction still runs over all six p-values, as declared (C1: p = 0.003, Holm 0.020). The main study needs a budget or population sizing (interleaved multistart, section 11) that gives the mixing methods at least 10 generations.

What the data say beyond the six verdicts (exploratory):

- **Beam search wins where the exact solver fits.** Width-limited exact DP closes 0.999 at 50 operations and 1.000 at 100, reaching the optimum in 97 % and 100 % of runs. No evolutionary method is needed on these graphs.
- **The exact window is the strongest single ingredient; aiming it at the peak is not.** GA alone 0.763; GA + 10-step window 0.923; the window step alone, without evolution, 0.962. A randomly placed window is as good or better (0.946 in the GA, 0.962 alone). C3 survives as "exact window", not as "peak window".
- **Group mixing helps; group contents did not at 50 operations.** Any linkage tree (0.85–0.87) beats single-operation groups (0.77), but graph-based and learned groups do not separate from size-matched random groups. This repeats the qGOMEA result on a precedence-constrained problem. At 100 operations the gap opens (graph groups 0.939 vs random 0.854; learned 0.920 vs 0.878) — 15 graphs, to be confirmed.
- **Why the groups may be the wrong ones.** Measured linkage (direction-flip test) is *negatively* rank-correlated with producer–consumer edges (about −0.2) and with "one must precede the other" (−0.3 to −0.8): it sits between operations the graph leaves unordered, which compete for memory at the same time. The learned dependency points the other way (correlation with edges +0.4 to +0.8): it mostly rediscovers precedence. Precedence and linkage are different things here, and both group sources tested follow precedence.
- **Keys beat orders as an encoding.** In the same GA skeleton, random keys reach 0.975 (pop 128) and orders with PPX 0.809. BRKGA reaches 0.961.
- **PX-peak rarely gains with good parents.** Strict gain in 0–22 % of pairs with random parents, at most 3 % with local-optimum parents, 0 % inside GA populations; the predeclared gate (5 %) fails. Inside the GA it scores like its two controls.
- **Leximax** helps local search (kept) and GOMEA (0.927 vs 0.860 without), not the PPX GA (0.765 vs 0.780).
- **Scale.** At 100 operations the full method reaches the optimum in 100 % of runs (BRKGA 75 %, window alone 87 %).
- **Ceiling.** At 50 operations with 25,000 evaluations most strong methods end above 0.95, so the full-budget contrasts compress. The main study needs tighter budgets or time-to-target as the primary metric.
- **Process note.** Mixing methods at population 32 complete only 8 generations at 50 operations: the budget rule "at least 10 generations" is not met there, so C4a, C4b and the full-method contrast are not scored (see the correction above).

### Certified lower bounds (E1, added 2026-11-17)

- On the 501 solved test graphs outside the chain control, the certified bound (max of simple, forward trap, reverse trap) **equals the exact optimum on 408 (81 %)** and is within 5 % on 465 (93 %); the simple bound equals it on 94 (19 %), the event-cut bound on 275 (55 %). On the 384 graphs with headroom it certifies the optimum on 306 (80 %) without any search.
- Beyond the exact wall (99 test graphs) the best heuristic sits at the median 8 % (pumpkin, 200 ops), 28 % (randomly wired, 50), 47 % (randomly wired, 100) and 53 % (randomly wired, 200) above the certified bound; on 2 of them the bound proves the heuristic optimal.
- Consequence: graphs beyond the wall can now be scored. `(ref − peak) / (ref − bound)` is a lower bound on the headroom closed, and `peak = bound` proves an order optimal.

### E8: beyond the exact wall and real networks (exploratory, not declared before the runs)

Five methods, five seeds, the tier-L budget (1,000 evaluations per operation), scored against the certified bound (the exact optimum where the DP finished). Median over graphs of the headroom closed against the bound; in brackets the median gap of the found peak to the bound:

| Graphs | GA: keys + random window | random window alone | BRKGA | full method | beam search |
|---|---|---|---|---|---|
| randomly wired, 100 ops (15) | **0.86** (6.6 %) | 0.84 (7.6 %) | 0.79 (9.6 %) | 0.72 (11.9 %) | 0.66 (18.6 %) |
| randomly wired, 200 ops (6) | **0.74** (14.4 %) | 0.46 (25.7 %) | 0.68 (18.1 %) | 0.65 (18.3 %) | 0.51 (25.9 %) |
| pumpkin, 200 ops (6) | 1.00 (0.0 %) | 0.76 (2.6 %) | 0.96 (0.9 %) | 1.00 (0.0 %) | 1.00 (0.0 %) |
| RandWire-WS, real sizes (1) | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 |

- **Beyond the wall a search method finally earns its place, and it is the combination the pilot pointed to** (hypothesis 2): random keys with a randomly placed 10-step exact window beat the prior art (BRKGA) and the exact solver with a width limit on the randomly wired graphs, by 3–4 points of certified gap over BRKGA and 11–12 over beam search. Not declared before the runs and only 21 graphs: the main study must confirm it.
- At 200 operations the full mixing method again completes as few as 7 generations: it is under-budgeted there too.
- The certified bound is far from the found peaks on randomly wired graphs (gaps 7–14 % remain); whether the bound or the search is weak there is open — a stronger bound (or a longer exact run) on a few of these graphs would tell.
- **Real networks.** GoogLeNet and DARTS have no headroom: every heuristic is optimal, certified by the bounds (the DARTS peak sits in the stem at 112 × 112, where cell order cannot matter). RandWire-WS has 12.5 % headroom (best heuristic 3,824 KiB, optimum 3,346 KiB, which the event-cut bound alone certifies), and every method finds the optimum. This matches Fomin et al.: standard inference graphs are mostly optimal already; randomly wired ones are not.

**Note (2026-12-06).** "Exact wall" in this section means the wall of the done-set DP, not of exact methods (section 5). An own CP-SAT model did not reach beyond it on the E8 graphs; Fomin et al.'s capacity search is untried (section 11).

### Exploration 2026-12-05 (exploratory, not pre-registered)

Two small studies after the pilot; details, commands and assumptions in `studies/exploration-2026-12-05/README.md`. They read the project code read-only and do not touch `results/`.

- **Combinations beyond the wall** (12 graphs: randomly wired 100 and 200 ops, pumpkin 200; 3 seeds, 8 for the closest contenders; budgets 1,000 and 100 evaluations per operation; scored against the certified trap bound). The four reference methods reproduce `results/e8_runs.csv` exactly (144 of 144 rows).
  - At 1,000 per operation no combination beats GA keys + random 10-step window by more than seed noise.
  - At 100 per operation GA + leximax wins 8 / 2 / 2 over graphs (sign test p = 0.11): suggestive only. The pre-registered confirmation on fresh graphs kept it (`studies/leximax-confirm/`, section 11).
  - Leximax inside the window LNS alone freezes the search (same peak at both budgets in 36 of 36 runs).
  - Beam seeding and beam → LNS pipelines lose and add 60–470 MB of RAM. Windows wider than 14 steps eat 63–99 % of the budget; k = 10 stays the default.
- **Solver RAM** (peak working set): GA, BRKGA and window LNS < 10 MB; exact DP ≈ 130 bytes per done set (75 MB at the 500k cap, 260 MB at 2M); beam search 200–470 MB.
- **Memory-model variants** (in-place, zero-copy concat, chain fusion, arena size by greedy-by-size first fit; exact DP on the three real graphs and 50-op synthetic groups, local search on randomly wired 100).
  - Reordering saves 19–43 % against stock on randomly wired and synthetic graphs, 0 on GoogLeNet and DARTS (their peak is in the stem).
  - Fusion is the only technique that moves the stem peak: GoogLeNet −42.5 %; DARTS −24.9 %, only with fusion and reordering together. Fusing every chain is worse than no fusion on 4 of 20 synthetic graphs, so fusion should be chosen with the order (`studies/fusion-search/`). Fusion gains are upper bounds (a fused chain is assumed to need no working memory).
  - In-place operations and zero-copy concat change the live peak by ≈ 0.
  - Arena fragmentation adds 0–17 % over the live-peak optimum; choosing the order for the arena cuts it to 0–3 % (`studies/arena/`).

### Hypotheses for the main study

1. Work beyond the exact wall (randomly wired ≥ 100 operations, pumpkins with more branches, wider layers), scored against the certified min-cut bounds (implemented; E8 shows they make such graphs scorable).
2. Population search + exact window with random placement is the base method (E8: random keys + random window is the best of five beyond the wall, exploratory); study window width against DP cost on wide graphs, where a window is no longer cheap, and declare "keys + window against BRKGA beyond the wall" as a confirmatory contrast on fresh graphs.
3. Build linkage groups from *lifetime overlap among unordered operations* (who competes for memory), not from graph distance or learned positions, and test them against size-matched random groups.
4. Explain why priorities beat PPX orders (decoder bias toward good orders, or PPX being too disruptive).

## 11. Designed, not run (E8)

Recompute / checkpointing as a second objective (Pareto front, NSGA-II or MO-GOMEA; Checkmate and Moccasin as exact references) · framework-exported network graphs (`torch.fx`, `timm`) · training graphs (forward + backward), where saved activations make ordering matter far more than at inference · peak versus arena size · incremental evaluation (segment tree over the profile) · Fourier surrogates (bibliography item 7) · interleaved multistart population sizing (Harik & Lobo 1999, used by Bosman et al. 2016), which removes the fixed population size behind the "fewer than 10 generations" problem · the O(n²) nearest-neighbour-chain linkage tree (Gronau & Moran 2007) instead of the O(n³) UPGMA used here, needed for graphs of several hundred ops.

Done since the first draft (2026-11-17): min-cut lower bounds (section 5) and three real networks (section 4, E8).

Done 2026-12-06 (each folder has a README with method, commands and caveats):
- `studies/leximax-confirm/` (pre-registered, fresh graphs: 20 randwire n100/n200 graphs × 10 seeds). At 100 evaluations per operation GA keys + random window with leximax acceptance closes H = 0.804 vs 0.761 against the certified bound: difference +0.043 (95 % interval +0.025 to +0.061), 18 / 1 / 1, Wilcoxon p = 3.8 × 10⁻⁶ → **keep**; the interval contains the 0.05 minimum effect. Exploratory: +0.018 at 1000 per operation; +0.033 when the control gets leximax's wall time. Caveat: duplicate children are not charged (section 6) and leximax makes more of them, so it gets 3–10 % more generations at 100 per operation (about 2× at 1000); the main study must charge duplicates before claiming the effect.
- `studies/cpsat/` (own CP-SAT cumulative model; the paper does not print its model). Validation: optimum found on 14 / 14 solved graphs, proved on 11 (layered and cells3 up to 200 ops in 5–32 s); like the DP, it stalls where the done-set count is large. E8 graphs, 120 s, 3 workers: optimal on 5 / 27 (only where the hint already met `lb_trap`), bound above `lb_trap` on 0 / 27, two new best orders (randwire-n100-uniform-t04 185 → 184; randwire-n100-skewed-t03 743 → 735). So the "exact wall" also holds for this CP-SAT model. The E8 runs suggest the residual gap on randomly wired graphs is mostly a weak search (the best of 25 runs sits at median 1.9 % / 9.3 % above the bound at n100 / n200, often reached by one run), on pumpkins mostly the bound; inferred, not measured.
- `src/arena.hpp` + `studies/arena/` (`peakmem arena`; `solve` prints the arena). Greedy-by-size arena over 105 tier and E8 graphs: median 1.063 × the live peak (max 1.32); an arena-aware polish that never raises the peak brings it to 1.020 (max 1.27). Optimal-peak orders fragment more than heuristic orders, but the ordering gain survives in arena terms (polished arena 7–25 % below the heuristic order's, lower or equal on 104 / 105). Greedy-by-size is not exact even on chains (sizes 8 3 5 10: peak 15, arena 18).
- `studies/fusion-search/` (fusion edges chosen jointly with the order; scratch α × the largest removed intermediate for fused conv–conv chains). GoogLeNet: 47.5 % of the stock peak at every α (stem and `3b_concat` → pool epilogues only) vs 57.5 % for fuse-all. DARTS: 75.1 % at α = 0 (stem conv–conv only), gone at α = 0.5. Fuse-all is worse than no fusion on 4 / 24 graphs at α = 0 and 10 / 24 at α = 0.5; the joint choice is never worse than either and found the enumerated optimum in 72 / 72 cases. Randwire, layered and cells3: the best choice fuses nothing. Gains are upper bounds (no tiling or kernel feasibility modelled).

Done 2026-12-09:
- `studies/gp-rules/` (pre-registered; fresh test graphs, master seed 20261209). Genetic programming evolves the priority rule of a list scheduler on the 90 pilot tuning graphs. The rule is frozen, chosen by validation from 30 runs, and then orders unseen graphs in one pass, with no search. A GP hyper-heuristic for this problem was not found in the literature (web search; `studies/gp-rules/RESEARCH.md`).
  - On 180 fresh graphs (5 families × n = 50, 100, 200 × 3 distributions; size 200 never trained on) the rule closes H = +0.249 against the optimum or bound (95 % interval +0.115 to +0.371; median +0.453), 118 / 29 / 33 against the best of five, Holm p = 2.3 × 10⁻⁹ → **keep**. Mean peak 5.7 % below the best of five, at 50–210 µs per graph.
  - Against random search over the same rule language with the same budget: +0.163 (−0.040 to +0.408) → **inconclusive**.
  - Every evolved rule uses the longest remaining path to an output (BLEVEL), which the production heuristics lack. The three-terminal rule "largest FREE + BLEVEL first", found by random search, already cuts the peak 4.4 % at greedy_delta's cost.
  - RandWire-WS: 3,824 → 3,585 KiB in one pass (optimum 3,346). GoogLeNet and DARTS stay optimal.
  - Caveats: GP alone is worse than the best of five on 17 % of the graphs where the best of five is optimal, so it belongs in a best-of set, not in place of one. The selected rule has 113 nodes. Families were not held out.
- `studies/gp-rules/`, Part 2 (pre-registered addendum; second fresh test set, master seed 20261210). Parsimony pressure: each node costs 0.001 of fitness, and each run-best is simplified without losing training fitness. 30 runs; the rule is chosen by validation and frozen.
  - The chosen rule has 9 nodes: priority = (OUT − FREE) / BLEVEL / max(BLEVEL, OUT). In words: the relative memory change, divided by the path length still ahead.
  - On 180 new fresh graphs it closes H = +0.184 (+0.064 to +0.299), 112 / 27 / 41, Holm p = 6.3 × 10⁻⁷ → **keep**. Mean peak 4.7 % below the best of five, at 13–51 µs per graph.
  - Within 1 % of the 113-node rule's peak: −0.36 points (−1.70 to +0.94) → **inconclusive**. The 113-node rule replicates on the new set (H +0.198).
  - Simplification alone takes the 113-node rule only to 65 nodes. A size sweep (α = 0 to 0.003) cuts the median rule from 70 to 9 nodes for about 0.9 points of peak.
  - Caveats: alone, the rule is worse than the best of five on 32 % of the no-headroom graphs. It loses the RandWire-WS gain (it stays at 3,824 KiB).

Done 2026-12-09, branch `followup-studies` (progress log: `PROGRESS.md`):
- `studies/permutations/` (exploratory). Every combination of engine (GA keys, GA PPX, GA PX-peak, BRKGA, GOMEA with three linkage sources each with and without PX-peak, window alone, local search) × fitness (peak, leximax, sum tie-break) × window (off, random, at the peak) × seed (none, best of five, best of five + the GP rule): 303 configs on 8 fresh graphs beyond the wall (master 20261212), 100 evaluations per op; the top 30 again at 1000.
  - Winner: GA keys + sum tie-break + random window + seed with the GP rule, H 0.923 against 0.865 for the E8 winner at 1000/op (+0.058, interval +0.008 to +0.127), chosen on the same graphs.
  - Main effects: a tie-break (sum ≈ leximax) +0.07; the GP-rule seed +0.06–0.08 for every engine; random window > peak window > none; GA keys > BRKGA > GOMEA > window alone > local search > GA on orders.
  - Every final order needs a 1.07–1.12 × larger arena than its live peak.
- `studies/confirm-winner/` (pre-registered; 20 fresh randwire graphs, master 20261213, 10 seeds; GA duplicate children charged, a new option `GaConfig.charge_dups`). Winner against the E8 winner at 1000/op: d = +0.021 (−0.005 to +0.046), exact Wilcoxon p = 0.040, 11 / 1 / 8 → **drop** (interval below the minimum effect of 0.05). Exploratory: +0.047 (+0.022 to +0.072) at 100/op, 16 / 0 / 4. Charging duplicates changes almost nothing (+0.002), which settles the accounting caveat of section 6 for these configs. Ablation: each ingredient adds 0.004–0.019 alone, none with an interval above 0.
- `studies/gomea-budget/` (exploratory; the screen's 6 randwire graphs; 1000, 3000 and 10000/op, at least 12, 29 and 85 generations). E5's linkage contrasts, now scored: graph-distance against random groups +0.018 (−0.035 to +0.065); learned against random −0.014 (−0.094 to +0.058). The linkage trees converge early (the same peaks at all three budgets), single-op groups beat every tree, and the GA beats GOMEA at every budget (−0.069 at 10000/op with window and seed). The bottleneck is population sizing (interleaved multistart, above), not the generation count.
- `studies/gp-beam/` (exploratory; 8 fresh 200-op randwire graphs, master 20261214). Beam search pruned by the GP-seed incumbent, and with the GP rule's op order, is identical to plain beam search; beam is weak there (H 0.696 against 0.836 for the GA winner). Beam then GA ties the GA winner at 1000/op (+0.003, −0.025 to +0.036) and loses at 100/op; a three-way portfolio loses. Dropped.

Done 2026-12-10, branch `followup-studies`, round 2 (the two open directions above):
- `studies/ims/` (exploratory; the screen's 6 randwire graphs, 3 seeds, 1000 and 10000/op). GOMEA and the GA rewritten to run one generation at a time (`studies/ims/pop.hpp`; a single population of 32 reproduces `gomea()` and `ga()` step for step), with fixed populations of 16–512, restart on stall and interleaved multistart (reference 27).
  - GOMEA's population of 32 was the bottleneck: the learned tree closes H 0.646 at 32 at both budgets and 0.814–0.853 at 256–512. IMS against 32 at 10000/op: +0.210 (+0.135 to +0.294), 6 / 0 / 0.
  - IMS finds the right size only when the budget allows it: it ties the best fixed size at 10000/op (+0.003) but reaches only about 62 at 1000/op and loses to a fixed 256 (−0.139).
  - The GA prefers small populations and restarts: restarting a population of 32 on stall beats one fixed population by +0.054 (+0.009 to +0.115) at 1000/op and +0.045 (+0.009 to +0.104) at 10000/op.
  - The best sized GOMEA (learned tree, IMS, window and seed, 0.890) still trails the GA with restarts (0.933): −0.044 (−0.082 to −0.011).
- `studies/overlap-linkage/` (exploratory; hypothesis 3 of section 10). Mechanism on 18 small graphs: measured (direction-flip) linkage sits on unordered op pairs (the unordered mask alone: Spearman 0.46); among unordered pairs lifetime overlap barely tracks it (0.02–0.08), graph distance does better (0.20) and learned linkage is anti-correlated over all pairs (−0.18).
  - In GOMEA (85 configs: 8 sources and their size-matched random controls × population 32, 256, IMS, truncated trees, with and without window and seed; 1000 and 10000/op), no source beats its random control: 4 of 39 intervals exclude 0 at 1000/op and 1 of 39 at 10000/op, none at both budgets.
  - Multi-op trees beat single-op groups only early (population 256 at 1000/op, about 2 generations: +0.09 to +0.13, random trees included); at 10000/op single-op groups tie or win. Hypothesis 3 is not supported.
- `studies/confirm-ims-overlap/` (pre-registered; 20 fresh randwire graphs, master 20261215, × 10 seeds; four one-sided Wilcoxon tests, Holm-adjusted). All four as predicted:
  - H1, the GA restarted on stall against one fixed population of 32 at 1000/op: +0.038 (+0.020 to +0.060), 16 / 1 / 3, keep.
  - H2, GOMEA with IMS against a fixed 32 at 10000/op: +0.135 (+0.112 to +0.160), 20 / 0 / 0, keep.
  - H3, the GA with restarts against the best sized GOMEA at 10000/op: +0.040 (+0.025 to +0.055), 18 / 1 / 1, keep.
  - H4, the learned tree against the same tree with op labels permuted: +0.007 (−0.001 to +0.014), drop.
  - Exploratory: the restart gain is 0 at 100/op and +0.068 at 10000/op; IMS without a stall limit is slightly worse than restart for the GA (−0.011); single-op groups tie the learned tree once GOMEA is sized (+0.001).

## 12. References and verification status

Confirmed by a second, independent lookup unless marked.

1. Paliwal et al., *REGAL: Reinforced Genetic Algorithm Learning for Optimizing Computation Graphs*, ICLR 2020 — arXiv 1905.02494. Checked in the text (2026-11-17): the baseline "BRKGA 5K" runs 5,000 evaluations with "default hyperparameters consistent with Gonçalves & Resende (2011)" (values not printed); on the TensorFlow peak-memory test set REGAL improves 3.56 % over it and is 4.44 % from the best known (BRKGA 5K: 7.98 %).
2. Guijt, Luong, Bosman, de Weerdt, *On the impact of linkage learning, gene-pool optimal mixing, and non-redundant encoding on permutation optimization*, SWEVO 70, 2022.
3. Bosman, Luong, Thierens, *Expanding from Discrete Cartesian to Permutation GOMEA*, GECCO 2016. Checked (2026-11-17): dependency δ = δ1·δ2, eqs. 1–3, as implemented (keys here are normalised positions); forced improvement with a no-improvement stretch and interleaved multistart population sizing, both simplified away here (section 5).
4. Chicano, Whitley, Ochoa, Tinós, partition crossover for permutations, PPSN 2024 — arXiv 2407.06742.
5. Chicano, Derbel, Verel, *Fourier Transform-based Surrogates for Permutation Problems*, GECCO 2023.
6. Liberis, Lane, operator reordering on microcontrollers, 2019 — arXiv 1910.05110.
7. Ahn et al., *Ordering Chaos* (Serenity), MLSys 2020 — arXiv 2003.02369.
8. Wang et al., *HMCOS*, DAC 2022 — code github.com/wzh99/HMCOS.
9. Zhong et al., *Memory-aware Scheduling for Complex Wired Networks with Iterative Graph Optimization*, ICCAD 2023 — DOI 10.1109/ICCAD57390.2023.10323998 (Crossref, checked 2026-12-05); arXiv 2308.13898.
10. Chen et al., *MoteNN*, DAC 2024.
11. Gagrani et al., *Neural Topological Ordering for Computation Graphs*, NeurIPS 2022 — arXiv 2207.05899.
12. Jin, Purohit, Svitkina, Vee, Wang, *New Tools for Peak Memory Scheduling* — arXiv 2312.13526 (venue unconfirmed; v1 only, arXiv only, rechecked 2026-12-05).
13. Steiner et al., *OLLA / MODeL*, ICML 2023 — arXiv 2210.12924.
14. Jain et al., *Checkmate*, MLSys 2020 — arXiv 1910.02653.
15. Bierwirth, Mattfeld, Kopfer, precedence preservative crossover, 1996; Hartmann, activity-list GA for RCPSP, 1998.
16. PyTorch Inductor `memory.py` (`reorder_for_peak_memory`) and `config.py`; XLA `HloMemoryScheduler` (`hlo_memory_scheduler`, now under `xla/hlo/transforms/simplifiers/`). Source read on the main branches 2026-12-05: Inductor's flag is on by default and keeps the least estimated peak of stock, LPMF, BFS and DFS; XLA's `DefaultMemoryScheduler` keeps the least HeapSimulator peak of List, DFS and PostOrder (BFS exists, not in the default); XLA GPU latency-hiding scheduler snippet only.
17. **Unreviewed preprint:** Fomin, Koryabkin, Sheludko, *Peak-Memory Schedules You Can Trust: Exact Realization, Certified Optimality, and the Limits of Recomputation for Inference* — arXiv 2610.23328 (v1, 16 Oct 2026; existence and content checked 2026-11-17; still v1, no venue, 2026-12-05). Source of the event-cut and trap bounds (section 5); also an exact CP-SAT model and capacity search, the Inductor realization check and the reordering / recomputation / arena numbers in section 2.
18. **Abstract only:** Bian, Cui, *Efficient Memory-Aware Scheduling with Dynamic Programming for NAS Networks*, EITCE 2026 (bibliography item 2).
19. **Memory model unverified:** Fradet, Girault, Honorat, *Graph Transformations for Memory Peak Minimization by Scheduling*, ACM TECS 2025.
20. Zheng et al., *Atomic Dataflow*, HPCA 2022 (bibliography item 1) — an accelerator mapping method, not a peak-memory method; related only as a hybrid design.
21. Huang, Jin, Li, *SwapAdvisor: Pushing Deep Learning Beyond the GPU Memory Limit via Smart Swapping*, ASPLOS 2020 — a custom GA over operator scheduling, memory allocation and swaps (found 2026-11-17; abstract checked 2026-12-05, full text not read).
22. Shu et al., *ROAM: memory-efficient large DNN training via optimized operator ordering and memory layout* — arXiv 2310.19295 (2023; preprint, v1, no venue, rechecked 2026-12-05).
23. Chen et al., *MAGIS: Memory Optimization via Coordinated Graph Transformation and Scheduling for DNN*, ASPLOS 2024.
24. Szegedy et al., *Going deeper with convolutions*, CVPR 2015 (GoogLeNet graph, Table 1).
25. Liu, Simonyan, Yang, *DARTS: Differentiable Architecture Search*, ICLR 2019; code github.com/quark0/darts (DARTS graph).
26. Xie, Kirillov, Girshick, He, *Exploring Randomly Wired Neural Networks for Image Recognition*, ICCV 2019 (RandWire graph, Table 1).
27. Harik, Lobo, *A parameter-less genetic algorithm*, GECCO 1999 (interleaved multistart, as used by reference 3).

Added 2026-12-06 (literature search of 2026-12-05; "verified" = page opened, "snippet only" = not opened):

28. Shobaki et al., *Register-Pressure-Aware Instruction Scheduling Using Ant Colony Optimization*, ACM TACO 19(2), 2022 — DOI 10.1145/3505558 (verified).
29. Shobaki et al., *Instruction Scheduling for the GPU on the GPU*, CGO 2024 (verified; DOI seen only in a search snippet, unverified, not given here).
30. Przewozniczek et al., *Hybrid linkage learning for permutation optimization with GOMEA*, GECCO 2021 companion — DOI 10.1145/3449726.3463152 (verified).
31. Eremeev, Kovalenko, survey of optimal recombination for permutation problems — arXiv 1307.5519 (verified).
32. Kovalenko, J. Appl. Ind. Math. 10(2), 2016 — DOI 10.1134/S1990478916020071 (metadata verified; coverage of makespan snippet only).
33. Palpant, Artigues, Michelon, *LSSPER*, Annals of Operations Research 131, 2004 — DOI 10.1023/B:ANOR.0000039521.26237.62 (verified).
34. **Snippet only:** Congram, Potts, van de Velde, dynasearch, INFORMS Journal on Computing 14(1), 2002.
35. Memory planners in other runtimes (source / docs read 2026-12-05): TensorFlow Lite Micro greedy memory planner and ExecuTorch memory planners (offsets for a fixed order, no reordering); IREE `min-peak-memory` partitioning favour. **Snippet only:** ONNX Runtime execution orders; TVM Relax `StaticPlanBlockMemory`.
36. Pisarchyk, Lee, greedy-by-size tensor offset assignment for inference, ReCoML workshop at MLSys 2020 — arXiv 2001.03288 (verified).
37. **Abstract only:** LATTICE, NPU memory-pressure-aware topological scheduling — arXiv 2607.17422 (v3, Aug 2026).
38. **Abstract only:** Selvitopi et al., reordering lattice-QCD tensor contractions for peak memory — arXiv 2511.02257 (Nov 2025).
39. msf-CNN, patch-based fusion on MCUs, NeurIPS 2025 — arXiv 2505.11483 (verified).
