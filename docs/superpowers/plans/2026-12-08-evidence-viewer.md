# Evidence viewer (lab `#experiments`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the lab's Evidence view with a two-level viewer: one map that says what the thesis works on and what every experiment found (E0–E8 and the five 2026-12 studies), and one detail page per experiment with its picture, setup, results, certainty, a live re-run and its numbers.

**Architecture:** React view in the existing Vite single-file lab. Level 1 `#experiments` (map), level 2 `#experiments/<id>` (detail). A catalog lists the 14 entries; pure data functions in `core/beyond.js` turn `results/e8_*.csv` and the study CSVs (imported raw) into chart rows; pilot numbers keep coming from `guide/lab-data.json` through `core/agg.js`. 3D (react-three-fiber) only where geometry carries meaning: the exact wall (E1, E8) and the done-set cube (PX-peak).

**Tech Stack:** React 19, Vite 8 + vite-plugin-singlefile, @react-three/fiber + drei, node:test, Playwright (msedge).

**Spec:** The user's request of 2026-12-08 (whoever opens the viewer must learn what the project works on; at-a-glance; thorough; animations and 3D where needed; use cases; run experiments with results), plus the research notes: NN/g dashboards (position/length, colour secondary, no pies/gauges/3D charts for quantities), NN/g progressive disclosure (two levels at most), Hullman et al. (intervals alone overstate effects: lead with per-graph outcomes), Blascheck et al. (bars read fastest at a glance).

## Global Constraints

- One self-contained HTML file; no new runtime dependency; no external origin.
- `results/` stays byte-identical (`results/SHA256SUMS`); `studies/` files are read, never written.
- `#experiments` keeps working; Evidence stays the 4th view (key 4).
- Every result number on screen is computed from `results/`, `studies/` or `guide/lab-data.json`; numbers that exist only in a study's analysis output are parsed from that file, and a test pins them.
- A verdict is always icon + word + colour; every chart has a table twin; every tooltip also opens on keyboard focus.
- `prefers-reduced-motion: reduce`: nothing plays by itself and nothing grows; every animation has a replay button.
- At most one WebGL scene mounted per page state.
- No personal paths (`C:/Users/...`, user names) in page text or commands.
- House tokens from `styles.css`; categorical slots keep their fixed order; the idea under test wears the emphasis hue, its control neutral grey.

## Review Focus

1. Unknown sub-route (`#experiments/nope`) shows the map, not a blank page. Test: e2e.
2. Starting a live re-run while another session exists asks inline before replacing it (no `window.confirm`). Test: e2e clicks Run twice.
3. 390 px wide: no horizontal page scroll on the map or a detail page. Test: e2e `scrollWidth <= innerWidth`.
4. WebGL unavailable: the 3D wall leaves the 2D chart and table usable (Stage fallback text plus the 2D twin rendered beside it).
5. Budget playback stops when the reader moves the budget slider.

---

### Task 1: Data core for E8 and the studies

**Files:** Create `lab/src/core/beyond.js`, `lab/test/beyond.test.mjs`.

**Interfaces (Produces):**
- `parseCsv(text) -> object[]` (header row, string values, CRLF-safe); `num(x) -> number|null`.
- `e8Graphs(rows) -> [{ id, group, family, n, ref, bound, exact }]` (same rule as `guide/build.mjs`).
- `e8Runs(graphs, runRows) -> Map<"method|id", peaks[]>`; `e8Rows(S, graphs, runMap) -> rows equal to D.e8.rows`.
- `e8Pairs(graphs, runMap, a, b, group) -> [{ inst: { id, family, idx }, a: h[], b: h[] }]` (input of `pairStats`).
- `lexiPairs(candRows, ctrlRows) -> pairs` from the `closed` column; `lexiDocumented(summaryText) -> { primary, s1, s2 }` each `{ meanDiff, hl, lo, hi, win, tie, loss, p? }`.
- `arenaSummary(rows) -> { graphs, bestMedian, bestMax, polishMedian, polishMax, notWorse, groups[] }` (ratios arena / live peak).
- `fusionRows(rows, alpha) -> [{ graph, group, n, stock, none, all, joint, k }]`.
- `cpsatSummary(rows) -> { graphs, optimal, newBest, boundGain, rows[] }`.

- [ ] Tests first, values from `docs/experiment-design.md` §10–11 and the study READMEs: `e8Rows` equals `D.e8.rows` (h to 4 decimals); leximax primary computed `meanDiff` 0.0427 (±0.00005), W/T/L 18/1/1, documented interval +0.0249…+0.0610, p 3.81e-6; arena median best 1.063, polish 1.020, polish not worse than heuristic on 104 of 105; fusion GoogLeNet α=0 joint/stock 0.475, all/stock 0.575; CP-SAT 27 graphs, optimal 5, new best 2, bound gain 0.
- [ ] Run `npm test`: new tests fail (module missing).
- [ ] Implement; run `npm test`: all pass.

### Task 2: Raw data bundle and routing

**Files:** Create `lab/src/beyond-data.js`; modify `lab/src/ui.jsx` (`useHashRoute` reads the first `/` segment; add `useHashSub(): string`), `lab/src/App.jsx` (import `views/Evidence.jsx`).

- `beyond-data.js` imports `?raw` texts (results/e8_graphs.csv, e8_runs.csv; studies arena.csv, fusion results_1/2.csv, cpsat e8_cpsat.csv, leximax primary CSVs + summary.txt, combos summary.csv, memmodel summary.csv) and exports `E8`, `LEXI`, `ARENA`, `FUSION`, `CPSAT`, `COMBOS`, `MEM`.
- [ ] `npm run build` succeeds; size printed stays far below 16 MB.

### Task 3: Charts that animate and the small marks

**Files:** Modify `lab/src/charts.jsx`.

- `RowsChart` positions dots and intervals with CSS transforms (transition 320 ms, off under reduced motion) and accepts `emph: Set<key>` (others drawn neutral).
- Add `MiniBars({ rows: [{key,label,v,emph}], max, fmt })`, `DivergingBars({ rows: [{key,label,v}], fmt })`, `DumbbellRows({ rows: [{key,label,a,b,c?}], ... })`.

### Task 4: Catalog, map and header animation

**Files:** Create `lab/src/views/Evidence.jsx` (map vs detail by `useHashSub`), `lab/src/views/evidence/catalog.jsx` (CHAPTERS, ENTRIES with `id, chapter, tag, question, status(), answer(), glance(), Body`), `lab/src/views/evidence/Map.jsx`, `lab/src/views/evidence/ProfileMorph.jsx`.

- Map: context header (question-led h1, 2-sentence lede, ProfileMorph of a 24-op pilot graph: best heuristic order vs exact optimum), tally, four chapter columns of entry rows (tag, stamp, question, answer, glance mark; whole row is a link), "Which method when" guide, tools (Compare, Planner kept from the old view, same ids).
- Returning from a detail scrolls to and focuses that entry's row.

### Task 5: Detail shell and pilot bodies

**Files:** Create `lab/src/views/evidence/Detail.jsx`, `lab/src/views/evidence/pilot.jsx`, `lab/src/views/evidence/mechanisms.jsx`; delete `lab/src/views/Experiments.jsx` (its parts move).

- Shell: back link, prev/next (ArrowLeft/ArrowRight, Escape = map), header (tag, stamp, question, answer), sections "In one picture", "What we did" (spec sheet), "What happened", "How sure", "Run it yourself", "Numbers and sources".
- Bodies E0, E1, C1/E2, E3, C2/E4, C3/E6, C4/E5, Full/E7 reuse MethodRows/Anytime/HeatChart/SharesChart/StripChart; budget slider with Play.
- Mechanisms on the toy, computed live: leximax tie-break, exact window (peak vs random place), PX-peak stitch in the Cube (shared done sets), keys decode.

### Task 6: 3D exact wall

**Files:** Modify `lab/src/scenes.jsx` (add `Wall({ cells, cap, highlight })`).

- Towers: x = size (24, 50, 100, 200), z = family, height = log10(median done sets); translucent ceiling at the 500,000 cap; capped cells drawn to the ceiling, hatched/ghosted; E8 groups highlighted; hover tooltips; grows once on mount unless reduced motion. 2D lines chart and table beside it.

### Task 7: Beyond the wall and the studies

**Files:** Create `lab/src/views/evidence/beyond.jsx` (bodies E8, leximax-confirm, CP-SAT, arena, fusion, exploration).

### Task 8: Run it yourself

**Files:** Create `lab/src/views/evidence/Replicate.jsx`.

- Runnable entries start one session (idea, control and references on graphs of the experiment) through `useRun()`; live curves and per-graph H next to the recorded value; inline confirm before replacing an existing session; quick (10 %) or full budget. Non-runnable entries list their headless commands with copy buttons.

### Task 9: Stale text, links, styles, tests

**Files:** Modify `lab/src/views/Notes.jsx` (the "Designed, not run yet" table: mark real networks and arena as run, link the studies), `lab/src/views/Overview.jsx` (link "Evidence, E6" to `#experiments/c3` etc.), `lab/src/styles.css`, `lab/e2e/lab.spec.mjs`; rebuild `lab/dist/index.html`.

- [ ] `npm test` passes; `npm run e2e` passes; screenshots at 1280 and 390 px reviewed.
