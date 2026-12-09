"""README figures for linkage from lifetime overlap. Standard library only.
usage: python figures.py  -> fig/mechanism.svg (correlation with measured linkage), fig/controls_<budget>.svg (each source
                             against its size-matched random control), fig/table_<budget>.svg (mean H, source x variant)
"""
import csv
import importlib.util
import os
import sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import svgfig as F

spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

WHAT = {"edge": "ops joined by an edge", "comparable": "ops ordered by the graph", "S": "graph distance (round 1)",
        "L": "learned from good orders (round 1)", "O": "static lifetime overlap, unordered pairs", "Op": "live together at the peak, random orders",
        "Opu": "the same, unordered pairs only", "Od": "live together at the peak, good orders, unordered", "Od_all": "the same, all pairs",
        "Su": "graph distance, unordered pairs only", "Un": "1 for every unordered pair"}
PAIRS = [("Su", "RSu"), ("Un", "RUn"), ("O", "RO"), ("Opu", "ROpu"), ("Op", "ROp"), ("Od", "ROd"), ("S", "RS"), ("L", "R")]


def write(name, svg):
    open(os.path.join(HERE, "fig", name), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote", os.path.join("fig", name))


def mechanism():
    rows = list(csv.DictReader(open(os.path.join(HERE, "res", "mech.csv"), newline="")))
    srcs = list(dict.fromkeys(r["source"] for r in rows))
    m = {(s, c): mean(float(r[c]) for r in rows if r["source"] == s) for s in srcs for c in ("spearman_all_pairs", "spearman_unordered_pairs")}
    srcs.sort(key=lambda s: -m[(s, "spearman_all_pairs")])
    n = len({r["instance_id"] for r in rows})
    panels = [(title, [m[(s, c)] for s in srcs], [s == "Su" for s in srcs])
              for c, title in (("spearman_all_pairs", "all op pairs"), ("spearman_unordered_pairs", "unordered pairs only"))]
    return F.bars("Measured linkage sits on unordered op pairs; overlap adds little beyond that",
                  [f"Spearman correlation of each similarity source with measured (direction-flip) linkage; mean over {n} small graphs, 6 families.",
                   "Ordered pairs carry almost no linkage, so 'unordered' alone scores 0.46. Blue: Su, the best source."],
                  srcs, panels, subs=[WHAT.get(s, s) for s in srcs], left=270, rh=30)


def controls(D, b):
    variants = [v for v in ("f32", "f256", "ims", "ims.ctx", "f256.ctx") if f"gomU.{v}" in D.H or f"gomL.{v}" in D.H]
    rows = []
    for a, r in PAIRS:
        rows.append(f"{a} − {r}: {WHAT.get(a, a)} − same groups, labels permuted")
        for v in variants:
            x, y = f"gom{a}.{v}", f"gom{r}.{v}"
            if x in D.H and y in D.H:
                rows.append(F.crow(D.contrast(x, y), v, f"{D.stat(x, 'generations'):.0f} generations"))
    return F.forest(f"Does any linkage source beat its size-matched random control? ({b} evals/op)",
                    ["GOMEA on 6 graphs × 3 seeds. Variants: population 32 or 256, IMS, and with window + seed (ctx).",
                     "Random control: the same tree with op labels permuted, so only the content of the groups differs."], rows)


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    write("mechanism.svg", mechanism())
    for b in (1000, 10000):
        p = os.path.join(HERE, "res", f"ol_{b}.csv")
        if os.path.exists(p):
            write(f"controls_{b}.svg", controls(cmp.Data(p), b))
