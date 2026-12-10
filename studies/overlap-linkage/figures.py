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
PAIRS = [("Su", "RSu"), ("Un", "RUn"), ("O", "RO"), ("Op", "ROp"), ("Opu", "ROpu"), ("Od", "ROd"), ("S", "RS"), ("L", "R")]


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


VARIANTS = [("f32", "pop 32"), ("f256", "pop 256"), ("ims", "IMS"), ("t8.ims", "IMS, groups ≤ 8"), ("ims.ctx", "IMS + ctx"), ("f256.ctx", "256 + ctx")]


def grid(D, pairs, cols):
    return [[(lambda x, y: D.contrast(x, y)[:3] if x in D.H and y in D.H else None)(a.format(v), b.format(v)) for v, _ in cols] for a, b in pairs]


def controls(D, b):
    cells = grid(D, [(f"gom{a}.{{}}", f"gom{r}.{{}}") for a, r in PAIRS], VARIANTS)
    return F.forest_grid(f"No linkage source reliably beats the same groups with labels permuted ({b} evals/op)",
                         ["GOMEA, 6 graphs × 3 seeds. Each cell: source − its size-matched random control (same tree, op labels permuted).",
                          "Columns: population 32 or 256, IMS, IMS with groups of at most 8 ops, and with window + seed (ctx)."],
                         [f"{a} − {r}" for a, r in PAIRS], [n for _, n in VARIANTS], cells, subs=[WHAT[a] for a, _ in PAIRS], left=290)


STRUCT = {1000: ("Multi-op groups beat single-op groups only in a large population",
                 "R* rows are random controls: their gain shows the benefit comes from group structure, not group content."),
          10000: ("With 10× the evaluations, single-op groups match or beat every tree",
                  "The population-256 gain at 1000/op was an early-search effect: given more generations, U catches up and passes.")}


def structure(D, b):
    srcs = ["L", "R", "S", "RS", "O", "RO", "Opu", "ROpu", "Od", "ROd", "Su", "RSu", "Un", "RUn"]
    cols = [v for v in VARIANTS if v[0] != "t8.ims"]
    cells = grid(D, [(f"gom{k}.{{}}", "gomU.{}") for k in srcs], cols)
    title, note = STRUCT[b]
    return F.forest_grid(f"{title} ({b} evals/op)",
                         ["GOMEA, 6 graphs × 3 seeds. Each cell: tree from that source − single-op groups (U), same population scheme.", note],
                         [f"{k} − U" for k in srcs], [n for _, n in cols], cells)


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    write("mechanism.svg", mechanism())
    for b in (1000, 10000):
        p = os.path.join(HERE, "res", f"ol_{b}.csv")
        if os.path.exists(p):
            D = cmp.Data(p)
            write(f"controls_{b}.svg", controls(D, b))
            write(f"structure_{b}.svg", structure(D, b))
