"""Table and paired contrasts for one results CSV of the shared harness (perm.hpp). Standard library only.

Used by studies/gomea-budget and studies/gp-beam:  report(path, contrasts, title) -> list of lines.
H per run = closed (headroom closed against lb_trap); seeds are averaged per (config, graph); the graph is the unit.
Interval: 95 % two-level bootstrap (graphs, then seeds), boot_diff of analyse.py. Exploratory: no p-values.
"""
import csv
import importlib.util
import os
from collections import defaultdict
from statistics import mean

_spec = importlib.util.spec_from_file_location("pa", os.path.join(os.path.dirname(os.path.abspath(__file__)), "analyse.py"))
pa = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pa)


def report(path, contrasts, title):
    rows = list(csv.DictReader(open(path, newline="")))
    by = defaultdict(lambda: defaultdict(list))
    for r in rows:
        by[r["config"]][r["instance_id"]].append(r)
    configs = list(dict.fromkeys(r["config"] for r in rows))
    graphs = sorted({r["instance_id"] for r in rows})
    H = {c: {g: [float(r["closed"]) for r in by[c][g]] for g in graphs} for c in configs}
    pk = {c: {g: mean(float(r["best_peak"]) for r in by[c][g]) for g in graphs} for c in configs}

    def m(c, key):
        v = [float(r[key]) for g in graphs for r in by[c][g] if r.get(key, "-1") not in ("", "-1")]
        return mean(v) if v else float("nan")

    def gmin(c):
        v = [float(r["generations"]) for g in graphs for r in by[c][g] if float(r["generations"]) >= 0]
        return min(v) if v else float("nan")

    out = [f"=== {title}: {len(configs)} configs, {len(graphs)} graphs, {len(rows)} runs, evals/op {sorted({r['evals_per_op'] for r in rows})} ===",
           f"{'config':22} {'mean H':>7} {'gap%':>6} {'gens':>7} {'min gens':>8} {'s/run':>6} {'proved':>7}"]
    order = sorted(configs, key=lambda c: -mean(mean(H[c][g]) for g in graphs))
    for c in order:
        proved = sum(1 for g in graphs for r in by[c][g] if r.get("proved_opt") == "1")
        runs = sum(len(by[c][g]) for g in graphs)
        out.append(f"{c:22} {mean(mean(H[c][g]) for g in graphs):7.3f} {m(c, 'gap_pct'):6.2f} {m(c, 'generations'):7.0f} {gmin(c):8.0f} {m(c, 'time_s'):6.2f} {proved:>3}/{runs}")
    out.append("paired contrasts, mean H(a) - H(b) [95 % two-level bootstrap], W/T/L over graphs by seed-mean peak:")
    for a, b in contrasts:
        if a not in H or b not in H:
            continue
        lo, hi = pa.boot_diff(H[a], H[b], graphs)
        d = mean(mean(H[a][g]) for g in graphs) - mean(mean(H[b][g]) for g in graphs)
        w = sum(pk[a][g] < pk[b][g] for g in graphs)
        t = sum(pk[a][g] == pk[b][g] for g in graphs)
        out.append(f"  {a:22} vs {b:22} {d:+.3f} [{lo:+.3f}, {hi:+.3f}]  {w}/{t}/{len(graphs) - w - t}")
    out.append("per graph seed-mean peak (lb_trap):")
    for g in graphs:
        out.append(f"  {g:28} lb {by[configs[0]][g][0]['lb_trap']:>5} " + " ".join(f"{c}={pk[c][g]:.1f}" for c in order[:6]))
    return out
