"""Linkage from lifetime overlap: mechanism table, GOMEA tables and contrasts; writes res/summary.txt. Standard library only."""
import csv
import importlib.util
import os
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

PAIRS = [("S", "RS"), ("L", "R"), ("O", "RO"), ("Op", "ROp"), ("Opu", "ROpu"), ("Od", "ROd"), ("Su", "RSu"), ("Un", "RUn")]
LINKS = ["U", "S", "RS", "L", "R", "O", "RO", "Op", "ROp", "Opu", "ROpu", "Od", "ROd", "Su", "RSu", "Un", "RUn"]
VARIANTS = [("f32", "gom{}.f32"), ("f256", "gom{}.f256"), ("ims", "gom{}.ims"), ("t8.ims", "gom{}.t8.ims"), ("ims.ctx", "gom{}.ims.ctx"), ("f256.ctx", "gom{}.f256.ctx")]


def mechanism():
    path = os.path.join(HERE, "res", "mech.csv")
    if not os.path.exists(path):
        return []
    rows = list(csv.DictReader(open(path, newline="")))
    fam = lambda i: i.rsplit("-", 1)[0]
    srcs = list(dict.fromkeys(r["source"] for r in rows))
    cells = list(dict.fromkeys(fam(r["instance_id"]) for r in rows))
    out = ["=== Mechanism: Spearman correlation of each similarity source with measured (direction-flip) linkage, mean of 3 graphs per cell ==="]
    for col, label in (("spearman_all_pairs", "all pairs"), ("spearman_unordered_pairs", "unordered pairs only")):
        out.append(f"{label}:")
        out.append(f"  {'source':11}" + "".join(f"{c:>22}" for c in cells) + f"{'mean':>8}")
        for s in srcs:
            v = [mean(float(r[col]) for r in rows if r["source"] == s and fam(r["instance_id"]) == c) for c in cells]
            out.append(f"  {s:11}" + "".join(f"{x:22.3f}" for x in v) + f"{mean(v):8.3f}")
    return out + [""]


def section(D, budget):
    out = [f"=== {budget} evals/op: {len(D.configs)} configs, {len(D.graphs)} graphs, {len(D.rows)} runs ===", "", "Mean H, linkage x variant:"]
    out.append(f"  {'link':6}" + "".join(f"{v:>10}" for v, _ in VARIANTS) + f"{'gens f32':>10}{'gens f256':>10}{'gens ims':>10}{'pops ims':>10}")
    for k in LINKS:
        cells = "".join(f"{D.mean_h(fmt.format(k)):10.3f}" if fmt.format(k) in D.H else f"{'-':>10}" for _, fmt in VARIANTS)
        out.append(f"  {k:6}" + cells + f"{D.stat(f'gom{k}.f32', 'generations'):10.0f}{D.stat(f'gom{k}.f256', 'generations'):10.0f}{D.stat(f'gom{k}.ims', 'generations'):10.0f}{D.stat(f'gom{k}.ims', 'pops'):10.1f}")
    for c in ("gaW.f32", "gaW.ims"):
        out.append(f"  {c}: {D.mean_h(c):.3f}")
    out += ["", "Each source against its size-matched random control, mean H difference [95 % two-level bootstrap], W/T/L:"]
    for v, fmt in VARIANTS:
        out.append(f" {v}:")
        for a, b in PAIRS:
            if fmt.format(a) in D.H and fmt.format(b) in D.H:
                out.append(D.contrast_line(fmt.format(a), fmt.format(b), 18))
    out += ["", "Against single-op groups (U) and against the GA winner:"]
    for v, fmt in [("f32", "gom{}.f32"), ("f256", "gom{}.f256"), ("ims", "gom{}.ims"), ("ims.ctx", "gom{}.ims.ctx"), ("f256.ctx", "gom{}.f256.ctx")]:
        for k in ["L", "O", "Opu", "Od", "Su", "Un"]:
            if fmt.format(k) in D.H:
                out.append(D.contrast_line(fmt.format(k), fmt.format("U"), 18))
    for k in ["U", "L", "Su", "Od", "Opu"]:
        for v in ("ims.ctx", "f256.ctx"):
            if f"gom{k}.{v}" in D.H:
                out.append(D.contrast_line(f"gom{k}.{v}", "gaW.ims", 18))
                out.append(D.contrast_line(f"gom{k}.{v}", "gaW.f32", 18))
    out += ["", "Truncated trees (subsets of at most 8 ops) against full trees, IMS:"]
    for k in ["L", "O", "Opu", "Od", "Su"]:
        if f"gom{k}.t8.ims" in D.H:
            out.append(D.contrast_line(f"gom{k}.t8.ims", f"gom{k}.ims", 18))
    return out


lines = mechanism()
for b in (1000, 10000):
    path = os.path.join(HERE, "res", f"ol_{b}.csv")
    if os.path.exists(path):
        lines += section(cmp.Data(path), b) + [""]
text = "\n".join(lines)
print(text)
open(os.path.join(HERE, "res", "summary.txt"), "w", encoding="utf-8").write(text + "\n")
