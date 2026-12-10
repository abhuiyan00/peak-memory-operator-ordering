"""Root README overview: the headline contrast of every study on this branch, one forest plot. Standard library only.
usage: python studies/overview.py  -> docs/media/overview.svg   (each number is the one its study's README reports)
"""
import importlib.util
import os
import sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import svgfig as F


def mod(name, path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, path))
    m = importlib.util.module_from_spec(spec)
    sys.path.insert(0, os.path.dirname(os.path.join(HERE, path)))
    spec.loader.exec_module(m)
    sys.path.pop(0)
    return m


cmp = mod("cmp", "permutations/compare.py")
CW = mod("cw_analyse", "confirm-winner/analyse.py")
CI = mod("ci_analyse", "confirm-ims-overlap/analyse.py")
CIF = mod("ci_figures", "confirm-ims-overlap/figures.py")


def data(path):
    return cmp.Data(os.path.join(HERE, path))


def lrow(c, label, sub, bold=False):  # from a leximax-confirm contrast dict
    return dict(label=label, sub=sub, d=mean(c["d"]), lo=c["lo"], hi=c["hi"], wtl="/".join(map(str, c["wtl"])), bold=bold)


def rows():
    gb, gpb = data("gomea-budget/res/gb_10000.csv"), data("gp-beam/res/gpb_1000.csv")
    i1, i10, ol = data("ims/res/ims_1000.csv"), data("ims/res/ims_10000.csv"), data("overlap-linkage/res/ol_10000.csv")
    prim = CW.rows("primary_1000.csv")
    out = ["Round 1",
           lrow(CW.lc.contrast(CW.lc.by_graph(prim, CW.A), CW.lc.by_graph(prim, CW.B), "", []), "Screen winner − E8 winner",
                "confirm-winner · pre-registered, fresh graphs, 1000/op · drop", True),
           F.crow(gb.contrast("gomL.sum.w0.s0", "gomR.sum.w0.s0"), "GOMEA: learned linkage − permuted", "gomea-budget · population 32, 10000/op"),
           F.crow(gb.contrast("gomL.sum.wr.s6", "gakeys.sum.wr.s6"), "GOMEA − GA, both with window + seed", "gomea-budget · population 32, 10000/op"),
           F.crow(gpb.contrast("beam.ub>ga", "gakeys.sum.wr.s6"), "Beam search → GA − GA winner", "gp-beam · 200-op graphs, 1000/op"),
           "Round 2, exploratory",
           F.crow(i10.contrast("gomL.ims", "gomL.f32"), "GOMEA: IMS − fixed population 32", "ims · learned tree, 10000/op"),
           F.crow(i1.contrast("gaW.rs32", "gaW.f32"), "GA winner: restart on stall − fixed 32", "ims · 1000/op"),
           F.crow(i10.contrast("gomLc.ims", "gaW.rs32"), "Best sized GOMEA − GA with restarts", "ims · 10000/op"),
           F.crow(ol.contrast("gomO.ims", "gomRO.ims"), "GOMEA: lifetime-overlap tree − permuted", "overlap-linkage · IMS, 10000/op")]
    res = CI.primary(CI.load(), [])
    if res:
        out.append("Round 2, pre-registered (fresh graphs, Holm over four)")
        for hid, _, _, _, c, _, v in res:
            label, sub = CIF.LABELS[hid]
            out.append(lrow(c, label, f"confirm-ims-overlap {hid}" + (f" · {v.split(' (')[0]}" if v else "") + f" · {sub}", True))
    return out


TITLE = "What helped: restarts for the GA and population sizing for GOMEA; linkage content never did"
SUB = ["The headline contrast of every study on this branch. Bold: pre-registered on fresh graphs; the rest exploratory (6–8 graphs × 3 seeds).",
       "H = share of headroom closed between the best of five heuristics and the certified lower bound. Dashed: the 0.05 minimum effect."]

if __name__ == "__main__":
    svg = F.forest(TITLE, SUB, rows(), mei=0.05, left=370)
    out = os.path.join(HERE, "..", "docs", "media", "overview.svg")
    open(out, "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote docs/media/overview.svg")
