# GP rules study: rule selection, confirmatory contrasts P1 / P2 and the exploratory tables. Stdlib only.
# usage (from anywhere): python analyse.py select    -> res/rules.txt from the 30 + 30 run-bests (validation fitness)
#                        python analyse.py           -> prints the analysis and writes res/summary.txt
#                        python analyse.py selftest  -> checks the statistics helpers
# Statistics follow PREREGISTRATION.md; Wilcoxon / Hodges-Lehmann / quantile are copied from studies/leximax-confirm/analyse.py.
import collections, csv, glob, itertools, math, os, random, re, statistics as st, sys

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, "res")
PROJECT = os.path.normpath(os.path.join(HERE, "..", ".."))
HEUR = ["stock", "bfs", "dfs_rpo", "post_sinks", "greedy_delta", "greedy_small"]
TERMS = ["OUT", "FREE", "IN", "CREDIT", "NSUCC", "UNLOCK", "SUCCOUT", "BLEVEL", "TLEVEL", "CUR", "PEAK", "READY"]


def rows(path):
    return list(csv.DictReader(open(path, newline="")))


def runs(kind):
    out = [r for f in sorted(glob.glob(os.path.join(RES, "evolve", f"runs_{kind}_*.csv"))) for r in rows(f)]
    assert sorted(int(r["run"]) for r in out) == list(range(30)), (kind, "runs 0..29")
    return sorted(out, key=lambda r: int(r["run"]))


def pick(rs):  # smallest validation fitness; ties within 1e-12: smaller tree, then lower run
    best = None
    for r in rs:
        k = (float(r["val_fit"]), int(r["size"]), int(r["run"]))
        if best is None or k[0] < best[0][0] - 1e-12 or (abs(k[0] - best[0][0]) <= 1e-12 and k[1:] < best[0][1:]):
            best = (k, r)
    return best[1]


def select():
    gp, rs = runs("gp"), runs("rs")
    g, r = pick(gp), pick(rs)
    with open(os.path.join(RES, "rules.txt"), "w", newline="\n") as f:
        f.write("# label prefix-rule. GP / RS: chosen by validation fitness (PREREGISTRATION.md); gpNN / rsNN: every run-best;\n")
        f.write(f"# GP = gp{int(g['run']):02d} (val {g['val_fit']}), RS = rs{int(r['run']):02d} (val {r['val_fit']}); delta = greedy_delta (check)\n")
        f.write(f"GP {g['rule']}\nRS {r['rule']}\ndelta SUB OUT FREE\n")
        for x in gp:
            f.write(f"gp{int(x['run']):02d} {x['rule']}\n")
        for x in rs:
            f.write(f"rs{int(x['run']):02d} {x['rule']}\n")
    print(f"GP = gp{int(g['run']):02d} val {g['val_fit']} train {g['train_fit']} size {g['size']}: {g['infix']}")
    print(f"RS = rs{int(r['run']):02d} val {r['val_fit']} train {r['train_fit']} size {r['size']}: {r['infix']}")


# ---------------------------------------------------------------- statistics (copied from leximax-confirm)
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
    counts = {0: 1}
    for r, _ in nz:
        r2 = int(round(2 * r))
        nxt = dict(counts)
        for s, c in counts.items():
            nxt[s + r2] = nxt.get(s + r2, 0) + c
        counts = nxt
    w2 = int(round(2 * w))
    p_exact = sum(c for s, c in counts.items() if s >= w2) / 2 ** len(nz) if nz else 1.0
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


def quantile(v, p):  # linear interpolation, as guide/lib.js
    s = sorted(v)
    i = (len(s) - 1) * p
    lo, hi = math.floor(i), math.ceil(i)
    return s[lo] + (s[hi] - s[lo]) * (i - lo)


def bootstrap_mean(d, reps=10000, seed=20261209):
    """Percentile bootstrap of the mean over graphs (rules are deterministic: one value per graph)."""
    rng, n = random.Random(seed), len(d)
    out = [sum(d[rng.randrange(n)] for _ in range(n)) / n for _ in range(reps)]
    return quantile(out, 0.025), quantile(out, 0.975)


def holm(ps):
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, run = [0.0] * len(ps), 0.0
    for k, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - k) * ps[i]))
        adj[i] = run
    return adj


def verdict(lo, hi, p_holm):
    if lo > 0 and p_holm < 0.05:
        return "keep" + (" (whole interval inside (0, 0.05): effect below the minimum effect of interest)" if hi < 0.05 else "")
    if lo > 0:
        return "inconclusive (interval above 0 but Holm p >= 0.05)"
    if hi < 0.05:
        return "drop"
    return "inconclusive"


# ---------------------------------------------------------------- analysis
def h(peak, g):
    ref, low = int(g["ref"]), int(g["low"])
    return (ref - peak) / (ref - low)


def main():
    L = []
    T = os.path.join(RES, "test")
    graphs = {r["instance_id"]: r for r in rows(os.path.join(T, "test_graphs.csv"))}
    peaks = collections.defaultdict(dict)
    us = collections.defaultdict(dict)
    for r in rows(os.path.join(T, "test_peaks.csv")):
        peaks[r["instance_id"]][r["method"]] = int(r["peak"])
        us[r["instance_id"]][r["method"]] = float(r["us"])
    sel = sorted(i for i, g in graphs.items() if g["selected"] == "1")
    rej = sorted(i for i, g in graphs.items() if g["selected"] == "0" and g["family"] != "real")
    real = sorted(i for i, g in graphs.items() if g["family"] == "real")

    # integrity: delta rule == greedy_delta; ref = best of five; freshness
    for i, g in graphs.items():
        p = peaks[i]
        assert p["delta"] == p["greedy_delta"], i
        assert int(g["ref"]) == min(p[x] for x in HEUR[:5]), i
        assert int(g["low"]) <= min(p.values()), i
    old = {r["graph_hash"] for r in rows(os.path.join(PROJECT, "results", "instances.csv"))}
    lex = {r["graph_hash"] for r in rows(os.path.join(PROJECT, "studies", "leximax-confirm", "res", "fresh_graphs.csv"))}
    trv = {r["graph_hash"] for f in ("train_graphs.csv", "val_graphs.csv") for r in rows(os.path.join(RES, "evolve", f))}
    clash = [i for i, g in graphs.items() if g["family"] != "real" and g["graph_hash"] in (old | lex | trv)]
    cells = collections.Counter(graphs[i]["cell"] for i in sel)
    short = sorted(c for c in {g["cell"] for g in graphs.values() if g["family"] != "real"} if cells[c] < 4)
    L.append(f"test graphs: {len(sel) + len(rej)} candidates, {len(sel)} selected, {len(rej)} rejected (no headroom), {len(real)} real networks")
    L.append(f"freshness: hash clashes with results/instances.csv, leximax fresh graphs, training or validation: {len(clash)}")
    L.append(f"cells with fewer than 4 selected graphs (30 candidates tried): {', '.join(f'{c} ({cells[c]})' for c in short) or 'none'}")
    L.append(f"lower reference: exact optimum on {sum(graphs[i]['low_exact'] == '1' for i in sel)} of {len(sel)} selected graphs, lb_trap on the rest")
    assert not clash

    H = {m: [h(peaks[i][m], graphs[i]) for i in sel] for m in peaks[sel[0]]}
    rules = open(os.path.join(RES, "rules.txt")).read()
    L.append("\n" + "\n".join(x for x in rules.splitlines() if x.startswith("#")))

    # ---- confirmatory
    d1 = [round(x, 9) for x in H["GP"]]
    d2 = [round(a - b, 9) for a, b in zip(H["GP"], H["RS"])]
    res = []
    for label, d in (("P1: H(GP) > 0 (beats the best of five production heuristics)", d1), ("P2: H(GP) - H(RS) > 0 (evolution vs random search)", d2)):
        lo, hi = bootstrap_mean(d)
        w, p, pn = wilcoxon_greater(d)
        res.append(dict(label=label, d=d, lo=lo, hi=hi, w=w, p=p, pn=pn))
    for c, ph in zip(res, holm([c["p"] for c in res])):
        d = c["d"]
        L.append(f"\n=== {c['label']} ===")
        L.append(f"graphs {len(d)}; mean d {st.mean(d):+.4f}, median {st.median(d):+.4f}, Hodges-Lehmann {hodges_lehmann(d):+.4f}, "
                 f"95% bootstrap [{c['lo']:+.4f}, {c['hi']:+.4f}]")
        L.append(f"win/tie/loss {sum(x > 0 for x in d)}/{sum(x == 0 for x in d)}/{sum(x < 0 for x in d)}; "
                 f"Wilcoxon W+ = {c['w']:g}, exact p = {c['p']:.3g} (normal approx {c['pn']:.3g}), Holm p = {ph:.3g}")
        L.append(f"VERDICT: {verdict(c['lo'], c['hi'], ph)}")

    # ---- exploratory
    L.append("\n=== Exploratory ===")
    L.append("E1/E8. mean H by method (selected test graphs; H < 0 = worse than the best of five):")
    for m in ["GP", "RS", "greedy_delta", "stock", "bfs", "dfs_rpo", "post_sinks", "greedy_small"]:
        L.append(f"  {m:13s} mean {st.mean(H[m]):+.3f}  median {st.median(H[m]):+.3f}  share H>0 {sum(x > 0 for x in H[m]) / len(sel):.2f}")
    gd = [round(a - b, 9) for a, b in zip(H["GP"], H["greedy_delta"])]
    lo, hi = bootstrap_mean(gd)
    L.append(f"  GP - greedy_delta (one pass vs one pass): mean {st.mean(gd):+.3f} [{lo:+.3f}, {hi:+.3f}], W/T/L "
             f"{sum(x > 0 for x in gd)}/{sum(x == 0 for x in gd)}/{sum(x < 0 for x in gd)}")
    L.append("E1. by size and by family (mean H of GP | RS | share of graphs where GP < ref):")
    for key in ("n", "family"):
        for v in sorted({graphs[i][key] for i in sel}, key=lambda x: (len(x), x)):
            k = [j for j, i in enumerate(sel) if graphs[i][key] == v]
            hg = [H["GP"][j] for j in k]
            lo, hi = bootstrap_mean(hg)
            L.append(f"  {key}={v:9s} graphs {len(k):3d}  GP {st.mean(hg):+.3f} [{lo:+.3f}, {hi:+.3f}]  RS {st.mean(H['RS'][j] for j in k):+.3f}  "
                     f"GP<ref {sum(x > 0 for x in hg) / len(k):.2f}  GP>ref {sum(x < 0 for x in hg) / len(k):.2f}")
    gaps = [100 * (peaks[i]["GP"] - int(graphs[i]["low"])) / int(graphs[i]["low"]) for i in sel]
    gref = [100 * (int(graphs[i]["ref"]) - int(graphs[i]["low"])) / int(graphs[i]["low"]) for i in sel]
    L.append(f"  gap to the lower reference: best of five median {st.median(gref):.1f} % (mean {st.mean(gref):.1f}), GP median {st.median(gaps):.1f} % (mean {st.mean(gaps):.1f})")

    for kind in ("gp", "rs"):
        m = [st.mean(H[f"{kind}{r:02d}"]) for r in range(30)]
        L.append(f"E2. {kind.upper()} run-bests on test: mean H min {min(m):+.3f}, median {st.median(m):+.3f}, max {max(m):+.3f}; "
                 f"{sum(x > 0 for x in m)} of 30 with mean H > 0")
    mg = [st.mean(H[f"gp{r:02d}"]) for r in range(30)]
    ev = runs("gp")
    vf = [float(r["val_fit"]) for r in ev]
    rho = spearman(vf, [-x for x in mg])
    L.append(f"    Spearman(validation fitness, -test H) over the 30 GP run-bests: {rho:+.2f} (does validation pick well?)")
    L.append(f"    selected GP rank among the 30 on test: {1 + sorted(mg, reverse=True).index(st.mean(H['GP']))}")

    b6 = [max(0.0, x) for x in H["GP"]]
    L.append(f"E3. best of six (five + GP): mean H {st.mean(b6):.3f}; graphs improved {sum(x > 0 for x in b6)} of {len(sel)}")
    worse = [i for i in rej if peaks[i]["GP"] > int(graphs[i]["ref"])]
    ratio = [peaks[i]["GP"] / int(graphs[i]["ref"]) for i in rej]
    if rej:
        L.append(f"E4. do-no-harm on {len(rej)} rejected candidates (best of five optimal or certified): GP worse on {len(worse)} "
                 f"({100 * len(worse) / len(rej):.0f} %), mean peak/ref {st.mean(ratio):.4f}, max {max(ratio):.3f}")
    for i in real:
        g, p = graphs[i], peaks[i]
        L.append(f"E5. {i}: ref {g['ref']}, low {g['low']} ({'opt' if g['low_exact'] == '1' else 'lb_trap'}), GP {p['GP']}, RS {p['RS']}, "
                 f"greedy_delta {p['greedy_delta']}, GP run-bests at ref or better {sum(p[f'gp{r:02d}'] <= int(g['ref']) for r in range(30))}/30")
    for n in sorted({graphs[i]["n"] for i in sel}, key=int):
        k = [i for i in sel if graphs[i]["n"] == n]
        L.append(f"E6. n={n}: median us per order GP {st.median(us[i]['GP'] for i in k):.0f}, greedy_delta {st.median(us[i]['greedy_delta'] for i in k):.0f}")

    anchor = glob.glob(os.path.join(T, "anchor_*.csv"))
    if anchor:
        A = collections.defaultdict(list)
        At = collections.defaultdict(list)
        for f in anchor:
            for r in rows(f):
                A[r["instance_id"]].append(int(r["peak"]))
                At[r["instance_id"]].append(float(r["time_s"]))
        ha = [st.mean(h(x, graphs[i]) for x in A[i]) for i in sel]
        share = sum(max(0.0, x) for x in H["GP"]) / sum(ha)
        L.append(f"E7. anchor GA keys + random window (100 evals/op, {len(A[sel[0]])} seeds): mean H {st.mean(ha):.3f}; GP reaches "
                 f"{100 * st.mean(H['GP']) / st.mean(ha):.0f} % of its mean H (best of six: {100 * share:.0f} %); GA beats GP on "
                 f"{sum(a > g + 1e-9 for a, g in zip(ha, H['GP']))} of {len(sel)} graphs; median time GA {st.median(st.mean(At[i]) for i in sel):.3f} s "
                 f"vs GP {st.median(us[i]['GP'] for i in sel) / 1e6:.6f} s")

    use = collections.Counter()
    for r in ev:
        for t in set(re.findall(r"[A-Z]+", r["rule"])) & set(TERMS):
            use[t] += 1
    gsel = rules.splitlines()
    gp_rule = next(x for x in gsel if x.startswith("GP "))
    used = [t for t in TERMS if re.search(r"\b" + t + r"\b", gp_rule)]
    L.append("E9. terminals in the selected GP rule: " + " ".join(used))
    L.append("    terminals across the 30 GP run-bests (runs using each): " + ", ".join(f"{t} {use[t]}" for t in TERMS))
    # post hoc (added after the test run, not pre-registered): H divides by ref - low, which is tiny on some graphs,
    # so its mean is heavy-tailed. peak / ref has no such denominator. rs10 = 0.879 - (FREE + BLEVEL), the rule most RS runs find.
    L.append("E10 (post hoc). peak / ref on the selected test graphs (below 1 = better than the best of five):")
    for m in ["GP", "RS", "rs10", "greedy_delta"]:
        q = [peaks[i][m] / int(graphs[i]["ref"]) for i in sel]
        L.append(f"  {m:13s} mean {st.mean(q):.4f}  median {st.median(q):.4f}  min {min(q):.3f}  max {max(q):.3f}  mean H {st.mean(H[m]):+.3f}")
    q6 = [min(peaks[i]["GP"], int(graphs[i]["ref"])) / int(graphs[i]["ref"]) for i in sel]
    L.append(f"  best of six    mean {st.mean(q6):.4f}  median {st.median(q6):.4f}  min {min(q6):.3f}")
    text = "\n".join(L)
    print(text)
    open(os.path.join(RES, "summary.txt"), "w", newline="\n").write(text + "\n")


def spearman(a, b):
    def rk(v):
        idx = sorted(range(len(v)), key=lambda i: v[i])
        r = [0.0] * len(v)
        i = 0
        while i < len(v):
            j = i
            while j < len(v) and v[idx[j]] == v[idx[i]]:
                j += 1
            for k in range(i, j):
                r[idx[k]] = (i + j + 1) / 2
            i = j
        return r
    ra, rb = rk(a), rk(b)
    ma, mb = st.mean(ra), st.mean(rb)
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    return num / math.sqrt(sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb))


def selftest():
    rng = random.Random(1)
    for _ in range(200):  # exact p against brute-force sign enumeration, with ties and zeros
        d = [rng.choice([-2, -1, 0, 0, 1, 1, 2, 3]) * 0.1 for _ in range(rng.randint(1, 9))]
        rk, w, p, _ = ranks_abs(d), *wilcoxon_greater(d)
        nz = [rk[i] for i in range(len(d)) if d[i] != 0]
        bf = sum(sum(r for r, s in zip(nz, signs) if s) >= w - 1e-9 for signs in itertools.product([0, 1], repeat=len(nz)))
        assert abs(p - (bf / 2 ** len(nz) if nz else 1.0)) < 1e-12, (d, p)
    assert wilcoxon_greater([1, 2, 3, 4, 5])[1] == 1 / 32
    assert hodges_lehmann([1, 2, 3]) == 2
    assert bootstrap_mean([1.0] * 5, reps=100) == (1.0, 1.0)
    assert holm([0.01, 0.04]) == [0.02, 0.04] and holm([0.04, 0.01]) == [0.04, 0.02] and holm([0.03, 0.02]) == [0.04, 0.04]
    assert abs(spearman([1, 2, 3], [3, 2, 1]) + 1) < 1e-12
    assert verdict(0.01, 0.2, 0.01) == "keep" and verdict(-0.01, 0.04, 0.5) == "drop" and verdict(-0.01, 0.2, 0.5) == "inconclusive"
    print("selftest ok")


if __name__ == "__main__":
    {"select": select, "selftest": selftest}.get(sys.argv[1] if len(sys.argv) > 1 else "", main)()
