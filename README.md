# Evolutionary operator ordering for peak memory

Thesis code and data: *Evolutionary algorithms for operator ordering to reduce peak memory usage*.
Given a neural-network graph, find an execution order of its operators that keeps the peak of live tensor memory low.

## Interactive lab

`lab/` builds into one HTML file that explains the problem, races the searches live in the browser and re-cuts the recorded results.

<p align="center">
  <img src="docs/media/lab-brief.gif" width="880" alt="Brief view: the toy kitchen's lattice of done sets replays two orders, then the verdict board re-cuts as the budget slider moves from 100 % to 1 % and back">
</p>

| Learn: walk an order by hand | Run: the searches race live (1.6× speed) |
|:---:|:---:|
| <img src="docs/media/lab-learn.gif" width="100%" alt="Learn view: stepping through the toy kitchen, then clicking the eight steps in turn to finish an order with peak 13"> | <img src="docs/media/lab-run.gif" width="100%" alt="Run view: eight search methods race on one graph; their headroom curves climb toward the optimum until the run finishes"> |

### Evidence

The Evidence view maps all 15 experiments and follow-up studies on one page. Each card opens a page with its picture, method, result, confidence, a replay and its sources; ← and → step between pages, Esc goes back to the card.

<p align="center">
  <img src="docs/media/evidence-map.gif" width="880" alt="Evidence map: the hero chart switches between the framework's order (peak 171) and the exact optimum (peak 106), then the E1 card opens its page, the arrow keys step to the next experiments and Esc returns to the map">
</p>

| 3D: the exact solver's wall, the stitch cube | Replay: C1 reruns beside the record (3× speed) |
|:---:|:---:|
| <img src="docs/media/evidence-3d.gif" width="100%" alt="E1: a 3D skyline of the exact solver's work by graph family and size, with red towers where it hits its cap; then C2: two parent orders stitched into a child path through the cube of done sets"> | <img src="docs/media/evidence-replay.gif" width="100%" alt="C1 page: the contrast runs live in the browser with 3 seeds; the live row fills in beside the recorded C++ row and finishes at +0.024 against the recorded +0.047"> |

## Layout

| Path | What |
|---|---|
| `src/` | `peakmem`: exact DP, certified lower bounds, heuristics, beam, GA/BRKGA/GOMEA, window LNS, arena planner. One C++20 translation unit (`src/main.cpp`). |
| `graphs/` | Benchmark graphs (real networks and synthetic families). |
| `results/` | Experiment outputs E0–E8. `results/SHA256SUMS` pins every file. |
| `docs/experiment-design.md` | Questions, decision rules and protocol, fixed before the runs; results in §11. |
| `lab/` | Interactive lab (Vite + React) that draws from `results/`. |
| `guide/` | Thesis figures built from `results/`. |
| `studies/` | Follow-up studies, one folder each, with its own README. |

## Build and run

```
.\build.ps1                      # needs g++ (WinLibs); writes peakmem.exe
.\peakmem.exe selftest
.\peakmem.exe run all --out results
.\peakmem.exe solve graphs\<graph>.txt --evals 100000
```

Check results: `cd results && sha256sum -c SHA256SUMS`.

Lab: `cd lab && npm install && npm run dev` (`npm run build` writes `lab/dist/index.html`).
