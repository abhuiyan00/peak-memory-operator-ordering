"""README figures for population sizing. Standard library only.
usage: python figures.py  -> fig/sizes.svg (mean H by scheme, one panel per engine, one line per budget),
                             fig/sweep.svg (IMS parameter sweep), fig/contrasts_<budget>.svg (paired contrasts)
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import svgfig as F

spec = importlib.util.spec_from_file_location("ia", os.path.join(HERE, "analyse.py"))  # ENGINES, FIXED, cmp; prints its summary
ia = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ia)

NAMES = {"gomU": "GOMEA, single-op groups", "gomL": "GOMEA, learned linkage tree", "gomLc": "GOMEA learned + window + seed",
         "ga": "GA (random keys)", "gaW": "GA + window + seed (winner)"}
SWEEP = [("ims", "default: start 8, c = 4, stall 10"), ("ims.c2", "c = 2: next population runs every 2nd generation"),
         ("ims.c8", "c = 8"), ("ims.p4", "first population 4"), ("ims.p32", "first population 32"),
         ("ims.s5", "stall limit 5 generations"), ("ims.s30", "stall limit 30"), ("ims.s0", "no stall limit")]


def write(name, svg):
    open(os.path.join(HERE, "fig", name), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote", os.path.join("fig", name))


def sizes(D):
    schemes = ia.FIXED + ["rs32", "ims"]
    panels = [(f"{NAMES[e]} ({e})", [[d.mean_h(f"{e}.{s}") for s in schemes] for d in D.values()]) for e in ia.ENGINES]
    return F.lines("GOMEA needs populations of 128–512 (IMS finds them at 10000/op); the GA wants restarts",
                   ["Mean H over 6 graphs × 3 seeds. Left of the dotted line: one fixed population; right: restart on stall (32) and IMS.",
                    "The best point of each line is labelled. The round-1 studies all ran GOMEA at 32."],
                   [s[1:] for s in ia.FIXED] + ["restart", "IMS"], panels, [f"{b} evals/op" for b in D], split=len(ia.FIXED))


def sweep(D):
    b, d = list(D.items())[-1]
    es = ["gomL", "ga", "gaW"]
    panels = [(f"{e}, {b}/op", [d.mean_h(f"{e}.{s}") for s, _ in SWEEP],
               [d.mean_h(f"{e}.{s}") == max(d.mean_h(f"{e}.{x}") for x, _ in SWEEP) for s, _ in SWEEP]) for e in es]
    return F.bars(f"IMS settings change little once the budget is large ({b} evals/op)",
                  ["Mean H over 6 graphs × 3 seeds for each IMS variant; blue: best variant per engine (chosen after the fact).",
                   "c = generations of a population per generation of the next larger one; stall = generations without a better best."],
                  [s for s, _ in SWEEP], panels, subs=[w for _, w in SWEEP], left=290, rh=30)


TITLES = {1000: "At 1000 evals/op IMS grows GOMEA too slowly; a fixed 128–256 is better. The GA gains from IMS",
          10000: "At 10000 evals/op IMS matches GOMEA's best fixed size; for the GA, restarts beat IMS"}


def contrasts(d, b):
    rows = []
    for e in ia.ENGINES:
        best_fixed = max((f"{e}.{f}" for f in ia.FIXED), key=d.mean_h)
        rows.append(f"{NAMES[e]} ({e})")
        rows.append(F.crow(d.contrast(f"{e}.ims", f"{e}.f32"), "IMS − fixed 32"))
        rows.append(F.crow(d.contrast(f"{e}.rs32", f"{e}.f32"), "restart − fixed 32"))
        rows.append(F.crow(d.contrast(f"{e}.ims", best_fixed), f"IMS − best fixed ({best_fixed.split('.')[1]})", "best size chosen after the fact"))
    rows.append("Across engines")
    rows.append(F.crow(d.contrast("gomL.ims", "gomU.ims"), "GOMEA: learned tree − single-op groups", "both IMS"))
    rows.append(F.crow(d.contrast("gomLc.ims", "gaW.ims"), "best GOMEA − GA winner", "gomLc.ims − gaW.ims"))
    rows.append(F.crow(d.contrast("gomLc.ims", "gaW.rs32"), "best GOMEA − GA winner with restarts", "gomLc.ims − gaW.rs32"))
    return F.forest(TITLES[b], ["Paired differences in mean H over 6 graphs (3 seeds each). IMS: start 8, c = 4, stall 10; restart: population 32, stall 10."], rows)


if __name__ == "__main__":
    D = {b: ia.cmp.Data(os.path.join(HERE, "res", f"ims_{b}.csv")) for b in (1000, 10000) if os.path.exists(os.path.join(HERE, "res", f"ims_{b}.csv"))}
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    write("sizes.svg", sizes(D))
    write("sweep.svg", sweep(D))
    for b, d in D.items():
        write(f"contrasts_{b}.svg", contrasts(d, b))
