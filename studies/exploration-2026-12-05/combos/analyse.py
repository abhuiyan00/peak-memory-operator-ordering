# Summarise res/<config>_<budget>.csv: medians per group, win/tie/loss vs the e8 winner, e8 reproducibility check.
# usage: python analyse.py [PROJECT_results_dir]
import csv, glob, os, statistics as st, sys
from math import comb

here = os.path.dirname(os.path.abspath(__file__))
rows = []
for f in glob.glob(os.path.join(here, "res", "*_*.csv")):
    if os.path.basename(f).startswith(("none", "win", "dp", "beam_mem")):
        continue
    rows += list(csv.DictReader(open(f)))
BASE = "ga_keys_p32_rndwin10"

def group(r):
    return "pumpkin" if r["family"] == "pumpkin" else "n" + r["n"]

def sign_p(w, l):  # two-sided sign test, ties dropped
    n = w + l
    if n == 0:
        return 1.0
    k = min(w, l)
    return min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2 ** n)

out = []
for budget in ("1000", "100"):
    cfgs = sorted({r["config"] for r in rows if r["evals_per_op"] == budget})
    by = {}
    for r in rows:
        if r["evals_per_op"] == budget:
            by.setdefault(r["config"], []).append(r)
    base_mean = {}
    for r in by.get(BASE, []):
        base_mean.setdefault(r["instance_id"], []).append(int(r["best_peak"]))
    print(f"\n=== budget {budget} evals/op ===")
    print(f"{'config':30s} {'gap n100':>8s} {'gap n200':>8s} {'gap pump':>8s} {'closed n100':>11s} {'closed n200':>11s} {'closed all':>10s} "
          f"{'t/run n100':>10s} {'t/run n200':>10s} {'peakWS MB':>9s} {'W/T/L vs base':>13s} {'p(sign)':>7s} {'certified':>9s}")
    for c in cfgs:
        rs = by[c]
        g = {}
        for r in rs:
            g.setdefault(group(r), []).append(r)
        med = lambda grp, k: st.median(float(r[k]) for r in g.get(grp, [])) if g.get(grp) else float("nan")
        closed_all = st.median(float(r["closed"]) for r in rs)
        ws = max(float(r["peak_ws_mb_so_far"]) for r in rs)
        mean = {}
        for r in rs:
            mean.setdefault(r["instance_id"], []).append(int(r["best_peak"]))
        w = t = l = 0
        for i, v in mean.items():
            a, b = st.mean(v), st.mean(base_mean[i])
            if a < b: w += 1
            elif a > b: l += 1
            else: t += 1
        cert = sum(1 for r in rs if r["best_peak"] == r["lb_trap"])
        print(f"{c:30s} {med('n100','gap_pct'):8.1f} {med('n200','gap_pct'):8.1f} {med('pumpkin','gap_pct'):8.1f} {med('n100','closed'):11.3f} "
              f"{med('n200','closed'):11.3f} {closed_all:10.3f} {med('n100','time_s'):10.2f} {med('n200','time_s'):10.2f} {ws:9.1f} "
              f"{f'{w}/{t}/{l}':>13s} {sign_p(w, l):7.2f} {cert:4d}/{len(rs)}")
        out.append(dict(config=c, budget=budget, gap_n100=med('n100','gap_pct'), gap_n200=med('n200','gap_pct'), gap_pumpkin=med('pumpkin','gap_pct'),
                        closed_n100=med('n100','closed'), closed_n200=med('n200','closed'), closed_all=closed_all,
                        time_n100=med('n100','time_s'), time_n200=med('n200','time_s'), peak_ws_mb=ws, wtl=f"{w}/{t}/{l}", sign_p=sign_p(w, l),
                        certified=f"{cert}/{len(rs)}"))
    # seed noise of the baseline: per graph, spread of the 3 seeds as % of the bound
    sp = [100 * (max(v) - min(v)) / int(next(r["lb_trap"] for r in by[BASE] if r["instance_id"] == i)) for i, v in base_mean.items()]
    print(f"baseline seed spread (max-min peak, % of bound), median over graphs: {st.median(sp):.1f}")
    # window cost per call in the GA width sweep
    for c in cfgs:
        if c.startswith("ga_keys_rndwin") or c == BASE:
            rs = [r for r in by[c] if float(r["lns_calls"]) > 0 and r["family"] == "randwire"]
            if rs:
                per = st.median(float(r["lns_dp_steps"]) / float(r["lns_calls"]) for r in rs)
                share = st.median(float(r["lns_dp_steps"]) / float(r["steps_used"]) for r in rs)
                gains = st.median(float(r["lns_gains"]) / float(r["lns_calls"]) for r in rs)
                print(f"  {c:28s} DP steps/window {per:9.0f}  window share of budget {share:.2f}  gain rate/window {gains:.3f}")

with open(os.path.join(here, "res", "summary.csv"), "w", newline="") as f:
    wr = csv.DictWriter(f, fieldnames=list(out[0]))
    wr.writeheader()
    wr.writerows(out)

# Reproducibility: the four e8 references with the same names, seeds 0..2, budget 1000 must equal e8_runs.csv.
if len(sys.argv) > 1:
    e8 = {(r["instance_id"], r["method"], r["run"]): r["best_peak"] for r in csv.DictReader(open(os.path.join(sys.argv[1], "e8_runs.csv")))}
    same = diff = 0
    for r in rows:
        k = (r["instance_id"], r["config"], r["seed"])
        if r["evals_per_op"] == "1000" and k in e8:
            if e8[k] == r["best_peak"]: same += 1
            else: diff += 1
    print(f"\ne8 reproducibility: {same} identical, {diff} different")

# Seeds 3..7 (res/s38) for the closest contenders: 8 seeds per graph, W/T/L on the per-graph mean peak.
s38 = glob.glob(os.path.join(here, "res", "s38", "*.csv"))
if s38:
    extra = rows + [r for f in s38 for r in csv.DictReader(open(f))]
    names = {r["config"] for f in s38 for r in csv.DictReader(open(f))}
    for budget in ("1000", "100"):
        print(f"\n=== 8 seeds (0..7), budget {budget} ===")
        m = {}
        for r in extra:
            if r["evals_per_op"] == budget and r["config"] in names:
                m.setdefault(r["config"], {}).setdefault(r["instance_id"], []).append(r)
        base = m[BASE]
        for c in sorted(m):
            rs = [r for v in m[c].values() for r in v]
            med = lambda grp, k: st.median(float(r[k]) for r in rs if group(r) == grp)
            w = t = l = 0
            deltas = []
            for i, v in m[c].items():
                lb = int(v[0]["lb_trap"])
                a = st.mean(int(r["best_peak"]) for r in v); b = st.mean(int(r["best_peak"]) for r in base[i])
                deltas.append(100 * (a - b) / lb)
                if a < b: w += 1
                elif a > b: l += 1
                else: t += 1
            print(f"{c:28s} seeds/graph {len(next(iter(m[c].values())))}  gap n100 {med('n100','gap_pct'):5.1f}  gap n200 {med('n200','gap_pct'):5.1f}  "
                  f"closed n100 {med('n100','closed'):.3f}  closed n200 {med('n200','closed'):.3f}  W/T/L {w}/{t}/{l}  p {sign_p(w, l):.2f}  "
                  f"mean peak diff vs base (% of bound) per graph: {' '.join(f'{d:+.1f}' for d in deltas)}")
