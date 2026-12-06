# Exploration 2026-12-05 (exploratory, not pre-registered)

Two small studies run after the pilot. Neither touches `results/`; both read the project code read-only.

## combos/ — search-technique combinations beyond the exact wall, and solver RAM
12 graphs (randwire-n100 uniform/skewed t00–t02, randwire-n200 t00–t01, pumpkin-n200 t00), 3 seeds (8 for the closest contenders), budgets 1000 and 100 full evaluations per op. Scored against the certified bound `lb_trap`. The four reference methods reproduce `results/e8_runs.csv` exactly (144/144 rows).

- At 1000/op no combination beats GA keys + random 10-step window by more than seed noise.
- At 100/op, GA + leximax wins 8/2/2 over graphs (sign test p = 0.11): suggestive only. Confirmatory test: `studies/leximax-confirm/`.
- Leximax inside window LNS alone freezes the search (same peak at both budgets in 36/36 runs).
- Beam seeding and beam → LNS pipelines lose and add 60–470 MB RAM. Windows wider than 14 eat 63–99 % of the budget; k = 10 stays the default.
- Solver RAM (peak working set): GA / BRKGA / window LNS < 10 MB; exact DP ≈ 130 bytes per state (75 MB at a 500k cap, 260 MB at 2M); beam search 200–470 MB.

Build and rerun (Git Bash, from `combos/`): `g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o combo.exe main_combo.cpp -lpsapi`, then `sh run_all.sh`, `sh run_extra.sh`, `sh run_mem.sh`, `python analyse.py ../../../results`.

## memmodel/ — memory-saving techniques combined with ordering
Variants: A thesis model, B in-place, C zero-copy concat, D chain fusion, E arena size (greedy-by-size first fit). Exact done-set DP on the three real graphs and n50 synthetic groups; local search on randwire-n100.

- Reordering saves 19–43 % vs stock on randwire and synthetic graphs, 0 on GoogLeNet and DARTS (their peak is in the stem).
- Fusion is the only technique that moves the stem peak: GoogLeNet −42.5 %; DARTS −24.9 % only with fusion and reordering together. Fusing every chain is worse than no fusion on 4 of 20 synthetic graphs. Follow-up: `studies/fusion-search/`.
- In-place and zero-copy concat ≈ 0 on the live peak; zero-copy concat takes fused DARTS' arena/peak from 1.33 to 1.00.
- Arena fragmentation adds 0–17 % over the live-peak optimum; choosing the order for the arena cuts it to 0–3 %. Follow-up: `studies/arena/` and `src/arena.hpp`.
- Assumptions: in-place op names `/_sum$|^conv\d_output$|^softmax$|_add$/` on real graphs, 30 % of single-input ops on synthetic graphs; a fused chain needs no working memory (fusion gains are upper bounds).

Rerun (from `memmodel/`, about 5 min): `bash run.sh`. One graph: `node memmodel.mjs o.csv r.csv file:googlenet.txt`.
