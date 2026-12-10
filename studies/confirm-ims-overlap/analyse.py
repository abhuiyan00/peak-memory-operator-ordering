"""Pre-registered confirmation of round 2: four primary verdicts (Holm) and the exploratory secondaries. Standard library only.

usage: python analyse.py           prints the analysis and writes res/summary.txt
       python analyse.py selftest  checks the Holm step-down on known values
The statistics are the helpers of studies/leximax-confirm/analyse.py (exact one-sided Wilcoxon signed-rank with Pratt
zeros, two-level percentile bootstrap with seed 20261206, Hodges-Lehmann, A12, the verdict rule), imported unchanged.
"""
import csv
import importlib.util
import os
import sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, "res")
PROJECT = os.path.normpath(os.path.join(HERE, "..", ".."))
spec = importlib.util.spec_from_file_location("lc", os.path.join(PROJECT, "studies", "leximax-confirm", "analyse.py"))
lc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lc)

# (id, file, candidate, control, what): candidate - control, one-sided H1 d > 0
PRIMARY = [("H1", "p1000.csv", "gaW.rs32", "gaW.f32", "GA winner: restart on stall vs fixed population 32, 1000 evals/op"),
           ("H2", "p10000.csv", "gomL.ims", "gomL.f32", "GOMEA, learned tree: IMS vs fixed population 32, 10000 evals/op"),
           ("H3", "p10000.csv", "gaW.rs32", "gomLc.ims", "GA winner with restarts vs best GOMEA (IMS, window + seed), 10000 evals/op"),
           ("H4", "p10000.csv", "gomLc.ims", "gomRc.ims", "GOMEA IMS + ctx: learned tree vs the same tree with op labels permuted, 10000 evals/op")]
SECONDARY = [("S1", "p10000.csv", "gaW.rs32", "s10000.csv", "gaW.f32", "H1 at 10000 evals/op"),
             ("S2", "s100.csv", "gaW.rs32", "s100.csv", "gaW.f32", "H1 at 100 evals/op"),
             ("S3", "s10000.csv", "gaW.ims.s0", "p10000.csv", "gaW.rs32", "GA: IMS without stall limit vs restart on stall, 10000 evals/op"),
             ("S4", "p10000.csv", "gomLc.ims", "s10000.csv", "gomUc.ims", "GOMEA IMS + ctx: learned tree vs single-op groups, 10000 evals/op"),
             ("S5", "p10000.csv", "gomLc.ims", "p10000.csv", "gomL.ims", "GOMEA IMS, learned tree: with vs without window + seed, 10000 evals/op")]


def rows(name):
    path = os.path.join(RES, name)
    return list(csv.DictReader(open(path, newline=""))) if os.path.exists(path) else None


def bg(data, f, cfg):
    x = lc.by_graph(data[f], cfg)
    assert x, f"no rows for {cfg} in {f}"
    return x


def holm(ps):
    """Holm step-down adjusted p-values, in input order."""
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, run = [0.0] * len(ps), 0.0
    for k, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - k) * ps[i]))
        adj[i] = run
    return adj


def freshness(lines):
    graphs = rows("graphs.csv")
    if not graphs:
        return lines.append("no res/graphs.csv yet")
    old = {r["graph_hash"] for r in csv.DictReader(open(os.path.join(PROJECT, "results", "instances.csv"), newline=""))}
    for other in ("confirm-winner", "gp-beam"):
        p = os.path.join(PROJECT, "studies", other, "res", "graphs.csv")
        if os.path.exists(p):
            old |= {r["graph_hash"] for r in csv.DictReader(open(p, newline=""))}
    clash = [g["instance_id"] for g in graphs if g["graph_hash"] in old]
    lines.append(f"fresh graphs: {len(graphs)}; graph_hash found in results/instances.csv or earlier fresh sets: {len(clash)} {clash}")
    by_cell = {}
    for g in graphs:
        by_cell.setdefault(g["instance_id"].rsplit("-", 1)[0], []).append(g["instance_id"].rsplit("-", 1)[1])
    lines.append("  kept per cell: " + "; ".join(f"{c} {' '.join(v)}" for c, v in sorted(by_cell.items())))


def pops(lines, data):
    lines.append("\nIMS and restart: populations per run (mean) and largest population reached (mean, max):")
    for f, rs in sorted(data.items()):
        for cfg in sorted({r["config"] for r in rs}):
            sub = [r for r in rs if r["config"] == cfg]
            if "ims" in cfg or "rs" in cfg:
                mp = [float(r["max_pop"]) for r in sub]
                lines.append(f"  {f:12} {cfg:12} pops {mean(float(r['pops']) for r in sub):7.1f}; max_pop mean {mean(mp):7.0f}, max {max(mp):.0f}")


def load():
    data = {f: rows(f) for f in {p[1] for p in PRIMARY} | {s[1] for s in SECONDARY} | {s[3] for s in SECONDARY}}
    return {f: r for f, r in data.items() if r}


def primary(data, lines):
    """[(id, cand, ctrl, what, contrast, Holm p, verdict)]; Holm p and verdict are None until all four are in."""
    res = [(hid, a, b, what, lc.contrast(bg(data, f, a), bg(data, f, b), f"PRIMARY {hid}: {a} vs {b} ({what})", lines, test=True))
           for hid, f, a, b, what in PRIMARY if f in data]
    if len(res) < len(PRIMARY):
        return [r + (None, None) for r in res]
    return [r + (p, lc.verdict(dict(r[4], p=p)).replace("Wilcoxon p", "Holm-adjusted p")) for r, p in zip(res, holm([r[4]["p"] for r in res]))]


def secondary(data, lines):
    """[(id, cand, ctrl, what, contrast)] for the secondaries whose files are in."""
    return [(sid, a, b, what, lc.contrast(bg(data, fa, a), bg(data, fb, b), f"{sid} (exploratory): {a} vs {b} ({what})", lines))
            for sid, fa, a, fb, b, what in SECONDARY if fa in data and fb in data]


def main():
    lines = []
    freshness(lines)
    data = load()
    res = primary(data, lines)
    if res and res[0][5] is not None:
        lines.append("\n=== VERDICTS (pre-registered rule; Wilcoxon p Holm-adjusted over H1-H4, familywise alpha 0.05) ===")
        for hid, a, b, _, c, p, v in res:
            lines.append(f"  {hid}: {a} - {b}: d {mean(c['d']):+.4f} [{c['lo']:+.4f}, {c['hi']:+.4f}], W/T/L {'/'.join(map(str, c['wtl']))}, "
                         f"p {c['p']:.3g}, Holm p {p:.3g} -> {v}")
    secondary(data, lines)
    pops(lines, data)
    text = "\n".join(lines)
    print(text)
    open(os.path.join(RES, "summary.txt"), "w", encoding="utf-8", newline="\n").write(text + "\n")


def selftest():
    a = holm([0.01, 0.04, 0.03, 0.005])  # sorted: 0.005*4, 0.01*3, 0.03*2, 0.04*1 -> 0.02, 0.03, 0.06, 0.06
    assert [round(x, 9) for x in a] == [0.03, 0.06, 0.06, 0.02], a
    assert holm([0.9, 0.8]) == [1.0, 1.0] and holm([0.2]) == [0.2]
    print("analyse selftest: ok")


if __name__ == "__main__":
    selftest() if sys.argv[1:] == ["selftest"] else main()
