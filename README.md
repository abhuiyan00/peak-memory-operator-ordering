<h1 align="center">Evolutionary operator ordering for peak memory</h1>

<p align="center">
  <b>Master's thesis: code, data and protocol</b><br>
  <i>Evolutionary algorithms for operator ordering to reduce peak memory usage</i>
</p>

<p align="center">
  <img alt="C++20" src="https://img.shields.io/badge/solver-C%2B%2B20%20%2B%20OpenMP-00599C">
  <img alt="Experiments" src="https://img.shields.io/badge/experiments-E0%E2%80%93E8%20%2B%205%20studies-8250df">
  <img alt="Results pinned" src="https://img.shields.io/badge/results-SHA--256%20pinned-2ea44f">
  <img alt="Lab" src="https://img.shields.io/badge/lab-one%20HTML%20file-646cff">
</p>

> **The same network, run in a different order, needs different amounts of memory.** A neural network is a graph of operations, and every legal order computes the same result. The peak of live tensor memory, though, depends on the order. This thesis asks when evolutionary search finds lower-peak orders than the heuristics compilers use, and when it does not. Every claim is scored against exact optima or certified lower bounds.

<table align="center">
  <tr>
    <td align="center" width="20%"><h3>up to 24 %</h3>extra peak in the best production order, compared with the optimum (E1)</td>
    <td align="center" width="20%"><h3>81 %</h3>of solved graphs where the certified lower bound equals the optimum</td>
    <td align="center" width="20%"><h3>200 ops</h3>where the exact solver still finishes on layered graphs; random wiring stops it at 24–50</td>
    <td align="center" width="20%"><h3>0.86</h3>headroom closed beyond the wall by GA keys + random window; BRKGA, the prior art, closes 0.79 (E8)</td>
    <td align="center" width="20%"><h3>+0.043</h3>leximax gain, confirmed in a pre-registered study on fresh graphs (p = 3.8 × 10⁻⁶)</td>
  </tr>
</table>

## The problem

- **Model.** Operation `v` writes one tensor of size `s(v)`. An input is freed after its last consumer runs, and graph outputs are never freed. The memory of a step is the tensors still needed plus the new output. The **peak** is the largest step, and the goal is the legal order with the smallest peak.
- **Key fact.** The memory of a step depends only on *which* operations are already done (the done set) and on the operation that runs. It does not depend on the order inside the done set.
  - An order is therefore a path through the lattice of done sets, and its peak is the highest step on that path.
  - One dynamic program over done sets gives the exact optimum, an exact window re-solve inside a search, beam search, and uniform sampling of legal orders.
- **Where the exact solver stops.** The done-set count explodes on wide graphs. Up to that wall every method is scored against the exact optimum; beyond it, against certified min-cut lower bounds.

| Is there anything to win? (E1) | Where does the exact solver stop? (E1) |
|:---:|:---:|
| <img src="guide/figures/e1_headroom.svg" width="100%" alt="E1: median peak of the best production heuristic above the exact optimum, by graph family and size: 0 % on chains (control), up to 19 % on layered and three-joint cells, 18 % on randomly wired graphs at 50 operations"> | <img src="guide/figures/e1_exact_wall.svg" width="100%" alt="E1: median number of done sets the exact solver visits, log scale, by family and size; randomly wired graphs reach the 500,000 cap at 100 operations and pumpkins at 200, while layered and cell graphs stay near or below 11,000 at 200"> |

## Findings

**Ground truth (E0, E1).**
- **E0, the simulator is right.** The C++ simulator, brute force and the exact DP agree on all 90 orders of the toy graph.
- **E1, there is something to win.** The best of the production-style heuristics sits 12–24 % above the optimum on layered graphs and up to 24 % on randomly wired ones. On chains (the control) it sits at 0 %.
- **E1, difficulty follows width, not size.**
- **Certified bounds.** On 501 solved test graphs the certified bound equals the optimum on 408 (81 %), so many graphs beyond the wall can still be scored.

**Six ideas, each against its own control** (E2–E7, 50 operations, rule fixed before the runs; H = share of the headroom to the optimum that a method closes):

| Contrast | Idea | Control | Difference [95 % interval] | Verdict |
|---|---:|---:|---|---|
| C1 · leximax fitness vs accept-equal (local search) | 0.975 | 0.928 | +0.047 [+0.013, +0.093] | **keep** |
| C2 · PX-peak stitching vs PPX (GA) | 0.757 | 0.763 | −0.006 [−0.068, +0.049] | drop |
| C3 · peak-aimed vs random exact window (GA) | 0.923 | 0.946 | −0.023 [−0.057, +0.003] | drop |
| C4a · linkage groups from the graph vs random groups | 0.867 | 0.857 | +0.011 [−0.021, +0.044] | not scored (under 10 generations) |
| C4b · learned groups vs random groups | 0.846 | 0.850 | −0.004 [−0.038, +0.031] | not scored (under 10 generations) |
| Full method vs BRKGA | 0.966 | 0.928 | +0.038 [−0.005, +0.083] | not scored (under 10 generations) |

What the data say beyond the verdicts (exploratory):
- Where the exact solver fits, beam search wins.
- The exact window is the strongest single ingredient, but aiming it at the peak is not.
- Random keys beat orders as an encoding.
- At 100 operations the linkage groups start to separate from random groups.

**Beyond the exact wall (E8).** Five methods, the tier-L budget, scored against the certified bound:

<p align="center">
  <img src="guide/figures/e8_beyond_wall.svg" width="720" alt="E8: headroom closed against the certified bound beyond the exact wall. On randomly wired graphs with 100 operations, GA with random keys and a random window closes 0.86, the window alone 0.84, BRKGA 0.79, the full method 0.72 and beam search 0.66; at 200 operations 0.74, 0.46, 0.68, 0.65 and 0.51; on pumpkins and RandWire-WS most methods reach 1.00">
</p>

- **The combination the pilot pointed to wins.** Random keys with a randomly placed 10-step exact window beat BRKGA and width-limited beam search on randomly wired graphs.
- **Real networks.** GoogLeNet and DARTS have no headroom: every heuristic is already optimal, as the bounds certify. RandWire-WS has 12.5 % headroom, and every method finds the optimum.

**Follow-up studies** (`studies/`, each with its own README):

| Study | Question | Answer |
|---|---|---|
| [`leximax-confirm`](studies/leximax-confirm/) (pre-registered) | Does the leximax lead hold on fresh graphs? | **Keep:** +0.043 [+0.025, +0.061], 18 / 1 / 1, Wilcoxon p = 3.8 × 10⁻⁶ |
| [`cpsat`](studies/cpsat/) | Is the gap beyond the wall the search or the bound? | An own CP-SAT model hits the same wall. It found 2 new best E8 orders and no stronger bound |
| [`arena`](studies/arena/) | Does the live peak predict the allocator's arena? | Greedy-by-size arena 1.063 × the live peak (median); 1.020 × after an arena-aware polish |
| [`fusion-search`](studies/fusion-search/) | Which chains to fuse, if the order is chosen too? | GoogLeNet 47.5 % of the stock peak against 57.5 % for fuse-all. The joint choice is never worse |
| [`exploration-2026-12-05`](studies/exploration-2026-12-05/) | Other combinations; solver RAM; other memory tricks | No combination beats the E8 winner at full budget. Reordering saves 19–43 % on synthetic graphs. In-place and zero-copy change ≈ 0 |

Full numbers, intervals and corrections: [`docs/experiment-design.md`](docs/experiment-design.md) §10–11.

## Interactive lab

`lab/` builds into one HTML file. It explains the problem, races the searches live in the browser and re-cuts the recorded results.

<p align="center">
  <img src="docs/media/lab-brief.gif" width="880" alt="Brief view: the toy kitchen's lattice of done sets replays two orders, then the verdict board re-cuts as the budget slider moves from 100 % to 1 % and back">
</p>

| Learn: walk an order by hand | Run: the searches race live (1.6× speed) |
|:---:|:---:|
| <img src="docs/media/lab-learn.gif" width="100%" alt="Learn view: stepping through the toy kitchen, then clicking the eight steps in turn to finish an order with peak 13"> | <img src="docs/media/lab-run.gif" width="100%" alt="Run view: eight search methods race on one graph; their headroom curves climb toward the optimum until the run finishes"> |

There are five views (keys 1–5): Brief, Learn, Run, Evidence and Method. The engine is a JavaScript port of the C++ methods. A port test holds it to the C++ pilot: the same graphs, heuristic peaks, exact optima and DP work. The same engine runs headless as `node lab/cli/peaklab.mjs`.

## What is inside `peakmem`

One C++20 translation unit (`src/main.cpp`) with no dependencies beyond the standard library and OpenMP.

| File | What it holds |
|---|---|
| `core.hpp` | Graph and generators, the memory simulator, the single evaluation counter, the key decoder, six production-style heuristics (stock, BFS, DFS reverse post-order, post-order from the outputs, greedy_delta, greedy_small), lower bound |
| `exact.hpp` | One done-set DP for four uses: exact optimum, exact window re-solve, beam search, uniform sampling of legal orders. Certified min-cut bounds |
| `ea.hpp` | Moves, budget-matched baselines, BRKGA, and one GA skeleton in which only the encoding and the crossover change |
| `hybrid.hpp` | PX-peak stitching at shared done sets (C2) and the exact window step (C3) |
| `gomea.hpp` | Linkage-aware gene-pool optimal mixing on random keys: groups from the graph, learned, or random (C4) |
| `arena.hpp` | Static arena by greedy-by-size placement, and an arena-aware polish |
| `experiments.hpp`, `exp_search.hpp` | Instance manifest, job runner and the experiments E0–E8, each writing `runs`, `trace` and `stats` CSVs |
| `solve.hpp` | `peakmem solve`: read a real graph file and order it |
| `selftest*.hpp` | Self-tests; the fast set runs before every experiment |

## How it fits together

```mermaid
flowchart LR
    G["graphs/<br/>3 real networks<br/>+ generators"] --> P["peakmem run e0…e8<br/>C++20 · OpenMP"]
    P --> R[("results/*.csv<br/>SHA256SUMS")]
    R --> B["guide/build.mjs<br/>aggregation"]
    B --> F["guide/figures/*.svg<br/>thesis figures"]
    B --> J["guide/lab-data.json"]
    R --> L["lab/<br/>one HTML file"]
    J --> L
    R --> S["studies/*<br/>follow-ups, read-only"]
```

## Protocol

- **Fixed before the runs.** [`docs/experiment-design.md`](docs/experiment-design.md) fixes the questions, the contrasts, the budgets and the keep / drop / not-scored rules before any search experiment runs.
- **Corrections in the open.** An audit on 2026-11-17 found three contrasts scored against the budget rule (fewer than 10 generations). They are now marked *not scored*, and the correction is recorded in place.
- **Pinned results.** `results/SHA256SUMS` pins every result file. The E2–E7 table was recomputed independently in Python from the raw CSVs and agrees.
- **Confirmation on fresh data.** Follow-up claims are confirmed with a pre-registration and fresh graphs (`studies/leximax-confirm/`). Exploratory results are labelled as such.

## Reproduce

Windows, PowerShell. Needs g++ (WinLibs: `winget install -e --id BrechtSanders.WinLibs.POSIX.UCRT`) and, for the lab, Node.js.

```powershell
.\build.ps1                              # writes peakmem.exe
.\peakmem.exe selftest
.\peakmem.exe run all --out results      # E0–E8; E2–E7 take about 13 minutes on 4 cores
.\peakmem.exe solve graphs\googlenet.txt --evals 100000
```

Check every result file (Git Bash): `cd results && sha256sum -c SHA256SUMS`.

Lab: `cd lab && npm install && npm run dev`, or `npm run build` to write `lab/dist/index.html`. Tests: `npm test`, then `npm run e2e`.

## Branches

| Branch | What it adds |
|---|---|
| `main` | The thesis code, experiments E0–E8 and the merged follow-up studies |
| `feat/evidence-viewer` | A rebuilt Evidence view in the lab: a map of every experiment and one page each, with live re-runs |
| `gp-rules` | A pre-registered study: genetic programming evolves a readable priority rule that beats the best of five heuristics in one pass |

## Limits

- **Graphs.**
  - E2–E7 use synthetic graphs with abstract tensor sizes.
  - The three real networks are built at layer level from the papers, not exported from a framework.
  - Fomin et al. find almost no reordering headroom on standard real networks, so the usefulness is limited to irregular wiring and, possibly, training graphs.
- **Memory model.**
  - The score is the simulated live peak, not the allocator arena (`studies/arena/` measures the gap: 0–17 %).
  - No order is run in a real runtime.
- **Pilot size.** There are few graphs per cell. Tier S saturates and serves as ground truth, not as a ranking.
- **Novelty.** Checked by web search; Scopus and DBLP checks are still due. The nearest prior art is listed in the design doc (§9).

## Repository map

| Path | What |
|---|---|
| `src/` | `peakmem` solver and experiments (C++20) |
| `graphs/` | GoogLeNet, DARTS and RandWire-WS graph files, and `make.mjs` |
| `results/` | Outputs of E0–E8: runs, traces, statistics, instance manifest, tiers, timing |
| `guide/` | `build.mjs` aggregation and the thesis figures in `guide/figures/` |
| `lab/` | Interactive lab (Vite + React), engine port, CLI and tests |
| `studies/` | Follow-up studies, one folder each |
| `docs/experiment-design.md` | Questions, decision rules, protocol, findings (§10), studies (§11), references (§12) |
| `docs/media/` | The GIFs on this page |

## Key references

- Paliwal et al., *REGAL*, ICLR 2020: the BRKGA baseline for peak memory on computation graphs.
- Bosman, Luong and Thierens, *Expanding from discrete Cartesian to permutation GOMEA*, GECCO 2016. Przewoźniczek et al., *Hybrid linkage learning for permutation optimization with GOMEA*, GECCO 2021 companion.
- Ahn et al., *Ordering Chaos* (Serenity), MLSys 2020; Wang et al., *HMCOS*, DAC 2022; Zhong et al., ICCAD 2023: DP and partition methods for peak-memory scheduling.
- Fomin, Koryabkin and Sheludko, *Peak-memory schedules you can trust*, arXiv 2610.23328 (unreviewed preprint): certified optimality, and how little headroom standard networks have.
- Jain et al., *Checkmate*, MLSys 2020; Steiner et al., *OLLA*, ICML 2023: recomputation and allocation.

All 39 references, with their verification status, are in the design doc (§12).
