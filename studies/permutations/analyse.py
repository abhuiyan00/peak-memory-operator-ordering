"""Rank the permutation screen. Standard library only.

usage: python analyse.py <runs.csv> <out_prefix> [--pick N]
  writes <out_prefix>_ranking.csv (every config, best first) and <out_prefix>_summary.txt;
  --pick N also writes <out_prefix>_pick.txt: the top N configs, the best config of every engine and the baselines.

Score per run: H = (ref - peak) / (ref - lb_trap), ref = best of five heuristics, lb_trap = certified bound.
Seeds are averaged per (config, graph) first; the graph is the unit (as in docs/experiment-design.md section 7).
Order: mean H over graphs, then mean rank over graphs (rank of the seed-mean peak among all configs on that graph).
"""
import csv
import random
import sys
from collections import defaultdict
from statistics import mean, median

BASE = "gakeys.peak.wr.s0"  # the E8 winner: GA random keys + random 10-step window, peak fitness, no seed
ALWAYS = [BASE, "brkga.peak.w0.s0", "ref.beam"]  # baselines carried into the next stage


def load(path):
    rows = list(csv.DictReader(open(path, newline="")))
    by = defaultdict(lambda: defaultdict(list))  # config -> graph -> [row]
    meta = {}
    for r in rows:
        by[r["config"]][r["instance_id"]].append(r)
        meta[r["config"]] = (r["engine"], r["fit"], r["win"], r["seed_mode"])
    return by, meta


def ranks(values):  # average ranks, 1 = smallest
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def boot_diff(a, b, graphs, reps=2000, seed=1):
    """95 % two-level bootstrap interval (graphs, then seeds) of mean H(a) - mean H(b); a, b: graph -> [H per seed]."""
    rng = random.Random(seed)
    stats = []
    for _ in range(reps):
        gs = [rng.choice(graphs) for _ in graphs]
        d = []
        for g in gs:
            ha = [rng.choice(a[g]) for _ in a[g]]
            hb = [rng.choice(b[g]) for _ in b[g]]
            d.append(mean(ha) - mean(hb))
        stats.append(mean(d))
    stats.sort()
    return stats[int(0.025 * reps)], stats[int(0.975 * reps) - 1]


def main():
    path, prefix = sys.argv[1], sys.argv[2]
    pick = int(sys.argv[sys.argv.index("--pick") + 1]) if "--pick" in sys.argv else 0
    by, meta = load(path)
    configs = sorted(by)
    graphs = sorted({g for c in configs for g in by[c]})
    for c in configs:
        assert set(by[c]) == set(graphs), f"{c} misses graphs"

    H = {c: {g: [float(r["closed"]) for r in by[c][g]] for g in graphs} for c in configs}
    peak = {c: {g: mean(float(r["best_peak"]) for r in by[c][g]) for g in graphs} for c in configs}
    gap = {c: mean(mean(float(r["gap_pct"]) for r in by[c][g]) for g in graphs) for c in configs}
    rank_of = defaultdict(list)
    for g in graphs:
        rk = ranks([peak[c][g] for c in configs])
        for c, x in zip(configs, rk):
            rank_of[c].append(x)

    def col(c, key):
        v = [float(r[key]) for g in graphs for r in by[c][g] if float(r[key]) >= 0]
        return mean(v) if v else -1

    rec = {}
    for c in configs:
        hg = [mean(H[c][g]) for g in graphs]
        w = t = l = 0
        if BASE in H:
            for g in graphs:
                d = peak[BASE][g] - peak[c][g]
                w, t, l = w + (d > 0), t + (d == 0), l + (d < 0)
        arena = mean(float(r["arena"]) / float(r["best_peak"]) for g in graphs for r in by[c][g])
        rec[c] = dict(H=mean(hg), Hmed=median(hg), Hmin=min(hg), gap=gap[c], rank=mean(rank_of[c]), wtl=f"{w}/{t}/{l}",
                      gens=col(c, "generations"), time=col(c, "time_s"), best_at=col(c, "best_at_share"), arena=arena)
    order = sorted(configs, key=lambda c: (-rec[c]["H"], rec[c]["rank"]))

    with open(prefix + "_ranking.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["rank", "config", "engine", "fit", "win", "seed", "mean_H", "median_H", "min_H", "mean_gap_pct", "mean_rank", "wtl_vs_base",
                    "generations", "time_s", "best_at_share", "arena_over_peak"])
        for i, c in enumerate(order, 1):
            r = rec[c]
            w.writerow([i, c, *meta[c], f"{r['H']:.4f}", f"{r['Hmed']:.4f}", f"{r['Hmin']:.4f}", f"{r['gap']:.3f}", f"{r['rank']:.1f}", r["wtl"],
                        f"{r['gens']:.0f}", f"{r['time']:.3f}", f"{r['best_at']:.3f}", f"{r['arena']:.4f}"])

    out = []
    p = out.append
    runs = sum(len(by[c][g]) for c in configs for g in graphs)
    evals = {r["evals_per_op"] for c in configs for g in graphs for r in by[c][g]}
    p(f"{len(configs)} configs, {len(graphs)} graphs, {runs} runs, evals/op {sorted(evals)}. Base = {BASE}.")
    p("H = headroom closed against the certified bound (1 = proved optimal, 0 = best of five). W/T/L = graphs where the config's seed-mean peak is lower / equal / higher than the base's.")
    p("")
    hdr = f"{'#':>3} {'config':24} {'mean H':>7} {'med H':>6} {'min H':>6} {'gap%':>6} {'rank':>6} {'W/T/L':>7} {'gens':>6} {'arena/pk':>8}"

    def line(i, c):
        r = rec[c]
        return f"{i:>3} {c:24} {r['H']:7.3f} {r['Hmed']:6.3f} {r['Hmin']:6.3f} {r['gap']:6.2f} {r['rank']:6.1f} {r['wtl']:>7} {r['gens']:6.0f} {r['arena']:8.3f}"

    p("=== Top 30 ===")
    p(hdr)
    for i, c in enumerate(order[:30], 1):
        p(line(i, c))
    p("")
    p("=== Bottom 10 ===")
    p(hdr)
    for i, c in enumerate(order[-10:], len(order) - 9):
        p(line(i, c))
    p("")
    p("=== Best config per engine ===")
    p(hdr)
    seen = set()
    for i, c in enumerate(order, 1):
        e = meta[c][0]
        if e not in seen:
            seen.add(e)
            p(line(i, c))
    p("")
    p("=== Main effects (mean H over all configs with that level; the factorial engines only) ===")
    fact = [c for c in configs if meta[c][0] not in ("ref", "beam", "random", "greedyms")]
    for k, name in enumerate(["engine", "fitness", "window", "seed"]):
        lv = defaultdict(list)
        for c in fact:
            lv[meta[c][k]].append(rec[c]["H"])
        p(f"  {name:8} " + "  ".join(f"{x} {mean(v):.3f} (best {max(v):.3f}, n={len(v)})" for x, v in sorted(lv.items(), key=lambda kv: -mean(kv[1]))))
    p("")
    for k, name, levels in [(2, "window", ["w0", "wr", "wp"]), (3, "seed", ["s0", "s5", "s6"]), (1, "fitness", ["peak", "lexi", "sum"])]:
        engines = sorted({meta[c][0] for c in fact}, key=lambda e: -mean(rec[c]["H"] for c in fact if meta[c][0] == e))
        p(f"=== Two-way: engine x {name} (mean H) ===")
        p(f"  {'engine':10}" + "".join(f"{x:>8}" for x in levels))
        for e in engines:
            cells = []
            for x in levels:
                v = [rec[c]["H"] for c in fact if meta[c][0] == e and meta[c][k] == x]
                cells.append(f"{mean(v):8.3f}" if v else f"{'-':>8}")
            p(f"  {e:10}" + "".join(cells))
        p("")
    if BASE in H:
        p("")
        p(f"=== Top 15 against the base: mean H difference, 95 % two-level bootstrap interval ({len(graphs)} graphs; exploratory) ===")
        for c in order[:15]:
            if c == BASE:
                continue
            lo, hi = boot_diff(H[c], H[BASE], graphs)
            d = rec[c]["H"] - rec[BASE]["H"]
            p(f"  {c:24} {d:+.3f} [{lo:+.3f}, {hi:+.3f}]  W/T/L {rec[c]['wtl']}")
    p("")
    p("=== Per graph: best config and its seed-mean peak (ref / GPP / lb_trap) ===")
    for g in graphs:
        b = min(configs, key=lambda c: (peak[c][g], rank_of[c]))
        r0 = by[configs[0]][g][0]
        p(f"  {g:28} ref {r0['ref']:>5} gpp {r0['gpp']:>5} lb {r0['lb_trap']:>5}  best {peak[b][g]:8.1f} by {b}  (base {peak[BASE][g]:.1f})" if BASE in peak else f"  {g} best {b}")
    text = "\n".join(out)
    open(prefix + "_summary.txt", "w").write(text + "\n")
    print(text)

    if pick:
        chosen = list(order[:pick])
        seen = set()
        for c in order:
            e = meta[c][0]
            if e not in seen:
                seen.add(e)
                if c not in chosen and e != "ref":
                    chosen.append(c)
        for c in ALWAYS:
            if c in configs and c not in chosen:
                chosen.append(c)
        open(prefix + "_pick.txt", "w").write("\n".join(chosen) + "\n")
        print(f"\npicked {len(chosen)} configs -> {prefix}_pick.txt")


if __name__ == "__main__":
    main()
