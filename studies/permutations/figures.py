"""README figures for the permutation screen. Standard library only.
usage: python figures.py  -> fig/ranking.svg (stage 2), fig/main_effects.svg (stage 1); numbers from res/*_ranking.csv
"""
import csv
import os
import sys
from statistics import mean

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import svgfig as F


def ranking(name):
    return list(csv.DictReader(open(os.path.join(HERE, "res", name), newline="")))


def stage2():
    R = ranking("confirm_1000_ranking.csv")
    note = {"gakeys.peak.wr.s0": "  (E8 winner, base)", "brkga.peak.w0.s0": "  (prior art, REGAL-style)"}
    labels = [r["config"] + note.get(r["config"], "") for r in R]
    vals = [float(r["mean_H"]) for r in R]
    return F.bars("Stage 2: the GA with sum tie-break, random window and GP seed ranks first",
                  [f"Mean H over 8 graphs × 3 seeds at 1000 evaluations per op; {len(R)} configs picked from stage 1 on the same graphs.",
                   "Exploratory: the top is biased upward (picked and scored on the same graphs). Fresh-graph test: studies/confirm-winner."],
                  labels, [("mean H (headroom closed)", vals, [i == 0 for i in range(len(R))])], left=300, rh=22)


def stage1():
    R = [r for r in ranking("screen_100_ranking.csv") if not r["config"].startswith("ref.")]
    labels, vals, emph = [], [], []
    for key, title in (("engine", "engine"), ("fit", "fitness"), ("win", "window"), ("seed", "seed")):
        lv = {}
        for r in R:
            lv.setdefault(r[key], []).append(float(r["mean_H"]))
        order = sorted(lv, key=lambda k: -mean(lv[k]))
        for i, k in enumerate(order):
            labels.append(f"{title}: {k}  ({len(lv[k])} configs)")
            vals.append(mean(lv[k]))
            emph.append(i == 0)
    return F.bars("Stage 1: what each ingredient is worth on average",
                  [f"Mean H over every config with that level ({len(R)} search configs, 8 graphs × 3 seeds, 100 evaluations per op).",
                   "Blue: best level of each factor. Engines: gakeys/brkga = GA with random keys, gom* = GOMEA, ls/lns = local search."],
                  labels, [("mean H (headroom closed)", vals, emph)], left=300, rh=22)


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "fig"), exist_ok=True)
    for name, f in (("ranking.svg", stage2), ("main_effects.svg", stage1)):
        open(os.path.join(HERE, "fig", name), "w", encoding="utf-8", newline="\n").write(f() + "\n")
        print("wrote", os.path.join("fig", name))
