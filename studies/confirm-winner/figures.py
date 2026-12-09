"""README figure for the confirmation of the permutation-screen winner: every contrast as a forest plot. Standard library only.
usage: python figures.py  -> fig/contrasts.svg   (same numbers as res/summary.txt: helpers of studies/leximax-confirm/analyse.py)
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import svgfig as F
import analyse as A  # this study's analyse.py: rows(), lc (leximax-confirm helpers), A, B, ABLATIONS


def row(ra, rb, label, sub, bold=False):
    c = A.lc.contrast(ra, rb, label, [])
    return dict(label=label, sub=sub, d=sum(c["d"]) / len(c["d"]), lo=c["lo"], hi=c["hi"], wtl="/".join(map(str, c["wtl"])), bold=bold)


def main():
    by = A.lc.by_graph
    prim, s1, s2, s3 = (A.rows(f) for f in ("primary_1000.csv", "s1_100.csv", "s2_free_1000.csv", "s3_ablation_1000.csv"))
    rows = ["Pre-registered test (20 fresh graphs, 10 seeds each)",
            row(by(prim, A.A), by(prim, A.B), "Winner − E8 winner, 1000 evals/op", "duplicate children charged; verdict: drop", True),
            "Exploratory",
            row(by(s1, A.A), by(s1, A.B), "Winner − E8 winner, 100 evals/op", "smaller budget"),
            row(by(s2, A.A), by(s2, A.B), "Winner − E8 winner, duplicates free", "the screen's accounting"),
            row(by(s2, A.A), by(prim, A.A), "Winner: free − charged duplicates", "how much free duplicates helped"),
            "Ablation: winner − winner without one part (1000 evals/op)"]
    names = {"gakeys.sum.wr.s5": "GP rule in the seed", "gakeys.sum.wr.s0": "the whole seed", "gakeys.peak.wr.s6": "sum tie-break",
             "gakeys.sum.w0.s6": "exact window"}
    for cfg, _ in A.ABLATIONS:
        rows.append(row(by(prim, A.A), by(s3, cfg), f"without {names[cfg]}", cfg))
    svg = F.forest("The screen's winner does not hold up on fresh graphs",
                   ["gakeys.sum.wr.s6 against the E8 winner gakeys.peak.wr.s0: +0.021, interval below the pre-registered +0.05 minimum effect.",
                    "H = share of headroom closed between the best of five heuristics and the certified lower bound."], rows, mei=0.05)
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    open(os.path.join(HERE, "fig", "contrasts.svg"), "w", encoding="utf-8", newline="\n").write(svg + "\n")
    print("wrote fig/contrasts.svg")


if __name__ == "__main__":
    main()
