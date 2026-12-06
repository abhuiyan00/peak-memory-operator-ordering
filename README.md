# Evolutionary operator ordering for peak memory

Thesis code and data: *Evolutionary algorithms for operator ordering to reduce peak memory usage*.
Given a neural-network graph, find an execution order of its operators that keeps the peak of live tensor memory low.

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
