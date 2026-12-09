"""Confirmation of the permutation-screen winner: primary verdict and the exploratory secondaries. Standard library only.

usage: python analyse.py      prints the analysis and writes res/summary.txt
The statistics are the helpers of studies/leximax-confirm/analyse.py (exact one-sided Wilcoxon signed-rank with Pratt
zeros, two-level percentile bootstrap with seed 20261206, Hodges-Lehmann, A12, the verdict rule), imported unchanged.
"""
import csv
import importlib.util
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, "res")
PROJECT = os.path.normpath(os.path.join(HERE, "..", ".."))
spec = importlib.util.spec_from_file_location("lc", os.path.join(PROJECT, "studies", "leximax-confirm", "analyse.py"))
lc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lc)

A, B = "gakeys.sum.wr.s6", "gakeys.peak.wr.s0"
ABLATIONS = [("gakeys.sum.wr.s5", "GP rule removed from the seed"), ("gakeys.sum.wr.s0", "no seed"),
             ("gakeys.peak.wr.s6", "sum tie-break removed"), ("gakeys.sum.w0.s6", "window removed")]


def rows(name):
    path = os.path.join(RES, name)
    return list(csv.DictReader(open(path, newline=""))) if os.path.exists(path) else None


def freshness(lines):
    graphs = rows("graphs.csv")
    old = {r["graph_hash"] for r in csv.DictReader(open(os.path.join(PROJECT, "results", "instances.csv"), newline=""))}
    clash = [g["instance_id"] for g in graphs if g["graph_hash"] in old]
    lines.append(f"fresh graphs: {len(graphs)}; graph_hash found in results/instances.csv: {len(clash)} {clash}")
    by_cell = {}
    for g in graphs:
        by_cell.setdefault(g["instance_id"].rsplit("-", 1)[0], []).append(g["instance_id"].rsplit("-", 1)[1])
    lines.append("  kept per cell: " + "; ".join(f"{c} {' '.join(v)}" for c, v in sorted(by_cell.items())))
    return graphs


def main():
    lines = []
    freshness(lines)
    prim = rows("primary_1000.csv")
    if prim:
        c = lc.contrast(lc.by_graph(prim, A), lc.by_graph(prim, B), f"PRIMARY: {A} vs {B}, 1000 evals/op, duplicates charged", lines, test=True)
        lines.append(f"VERDICT (pre-registered rule): {lc.verdict(c)}")
    s1 = rows("s1_100.csv")
    if s1:
        lc.contrast(lc.by_graph(s1, A), lc.by_graph(s1, B), f"S1 (exploratory): {A} vs {B}, 100 evals/op, duplicates charged", lines)
    s2 = rows("s2_free_1000.csv")
    if s2:
        lc.contrast(lc.by_graph(s2, A), lc.by_graph(s2, B), f"S2 (exploratory): {A} vs {B}, 1000 evals/op, duplicates FREE (pilot accounting)", lines)
        if prim:
            for cfg in (A, B):
                lc.contrast(lc.by_graph(s2, cfg), lc.by_graph(prim, cfg), f"S2 (exploratory): {cfg} free duplicates vs charged", lines)
    s3 = rows("s3_ablation_1000.csv")
    if s3 and prim:
        for cfg, what in ABLATIONS:
            lc.contrast(lc.by_graph(prim, A), lc.by_graph(s3, cfg), f"S3 (exploratory): winner vs {cfg} ({what}), 1000 evals/op, charged", lines)
    text = "\n".join(lines)
    print(text)
    open(os.path.join(RES, "summary.txt"), "w").write(text + "\n")


if __name__ == "__main__":
    main()
