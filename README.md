<h1 align="center">Evidence viewer for the peak-memory thesis</h1>

<p align="center">
  <b>Branch <code>feat/evidence-viewer</code></b> · the interactive lab's new Evidence view<br>
  <i>Evolutionary algorithms for operator ordering to reduce peak memory usage</i>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca">
  <img alt="Vite single file" src="https://img.shields.io/badge/Vite%208-one%20HTML%20file-646cff">
  <img alt="3D" src="https://img.shields.io/badge/3D-react--three--fiber-000000">
  <img alt="Tests" src="https://img.shields.io/badge/tests-33%20unit%20%2B%2017%20end--to--end-2ea44f">
</p>

> **Every experiment on one page. Every number from the result files.** The Evidence view turns the thesis experiments (E0–E8) and the follow-up studies into a map a newcomer can read in a minute. Each card opens a page with the experiment's picture, setup, outcome, certainty, sources, and for six of them a live re-run in the browser beside the record.

<table align="center">
  <tr>
    <td align="center" width="20%"><h3>15</h3>experiments and studies, in 4 chapters</td>
    <td align="center" width="20%"><h3>6</h3>re-run live in the browser, beside the recorded result</td>
    <td align="center" width="20%"><h3>2</h3>levels only: the map and one page per experiment</td>
    <td align="center" width="20%"><h3>1 file</h3>3.0 MB of HTML; open it directly, no server</td>
    <td align="center" width="20%"><h3>all</h3>result numbers computed from the files at build time</td>
  </tr>
</table>

## The map

<p align="center">
  <img src="docs/media/evidence-map.gif" width="880" alt="Evidence map: the hero chart switches between the framework's order (peak 171) and the exact optimum (peak 106), then the E1 card opens its page, the arrow keys step to the next experiments and Esc returns to the map">
</p>

`#experiments` answers two questions before the reader scrolls: what the thesis works on, and what each experiment found.
- **The question first.** The header shows one 24-operation graph run twice: in the best order a framework would pick (peak 171) and in the exact optimum (peak 106). The gap is the problem.
- **Then the cards.** One card per experiment, in four chapters, each with its tag, verdict, question, one-sentence answer and a small chart.
- **Then the summary.** The page closes with "So which method, when?" and a tools page that compares any two methods or plans the main study.

| Chapter | Asks | Entries |
|---|---|---|
| 1 · Ground truth | Is the yardstick right, and is there anything to win? | **E0** the toy, checked by brute force · **E1** headroom and the exact wall |
| 2 · Six ideas, tested | Each idea against its own control, with the rule fixed before the runs | **C1 · E2** leximax fitness · **E3** encodings and baselines · **C2 · E4** PX-peak stitching · **C3 · E6** exact window · **C4 · E5** linkage · **Full · E7** full method and ablation |
| 3 · Beyond the exact wall | Where no optimum is known: the best combination, checked again | **E8** beyond the exact wall · combinations · leximax, confirmed · CP-SAT |
| 4 · Real memory | Does the saving survive allocators and the other memory tricks? | memory techniques · fusion search · arena size |

## One page per experiment

| 3D where the geometry means something | A replay beside the record (3× speed) |
|:---:|:---:|
| <img src="docs/media/evidence-3d.gif" width="100%" alt="E1: a 3D skyline of the exact solver's work by graph family and size, with red towers where it hits its cap; then C2: two parent orders stitched into a child path through the cube of done sets"> | <img src="docs/media/evidence-replay.gif" width="100%" alt="C1 page: the contrast runs live in the browser with 3 seeds; the live row fills in beside the recorded C++ row and finishes at +0.024 against the recorded +0.047"> |

Every page (`#experiments/<id>`) follows the same order, so a reader learns it once:

1. **Header.** The tag, the verdict (icon, word and colour), the question, and the answer in one sentence with its numbers.
2. **In one picture.** The figure that carries the result.
   - 3D appears only where the shape is the point: the exact solver's wall (E1, E8) and the cube of done sets in which PX-peak stitches two parents (C2).
3. **What we did.** The design as a spec sheet: graphs, budget, seeds, control, decision rule.
4. **What happened, and how sure.**
   - Per-graph outcomes come first, then intervals; intervals alone overstate effects (Hullman et al.).
   - Size and budget sliders re-cut the charts.
   - A budget playback shows how the result builds up.
5. **Run it yourself.**
   - Six experiments (E3, C1, C2, C3, E8, leximax-confirm) re-run in the browser on the engine of the Run view. The live row fills in beside the recorded C++ row.
   - The page asks inline before it replaces a running session.
   - Every page also lists the headless commands, with copy buttons.
6. **Numbers and sources.** The files each number comes from, and the caveats.

**Keys.** `1`–`5` switch views; on a page, `←` / `→` step between experiments and `Esc` returns to the card it came from.

## How it works

```mermaid
flowchart LR
    R["results/*.csv<br/>E0–E8, SHA-pinned"] --> L
    S["studies/*/res<br/>follow-up studies"] --> L
    G["guide/lab-data.json<br/>pilot aggregates"] --> L
    L["Data layer<br/>beyond-data.js raw imports<br/>core/beyond.js · core/agg.js"] --> C["Catalog<br/>15 entries"]
    C --> M["Map<br/>#experiments"]
    C --> D["Detail page<br/>#experiments/id"]
    D --> P["Live replay<br/>engine of the Run view<br/>and of the CLI"]
```

- **Data.** At build time, `beyond-data.js` imports the result CSVs and the study outputs as raw text. Pure functions in `core/beyond.js` turn them into chart rows: parsers for E8, leximax, arena, fusion and CP-SAT. Pilot numbers come from `guide/lab-data.json` through `core/agg.js`, the same aggregation as the thesis figures.
- **Catalog.** `views/evidence/catalog.jsx` lists the 15 entries. Each entry holds its id (the address), chapter, tag, question, verdict, a one-sentence answer computed from the data, a mini chart, the page body, the replay set-up and the commands.
- **Pages.** `Map.jsx` and `Detail.jsx` draw every entry the same way. The bodies live in `pilot.jsx` (E0–E7), `beyond.jsx` (E8 and the studies) and `mechanisms.jsx`. The mechanisms are live toy demos of leximax tie-breaking, the exact window, PX-peak stitching and key decoding.
- **Replay.** `Replicate.jsx` starts a session through `useRun()`. That is the same engine as the Run view and `node cli/peaklab.mjs`, so a replay in the page equals a headless run.

## Design rules it keeps

| Rule | How it is held |
|---|---|
| No number typed by hand | Every result on screen is computed from `results/`, `studies/` or `guide/lab-data.json`. Unit tests pin the headline values to the thesis text |
| Read at a glance | Position and length carry the quantities. Colour is secondary; there are no pies, gauges or 3D charts for quantities (NN/g, Blascheck et al.) |
| Two levels, no deeper | Map, then page (NN/g progressive disclosure) |
| Never colour alone | A verdict is icon, word and colour. Every chart has a table twin. Every tooltip also opens on keyboard focus |
| Motion is optional | Under `prefers-reduced-motion`, nothing plays by itself and nothing grows. Every animation has a replay button |
| 3D degrades | At most one WebGL scene at a time. Without WebGL, each 3D view leaves its 2D chart, table and numbers |
| Any screen | No sideways scroll at 390 px. Dark theme follows the system setting or `data-theme` |
| Data stays read-only | `results/` stays byte-identical to `results/SHA256SUMS`; `studies/` is read, never written |

## Run it

```sh
cd lab
npm install
npm run dev        # development server
npm run build      # writes lab/dist/index.html: one file, open it directly
npm test           # 33 unit tests: engine, ports, golden values, CLI, and 14 for the evidence data layer
npm run e2e        # builds, then 17 Playwright tests in Edge (6 on the Evidence view)
```

The end-to-end suite covers the shell, the Brief, Learn, Run and Method views, and these Evidence checks:
- an unknown address falls back to the map;
- Esc and Back return the reader to the card;
- arrow keys step between experiments;
- sliders re-cut the charts;
- a replay asks before it replaces a session;
- without WebGL, the 3D views fall back to charts and tables.

It also runs an accessibility smoke test on every page, the 390 px no-sideways-scroll check and the dark-theme check.

## What this branch changes

| Path | Change |
|---|---|
| `lab/src/views/Evidence.jsx`, `lab/src/views/evidence/` | New: map, detail shell, catalog, chapter bodies, mechanisms, replay, shared pieces |
| `lab/src/core/beyond.js`, `lab/src/beyond-data.js` | New: data layer for E8 and the follow-up studies |
| `lab/src/views/Experiments.jsx` | Removed; its parts moved into the evidence pages |
| `lab/src/charts.jsx`, `scenes.jsx`, `styles.css`, `ui.jsx` | Animated rows, small bars, diverging bars and dumbbells; the 3D wall; sub-routes `#experiments/<id>` |
| `lab/test/beyond.test.mjs`, `lab/e2e/lab.spec.mjs` | 14 new data tests; the Evidence end-to-end tests |
| `lab/dist/index.html` | Rebuilt single-file lab |
| `docs/superpowers/plans/2026-12-08-evidence-viewer.md` | The implementation plan |

Everything else (`src/`, `results/`, `guide/`, `studies/`) is the thesis code from `main`, unchanged.

## The rest of the lab

| View | Key | What it does |
|---|---|---|
| Brief | 1 | The problem in one screen and the verdict board, re-cut by budget |
| Learn | 2 | Walk an order by hand on the 8-step toy |
| Run | 3 | The search methods race live on one graph, in a Web Worker |
| **Evidence** | **4** | **This branch: the map and the experiment pages** |
| Method | 5 | Protocol, settings and the headless commands |

## Status and limits

- **Not merged into `main`.** The data snapshot is the one on this branch. It does not include the `gp-rules` study, which lives on its own unmerged branch.
- **Live replays use quick modes.** The default is fewer seeds, or fewer graphs for E8, so a replay finishes in the browser. The full recorded design is one click away, but slow on a laptop.
- **Some entries cannot run in the page.** E0's brute-force check runs live, but CP-SAT, fusion, arena and the memory-technique study need the C++ build or Python. Their pages list the commands instead.

## Repository map

| Path | What |
|---|---|
| `lab/` | **The interactive lab; this branch adds its Evidence view** |
| `src/` | `peakmem`: exact DP, certified lower bounds, heuristics, beam, GA / BRKGA / GOMEA, window LNS, arena planner (C++20, one translation unit) |
| `graphs/` | Benchmark graphs: real networks and synthetic families |
| `results/` | Experiments E0–E8, pinned by `results/SHA256SUMS` (`cd results && sha256sum -c SHA256SUMS`) |
| `studies/` | Follow-up studies, one folder each, with its own README |
| `guide/` | Thesis figures built from `results/` |
| `docs/experiment-design.md` | Questions, decision rules and protocol, fixed before the runs; results in §11 |

The C++ side builds with `.\build.ps1` (g++, WinLibs) and checks itself with `.\peakmem.exe selftest`.
