"""README figure for the pre-registered confirmation of round 2: every contrast as a forest plot. Standard library only.
usage: python figures.py  -> fig/contrasts.svg   (same numbers and verdicts as res/summary.txt: this study's analyse.py)
"""
import os
import sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import svgfig as F
import analyse as A

LABELS = {"H1": ("GA: restart on stall − fixed population 32", "1000 evals/op"),
          "H2": ("GOMEA: IMS − fixed population 32", "learned tree, 10000 evals/op"),
          "H3": ("GA with restarts − best sized GOMEA", "vs GOMEA with IMS, window + seed; 10000 evals/op"),
          "H4": ("GOMEA: learned tree − same tree, labels permuted", "IMS, window + seed, 10000 evals/op"),
          "S1": ("GA: restart − fixed 32, at 10000 evals/op", "H1 at a 10× budget"),
          "S2": ("GA: restart − fixed 32, at 100 evals/op", "H1 at a 10× tighter budget"),
          "S3": ("GA: IMS without stall limit − restart", "10000 evals/op"),
          "S4": ("GOMEA: learned tree − single-op groups", "IMS, window + seed, 10000 evals/op"),
          "S5": ("GOMEA: with − without window + seed", "learned tree, IMS, 10000 evals/op")}
TITLE = "Fresh graphs confirm three of four: restarts and IMS help, the GA still wins, linkage content does not"
SUB = ["20 fresh graphs (randomly wired, n = 100 and 200) × 10 seeds. Bold: pre-registered, Holm-adjusted over four.",
       "H = share of headroom closed between the best of five heuristics and the certified lower bound."]


def row(cid, c, verdict=None):
    label, sub = LABELS[cid]
    sub = f"{cid}" + (f" · {verdict.split(' (')[0]}" if verdict else "") + f" · {sub}"
    return dict(label=label, sub=sub, d=mean(c["d"]), lo=c["lo"], hi=c["hi"], wtl="/".join(map(str, c["wtl"])), bold=cid.startswith("H"))


def rows(data):
    out = ["Pre-registered (Holm over four)"] + [row(h, c, v) for h, _, _, _, c, _, v in A.primary(data, [])]
    sec = A.secondary(data, [])
    return out + (["Exploratory"] + [row(s, c) for s, _, _, _, c in sec] if sec else [])


def main():
    svg = F.forest(TITLE, SUB, rows(A.load()), mei=0.05, left=370)
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    open(os.path.join(HERE, "fig", "contrasts.svg"), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote fig/contrasts.svg")


if __name__ == "__main__":
    main()
