# Background research for the GP rules study (web search, 2026-12-09)

This note records what a web search found about evolutionary computation and genetic programming (GP) at Politechnika Wrocławska (PWr), what that suggests about the department's expectations, and the novelty check for this study.
"Verified" means the page was opened. "Snippet" means it was seen only in search results. Everything here should be rechecked in Scopus / DBLP before the thesis cites it.

## 1. Master theses: what could and could not be found

- No public index of PWr master theses exists on the open web. W4N publishes thesis topics in the USOS-APD catalogue, which needs a login (verified: the W4N "topic of the diploma thesis" page links there and lists no topics).
- The KSSK home page links a list of thesis supervisors ("Promotorzy prac dyplomowych") on Google Drive. It was not opened.
- So the actual theses were not read. What follows comes from staff publications. Co-authors who appear once next to a supervisor are often master students, but that is an inference, not a checked fact.

## 2. Who works on evolutionary computation and GP at PWr

**Department of Systems and Computer Networks (KSSK, Faculty W4N)**
- **Michał Przewoźniczek** (verified, KSSK profile and papers). Interests: linkage learning and problem decomposition. Projects "greybox" (2023–2026) and "llmoo".
  - Direct linkage discovery with empirical linkage learning (DLED), GECCO 2021.
  - Hybrid linkage learning for permutation GOMEA, GECCO 2021 companion. This paper is already cited in the design doc.
  - Fitness caching, CEC 2021: the paper shows that how evaluations are counted changes conclusions.
  - Dark gray-box optimisation with DLED and partition crossover, GECCO 2022.
  - Incremental recursive ranking grouping, IEEE TEVC 2023, with Komarnicki, Kwaśnicka and Walkowiak.
  - Conditional DLED, FOGA 2025.
  - Walsh-coefficient influence for hidden problem structure, GECCO 2025.
  - Variable-dependency analysis, Applied Soft Computing 2026, with Myszkowski.
- **Marcin Komarnicki**: co-author of the linkage-learning line above.
- **Paweł B. Myszkowski** (verified, W4N and KSSK pages). Interests: metaheuristics, multi-objective optimisation, resource allocation.
  - Multi-skill RCPSP, a problem defined with Volvo Group IT.
  - The iMOPSE benchmark and library (PPSN 2024, PATAT 2024).
  - The NTGA2 / B-NTGA / A-NTGA genetic algorithms (Information Sciences 2024, IEEE Access 2026).
  - GaMeDE, and L-DEGR (GECCO 2025 companion).
  - **GP in 2026** (GP Bibliography, verified):
    - *BNTGP*, a GP hyper-heuristic for multi-objective multi-skill RCPSP. Paliszek-Sałada, Myszkowski, Đurasević (Zagreb) and Gmyrek, PPSN 2026.
    - Symbolic regression that sets GA parameters per instance. Olech, Myszkowski and Gmyrek, GECCO 2026 companion.
- Frequent co-authors: Konrad Gmyrek, Łukasz Olech, Michał Antkiewicz, Maciej Laszczyk.

**Department of Artificial Intelligence (KSI)**
- **Halina Kwaśnicka**:
  - The book *Obliczenia ewolucyjne w sztucznej inteligencji* (PWr, 1999).
  - "Genetic programming in data modelling" (2006).
  - The book *Ewolucyjne projektowanie sieci neuronowych* (2007), with a chapter on GP and gene expression programming.
  - Supervisor of Przewoźniczek's PhD (2012).
  - Recent work: evolved counterfactuals (GECCO 2024 companion).
  - Most of the department now works on LLMs, NLP, medical AI and generative models (verified, ai.pwr.edu.pl).
- Older work: *Prace Naukowe WZI, Sztuczna Inteligencja* nr 1 (2002), evolutionary-algorithm applications, some from the student AI club (snippet).

**Scheduling, outside W4N**
- Bożejko, Wodecki, Uchroński, Smutnicki, Pempera and Grabowski.
- Their topics: block elimination properties, tabu search and parallel metaheuristics for flow-shop and single-machine scheduling (snippets, 2001–2023).

## 3. What this suggests the department values (inferred)

1. **Fair comparisons under a fixed budget.** Evaluations are counted, random or size-matched controls are used, and evaluation accounting is treated as something that can change conclusions (fitness caching, CEC 2021).
2. **Problem structure.** Linkage, variable dependencies and gray-box knowledge are exploited rather than ignored.
3. **Automatic algorithm design.** GP hyper-heuristics and symbolic regression that produce heuristics or parameters became a PWr topic in 2026.
4. **Open benchmarks and code, and industrial problems** (iMOPSE, Volvo IT).
5. **Venues:** GECCO, PPSN, FOGA, IEEE TEVC, Information Sciences, Applied Soft Computing, Swarm and Evolutionary Computation. Student co-authors appear on GECCO companion and PPSN papers.

## 4. Novelty check for this study

Claim tested: no GP-evolved priority rule for peak-memory operator ordering exists.

| Work | What it does | Why it is not this study |
|---|---|---|
| REGAL (Paliwal et al., ICLR 2020) | A GNN predicts BRKGA parameters per graph, for peak memory | It searches per graph; it does not evolve a reusable rule |
| MoSAIC (arXiv 2610.15205, Oct 2026; verified) | Learns DAG list-scheduling priorities from CP-SAT optimal schedules with Bayesian optimisation and an LLM | Makespan only; memory never appears |
| Lamprou et al., *Memory-Aware Scheduling of Large Task Graphs* (arXiv 2611.36304, Nov 2026; verified) | Hand-designed sorting keys (WeightedS++) for sequential peak memory, used in list scheduling, for workflows and MindSpore LLM training graphs | No learning. A possible extra baseline; its key definition was not read |
| Stephenson et al., *Meta Optimization* (PLDI 2003; snippet) | GP evolves compiler priority functions (hyperblock formation, register allocation, prefetching) | Not memory-aware operator scheduling |
| GP-HH for dispatching rules (Branke, Nguyen, Zhang, Mei; Đurašević and Jakobović; Lin et al. 2020 for MS-RCPSP; snippets) | Evolves priority rules for job-shop and project scheduling, including ensembles of rules | Makespan / tardiness objectives, not peak memory |
| LLM heuristic evolution (EoH, ReEvo, FunSearch on scheduling; snippets) | LLMs write scheduling heuristics | None found for peak memory |

Result: no prior GP-evolved rule for peak-memory operator ordering was found. The study claims only that, pending Scopus / DBLP.

## 5. Why this contribution, and what was left out

- It joins the 2026 PWr GP hyper-heuristic line (Myszkowski and co-authors) to this thesis's problem.
- It answers the thesis's open practical gap: compilers run fixed heuristics and never search (design doc, section 5). A frozen rule costs one pass, like greedy_delta.
- It keeps the project's rigour: pre-registration, fresh test graphs, a random-search control with the same budget (as in Przewoźniczek's fair-control practice), and certified bounds.
- **Considered, not done:** empirical linkage learning in the style of DLED, adapted to precedence-constrained orders, with groups built from lifetime overlap (design doc, hypothesis 3). It fits the Przewoźniczek line, but the pilot's GOMEA contrasts were under-budgeted ("not scored"), so it needs the population-sizing work first.

## Sources

- KSSK, Myszkowski publications: https://kssk.pwr.edu.pl/users/myszkowski/papers
- W4N, Myszkowski profile: https://wit.pwr.edu.pl/en/faculty/structure/employees/pawel-myszkowski
- KSSK, Przewoźniczek: https://kssk.pwr.edu.pl/users/przewozniczek and https://kssk.pwr.edu.pl/users/przewozniczek/papers
- W4N thesis topics (USOS-APD): https://wit.pwr.edu.pl/en/students/graduatesn/the-topic-of-the-diploma-thesis
- PWr AI department: https://ai.pwr.edu.pl/ ; Kwaśnicka, GP in data modelling: https://ai.pwr.edu.pl/publication/000148489-kwasnicka-2006-genetic/
- GP Bibliography, Gmyrek (BNTGP, PPSN 2026): https://gpbib.cs.ucl.ac.uk/gp-html/KonradGmyrek.html ; Olech et al. GECCO 2026: https://gpbib.pmacs.upenn.edu/gp-html/Olech_2026_GECCOcomp.html
- B-NTGA (Antkiewicz, Myszkowski): https://arxiv.org/abs/2410.05701
- DLED and related: https://dblp.org/rec/conf/gecco/PrzewozniczekTF22 ; cDLED and HLL: https://ir.cwi.nl/pub/35838
- GECCO 2025 accepted papers (Walsh influence, PWr authors): https://gecco-2025.sigevo.org/Accepted-Papers
- Kwaśnicka, *Obliczenia ewolucyjne*: https://dbc.wroc.pl//Content/133674/kwasnicka_obliczenia_ewolucyjne.pdf ; PN WZI SI 2002: https://dbc.wroc.pl//Content/142951/PN_PWr_WZI_01_SI_2002.pdf
- Doctoral course "Modern Evolutionary Computation" (Przewoźniczek): https://szd.pwr.edu.pl/fcp/4GBUKOQtTKlQhbx08SlkAUAZeUTgtCgg9ACFDC15AVm8PVhQsRgNtRzkSCQ/132/public/docs/2022/letni/3itt/5_nowoczesne_obliczenia_ewolucyjne_-_karta_pl.pdf
- MoSAIC: https://arxiv.org/abs/2610.15205 ; Lamprou et al.: https://arxiv.org/abs/2611.36304
- Meta Optimization (Stephenson et al.): https://commit.csail.mit.edu/papers/2003/metaopt-pldi.pdf
- GP for RCPSP priority rules: https://www.sciencedirect.com/science/article/abs/pii/S0020025517311350 ; Lin et al. GP-HH MS-RCPSP: https://gpbib.cs.ucl.ac.uk/gp-html/Lin_2020_ESA.html
- Đurašević and Jakobović, ensembles of dispatching rules: https://gpbib.cs.ucl.ac.uk/gp-html/Durasevic2019.html
- Bożejko et al., block properties: https://www.czasopisma.pan.pl//Content/115156/PDF/02_31-41_01348_Bpast.No.68-1_28.02.20_K1_OK_TeX.pdf
