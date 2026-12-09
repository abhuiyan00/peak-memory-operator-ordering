"""README figure for GOMEA at larger budgets: each question as a group, one row per budget. Standard library only.
usage: python figures.py  -> fig/contrasts.svg   (same contrasts and intervals as res/summary.txt)
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import svgfig as F

spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

QUESTIONS = [("Graph-distance groups − same groups, labels permuted", "gomS.sum.w0.s0", "gomRS.sum.w0.s0"),
             ("Learned groups − same groups, labels permuted", "gomL.sum.w0.s0", "gomR.sum.w0.s0"),
             ("Learned − random, with window and seed", "gomL.sum.wr.s6", "gomR.sum.wr.s6"),
             ("Learned linkage tree − single-op groups", "gomL.sum.w0.s0", "gomU.sum.w0.s0"),
             ("GOMEA − GA, both bare", "gomL.sum.w0.s0", "gakeys.sum.w0.s0"),
             ("GOMEA − GA, both with window and seed", "gomL.sum.wr.s6", "gakeys.sum.wr.s6")]

if __name__ == "__main__":
    D = {b: cmp.Data(os.path.join(HERE, "res", f"gb_{b}.csv")) for b in (1000, 3000, 10000)}
    rows = []
    for q, a, b in QUESTIONS:
        rows.append(q)
        for bud, d in D.items():
            rows.append(F.crow(d.contrast(a, b), f"{bud} evals/op", f"{d.stat(a, 'generations'):.0f} generations"))
    svg = F.forest("More budget does not make GOMEA's linkage useful, and the GA still wins",
                   ["Linkage groups do not beat size-matched random groups at any budget; GOMEA trails the GA at every budget.",
                    "6 graphs (n = 100 and 200) × 3 seeds; generations = mean for the first config of each pair."], rows)
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    open(os.path.join(HERE, "fig", "contrasts.svg"), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote fig/contrasts.svg")
