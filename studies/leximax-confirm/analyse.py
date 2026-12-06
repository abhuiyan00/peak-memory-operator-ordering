# Leximax confirmation: primary contrast and verdict, secondaries S1 (1000/op) and S2 (wall-clock matched). Stdlib only.
# usage (from anywhere): python analyse.py              -> prints the analysis and writes res/summary.txt
#                        python analyse.py wc-budgets   -> "<instance_id> <evals_per_op>" per graph, for run.sh wc
#                        python analyse.py selftest     -> checks the statistics helpers
# Statistics follow PREREGISTRATION.md (and guide/lib.js for the bootstrap, A12, Hodges-Lehmann).
import csv, glob, itertools, math, os, random, statistics as st, sys

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, "res")
PROJECT = os.path.normpath(os.path.join(HERE, "..", ".."))
A, B = "ga_keys_rndwin10_lexi", "ga_keys_p32_rndwin10"
SEEDS = list(range(10))


def load(pattern):
    return [r for f in sorted(glob.glob(os.path.join(RES, pattern))) for r in csv.DictReader(open(f, newline=""))]


def h_lb(r):  # headroom closed against the certified bound, from the integer columns
    ref, lb, pk = int(r["ref"]), int(r["lb_trap"]), int(r["best_peak"])
    assert ref > lb, r["instance_id"]
    return (ref - pk) / (ref - lb)


def by_graph(rows, config):
    out = {}
    for r in rows:
        if r["config"] == config:
            out.setdefault(r["instance_id"], []).append(r)
    for i, v in out.items():
        assert sorted(int(r["seed"]) for r in v) == SEEDS, (config, i, "seeds")
    return out


# ---------------------------------------------------------------- statistics
def ranks_abs(d):  # midranks of |d| over all values, zeros included (Pratt)
    idx = sorted(range(len(d)), key=lambda i: abs(d[i]))
    rk, i = [0.0] * len(d), 0
    while i < len(d):
        j = i
        while j < len(d) and abs(d[idx[j]]) == abs(d[idx[i]]):
            j += 1
        for k in range(i, j):
            rk[idx[k]] = (i + j + 1) / 2
        i = j
    return rk


def wilcoxon_greater(d):
    """One-sided Wilcoxon signed-rank (H1: shift > 0), Pratt zeros. Returns (W+, exact p, normal-approx p)."""
    n, rk = len(d), ranks_abs(d)
    nz = [(rk[i], d[i]) for i in range(n) if d[i] != 0]
    w = sum(r for r, x in nz if x > 0)
    # exact: every sign assignment over the non-zero ranks; doubled midranks are integers
    counts = {0: 1}
    for r, _ in nz:
        r2 = int(round(2 * r))
        nxt = dict(counts)
        for s, c in counts.items():
            nxt[s + r2] = nxt.get(s + r2, 0) + c
        counts = nxt
    w2 = int(round(2 * w))
    p_exact = sum(c for s, c in counts.items() if s >= w2) / 2 ** len(nz) if nz else 1.0
    # normal approximation with tie correction, as guide/lib.js (one-sided here)
    n0 = n - len(nz)
    groups = {}
    for r, _ in nz:
        groups[r] = groups.get(r, 0) + 1
    tie = sum(t ** 3 - t for t in groups.values())
    mean = (n * (n + 1) - n0 * (n0 + 1)) / 4
    var = (n * (n + 1) * (2 * n + 1) - n0 * (n0 + 1) * (2 * n0 + 1)) / 24 - tie / 48
    p_norm = 0.5 * math.erfc((w - mean) / math.sqrt(var) / math.sqrt(2)) if var > 0 else 1.0
    return w, p_exact, p_norm


def hodges_lehmann(d):
    return st.median((d[i] + d[j]) / 2 for i in range(len(d)) for j in range(i, len(d)))


def a12(x, y):
    return sum(1.0 if a > b else 0.5 if a == b else 0.0 for a in x for b in y) / (len(x) * len(y))


def quantile(v, p):  # linear interpolation, as guide/lib.js
    s = sorted(v)
    i = (len(s) - 1) * p
    lo, hi = math.floor(i), math.ceil(i)
    return s[lo] + (s[hi] - s[lo]) * (i - lo)


def bootstrap(pairs, reps=10000, seed=20261206):
    """Two-level percentile bootstrap of the mean paired difference: graphs, then seeds per method independently."""
    rng, G, out = random.Random(seed), len(pairs), []
    for _ in range(reps):
        s = 0.0
        for _ in range(G):
            a, b = pairs[rng.randrange(G)]
            s += sum(a[rng.randrange(len(a))] for _ in a) / len(a) - sum(b[rng.randrange(len(b))] for _ in b) / len(b)
        out.append(s / G)
    return quantile(out, 0.025), quantile(out, 0.975)


def contrast(ra, rb, label, lines, test=False):
    """ra, rb: {instance_id: [rows]}; candidate a, control b. Appends report lines, returns the numbers."""
    assert sorted(ra) == sorted(rb), "graph sets differ"
    ids = sorted(ra)
    pairs = [([h_lb(r) for r in ra[i]], [h_lb(r) for r in rb[i]]) for i in ids]
    d = [round(st.mean(a) - st.mean(b), 9) for a, b in pairs]
    lo, hi = bootstrap(pairs)
    w, p_exact, p_norm = wilcoxon_greater(d)
    win, tie, loss = sum(x > 0 for x in d), sum(x == 0 for x in d), sum(x < 0 for x in d)
    gens = min(min(float(r["generations"]) for r in v) for x in (ra, rb) for v in x.values())
    grp = lambda i: "n" + ra[i][0]["n"]
    lines.append(f"\n=== {label} ===")
    bud = lambda x: sorted({int(r["evals_per_op"]) for v in x.values() for r in v})
    ba, bb = bud(ra), bud(rb)
    lines.append(f"graphs {len(ids)}, runs/graph {len(ra[ids[0]])} vs {len(rb[ids[0]])}; evals/op cand {ba[0]}..{ba[-1]}, ctrl {bb[0]}..{bb[-1]}")
    lines.append(f"mean H: candidate {st.mean(st.mean(a) for a, _ in pairs):.4f}, control {st.mean(st.mean(b) for _, b in pairs):.4f}")
    lines.append(f"paired d = H(cand) - H(ctrl): mean {st.mean(d):+.4f}, Hodges-Lehmann {hodges_lehmann(d):+.4f}, "
                 f"95% two-level bootstrap [{lo:+.4f}, {hi:+.4f}]")
    lines.append(f"win/tie/loss {win}/{tie}/{loss}; median A12 {st.median(a12(a, b) for a, b in pairs):.3f}; min generations {gens:.0f}")
    if test:
        lines.append(f"Wilcoxon signed-rank (Pratt, one-sided greater): W+ = {w:g}, exact p = {p_exact:.4f} (normal approx p = {p_norm:.4f})")
    for g in ("n100", "n200"):
        sub = [k for k, i in enumerate(ids) if grp(i) == g]
        gap = lambda rows: st.mean(100 * (int(r["best_peak"]) - int(r["lb_trap"])) / int(r["lb_trap"]) for r in rows)
        ta = st.mean(float(r["time_s"]) for k in sub for r in ra[ids[k]])
        tb = st.mean(float(r["time_s"]) for k in sub for r in rb[ids[k]])
        lines.append(f"  {g}: median H cand {st.median(st.mean(pairs[k][0]) for k in sub):.3f} ctrl {st.median(st.mean(pairs[k][1]) for k in sub):.3f}; "
                     f"median gap to bound cand {st.median(gap(ra[ids[k]]) for k in sub):.1f}% ctrl {st.median(gap(rb[ids[k]]) for k in sub):.1f}%; "
                     f"W/T/L {sum(d[k] > 0 for k in sub)}/{sum(d[k] == 0 for k in sub)}/{sum(d[k] < 0 for k in sub)}; "
                     f"s/run cand {ta:.2f} ctrl {tb:.2f} (ratio {ta / tb:.2f}); "
                     f"gens/run cand {st.mean(float(r['generations']) for k in sub for r in ra[ids[k]]):.0f} "
                     f"ctrl {st.mean(float(r['generations']) for k in sub for r in rb[ids[k]]):.0f}")
    lines.append("  per graph d: " + " ".join(f"{x:+.3f}" for x in d))
    return dict(d=d, lo=lo, hi=hi, p=p_exact, p_norm=p_norm, w=w, wtl=(win, tie, loss), gens=gens)


def verdict(c):
    if c["gens"] < 10:
        return "not scored (a method completed fewer than 10 generations)"
    if c["lo"] > 0 and c["p"] < 0.05:
        return "keep" + (" (whole interval inside (0, 0.05): effect below the minimum effect of interest)" if c["hi"] < 0.05 else "")
    if c["lo"] > 0:
        return "inconclusive (interval above 0 but Wilcoxon p >= 0.05)"
    if c["hi"] < 0.05:
        return "drop"
    return "inconclusive"


# ---------------------------------------------------------------- checks
def freshness(lines):
    man = list(csv.DictReader(open(os.path.join(RES, "fresh_graphs.csv"), newline="")))
    sel = [r for r in man if r["selected"] == "1"]
    old = {r["graph_hash"] for r in csv.DictReader(open(os.path.join(PROJECT, "results", "instances.csv"), newline=""))}
    clash = [r["instance_id"] for r in man if r["graph_hash"] in old]
    texts = [open(f, encoding="utf-8", errors="replace").read()
             for d in (os.path.join(PROJECT, "results"), os.path.join(PROJECT, "studies", "exploration-2026-12-05"))
             for f in glob.glob(os.path.join(d, "**", "*.csv"), recursive=True)]
    seen = [r["instance_id"] for r in man if any(r["instance_id"] in t for t in texts)]
    lines.append(f"fresh graphs: {len(man)} candidates generated, {len(sel)} selected, {len(man) - len(sel)} rejected (no headroom); "
                 f"hash clashes with results/instances.csv: {len(clash)}; ids found in old CSVs: {len(seen)}")
    assert len(sel) == 20 and not clash and not seen
    return {r["instance_id"]: r for r in sel}


def check_rows(rows, sel):
    for r in rows:
        m = sel[r["instance_id"]]
        assert (r["ref"], r["lb_trap"]) == (m["ref"], m["lb_trap"]), r["instance_id"]
        assert int(r["lb_trap"]) <= int(r["best_peak"]) <= int(r["ref"]) and int(r["steps_used"]) <= int(r["budget_steps"])


def wc_budgets():
    prim = load(os.path.join("primary", "*_100.csv"))
    ta, tb = by_graph(prim, A), by_graph(prim, B)
    for i in sorted(ta):
        r = sum(float(x["time_s"]) for x in ta[i]) / sum(float(x["time_s"]) for x in tb[i])
        print(i, round(100 * r))


def selftest():
    rng = random.Random(1)
    for _ in range(200):  # exact p against brute-force sign enumeration, with ties and zeros
        d = [rng.choice([-2, -1, 0, 0, 1, 1, 2, 3]) * 0.1 for _ in range(rng.randint(1, 9))]
        rk, w, p, _ = ranks_abs(d), *wilcoxon_greater(d)
        nz = [rk[i] for i in range(len(d)) if d[i] != 0]
        bf = sum(sum(r for r, s in zip(nz, signs) if s) >= w - 1e-9 for signs in itertools.product([0, 1], repeat=len(nz)))
        assert abs(p - (bf / 2 ** len(nz) if nz else 1.0)) < 1e-12, (d, p)
    assert wilcoxon_greater([1, 2, 3, 4, 5])[1] == 1 / 32
    assert hodges_lehmann([1, 2, 3]) == 2 and a12([2], [1]) == 1 and a12([1], [1]) == 0.5
    lo, hi = bootstrap([([1.0] * 10, [0.0] * 10)] * 5, reps=200)
    assert lo == hi == 1.0
    print("selftest ok")


def main():
    lines = []
    sel = freshness(lines)
    prim = load(os.path.join("primary", "*_100.csv"))
    check_rows(prim, sel)
    assert len(prim) == 400, len(prim)
    c = contrast(by_graph(prim, A), by_graph(prim, B), "PRIMARY (confirmatory): lexi vs peak-only at 100 evals/op", lines, test=True)
    lines.append(f"VERDICT: {verdict(c)}")
    s1 = load(os.path.join("s1000", "*.csv"))
    if s1:
        check_rows(s1, sel)
        contrast(by_graph(s1, A), by_graph(s1, B), "S1 (exploratory): lexi vs peak-only at 1000 evals/op", lines)
    wc = load(os.path.join("wc", "*.csv"))
    if wc:
        check_rows(wc, sel)
        contrast(by_graph(prim, A), by_graph(wc, B), "S2 (exploratory): lexi at 100/op vs peak-only at lexi's wall time", lines)
    text = "\n".join(lines)
    print(text)
    open(os.path.join(RES, "summary.txt"), "w").write(text + "\n")


if __name__ == "__main__":
    {"wc-budgets": wc_budgets, "selftest": selftest}.get(sys.argv[1] if len(sys.argv) > 1 else "", main)()
