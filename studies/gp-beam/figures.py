"""README figure for GP rule + beam search: contrasts at both budgets. Standard library only.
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

W = "gakeys.sum.wr.s6"
ROWS = [("beam.gppops", "beam", "Beam: GP op order − plain"), ("beam.ub", "beam", "Beam: incumbent bound − plain"),
        ("beam.ub.gppops", "beam", "Beam: both − plain"),
        ("beam.ub>ga", W, "Beam → GA − GA winner"), ("beam.ub>lns", W, "Beam → exact windows − GA winner"),
        ("port3", W, "Three-way portfolio − GA winner"), ("beam", W, "Beam alone − GA winner")]

if __name__ == "__main__":
    rows = []
    for b in (1000, 100):
        D = cmp.Data(os.path.join(HERE, "res", f"gpb_{b}.csv"))
        rows.append(f"{b} evaluations per op")
        rows += [F.crow(D.contrast(x, y), label, f"{x} − {y}") for x, y, label in ROWS]
    svg = F.forest("No GP + beam combination beats the GA winner on 200-op graphs",
                   ["Beam search, its incumbent bound and the GP op order leave the beam unchanged; handing over to the GA only ties it.",
                    f"8 fresh graphs (n = 200) × 3 seeds; GA winner = {W}."], rows)
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    open(os.path.join(HERE, "fig", "contrasts.svg"), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote fig/contrasts.svg")
