# README figures for the GP rules study, drawn from res/ as static SVG (GitHub shows SVG in <img> but runs no script,
# so the figures carry direct labels instead of hover; every value also sits in a table in the README). Stdlib only.
# usage: python figures.py  -> fig/headline.svg, fig/tradeoff.svg
# Colours: the dataviz reference palette; the alpha ramp is validated (validate_palette.js --ordinal, light and dark).
import csv, math, os, statistics as st
import analyse as A

FIG = os.path.join(A.HERE, "fig")
STYLE = """<style>
  svg { --text-1:#191919; --text-2:#666666; --grid:#e3e3e3; --axis:#bdbdbd; --surface:#ffffff; --muted:#a3a3a3; --accent:#257de0;
        --a0:#84b9f3; --a1:#519ced; --a2:#257de0; --a3:#1b64be; --a4:#0f4a96; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
  @media (prefers-color-scheme: dark) {
    svg { --text-1:#efefef; --text-2:#9c9c9c; --grid:#2c2f36; --axis:#4a4f58; --surface:#0d1117; --muted:#6b6f78; --accent:#338ced;
          --a0:#1757ac; --a1:#2370cd; --a2:#338ced; --a3:#6aabf1; --a4:#9dc8f7; }
  }
  .t1 { fill: var(--text-1); } .t2 { fill: var(--text-2); } .ttl { font-size: 15px; font-weight: 600; } .lab { font-size: 12.5px; } .sm { font-size: 11.5px; }
  .grid { stroke: var(--grid); stroke-width: 1; } .axis { stroke: var(--axis); stroke-width: 1; }
</style>"""


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def frame(W, H, title, desc):  # own surface card, so the text stays readable when page and OS themes differ
    return [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -18 {W + 48} {H + 36}" width="{W + 48}" height="{H + 36}" role="img" aria-labelledby="t d">',
            f'<title id="t">{esc(title)}</title>', f'<desc id="d">{esc(desc)}</desc>', STYLE,
            f'<rect x="-24" y="-18" width="{W + 48}" height="{H + 36}" rx="10" fill="var(--surface)" stroke="var(--grid)"/>']


def bar(x0, x1, y, h, r=4):  # horizontal bar anchored at x0, rounded only at the data end x1
    r = min(r, abs(x1 - x0), h / 2)
    if x1 >= x0:
        return f"M{x0:.1f},{y:.1f} H{x1 - r:.1f} Q{x1:.1f},{y:.1f} {x1:.1f},{y + r:.1f} V{y + h - r:.1f} Q{x1:.1f},{y + h:.1f} {x1 - r:.1f},{y + h:.1f} H{x0:.1f} Z"
    return f"M{x0:.1f},{y:.1f} H{x1 + r:.1f} Q{x1:.1f},{y:.1f} {x1:.1f},{y + r:.1f} V{y + h - r:.1f} Q{x1:.1f},{y + h:.1f} {x1 + r:.1f},{y + h:.1f} H{x0:.1f} Z"


def headline():
    graphs, peaks, _, sel, _, _ = A.load_test(os.path.join(A.PAR, "test2"))
    size = {x.split(" ", 1)[0]: len(x.split(" ", 1)[1].split()) for x in open(os.path.join(A.PAR, "rules.txt")).read().splitlines() if x and not x.startswith("#")}

    def red(m):  # mean peak reduction against the best of five, %
        return 100 * (1 - st.mean(peaks[i][m] / int(graphs[i]["ref"]) for i in sel))
    b6 = 100 * (1 - st.mean(min(peaks[i]["GPP"], int(graphs[i]["ref"])) / int(graphs[i]["ref"]) for i in sel))
    rows = [("greedy_delta", "production greedy, 3 nodes", red("greedy_delta"), False),
            ("rs10", "random search, readable", red("rs10"), False),
            ("GPP", f"GP + parsimony, {size['GPP']} nodes", red("GPP"), True),
            ("GP", f"plain GP, {size['GP']} nodes", red("GP"), False),
            ("Best of six", "five heuristics + GPP", b6, False)]
    W, left, right, top, rh = 880, 300, 70, 74, 34
    H = top + rh * len(rows) + 46
    lo, hi = math.floor(min(0, *(r[2] for r in rows)) - 1), math.ceil(max(r[2] for r in rows) + 1)
    sx = lambda v: left + (v - lo) / (hi - lo) * (W - left - right)
    o = frame(W, H, "Mean peak reduction against the best of five production heuristics, test set 2", "; ".join(f"{r[0]}: {r[2]:+.1f} %" for r in rows))
    o += [f'<text x="0" y="22" class="t1 ttl">Peak memory saved against the best of five production heuristics</text>',
         f'<text x="0" y="42" class="t2 lab">Mean over {len(sel)} fresh test graphs (test set 2, never seen in training). Higher is better; below 0 is worse than the best of five.</text>']
    step = 2 if hi - lo <= 14 else 5
    for v in range(lo - lo % step, hi + 1, step):
        if lo <= v <= hi:
            o.append(f'<line x1="{sx(v):.1f}" y1="{top - 8}" x2="{sx(v):.1f}" y2="{top + rh * len(rows)}" class="{"axis" if v == 0 else "grid"}"/>')
            o.append(f'<text x="{sx(v):.1f}" y="{top + rh * len(rows) + 18}" class="t2 sm" text-anchor="middle">{f"{v:+d}".replace("-", "−")} %</text>' if v else
                     f'<text x="{sx(v):.1f}" y="{top + rh * len(rows) + 18}" class="t2 sm" text-anchor="middle">0</text>')
    for k, (name, sub, v, acc) in enumerate(rows):
        y = top + k * rh
        o.append(f'<text x="0" y="{y + 12}" class="t1 lab" font-weight="{600 if acc else 400}">{esc(name)}</text>')
        o.append(f'<text x="0" y="{y + 27}" class="t2 sm">{esc(sub)}</text>')
        o.append(f'<path d="{bar(sx(0), sx(v), y + 5, 16)}" fill="var({"--accent" if acc else "--muted"})"/>')
        tx = sx(v) + (6 if v >= 0 else -6)
        o.append(f'<text x="{tx:.1f}" y="{y + 17}" class="t1 lab" text-anchor="{"start" if v >= 0 else "end"}" font-weight="{600 if acc else 400}">{f"{v:+.1f}".replace("-", "−")} %</text>')
    o.append("</svg>")
    return "\n".join(o)


def tradeoff():
    T = list(csv.DictReader(open(os.path.join(A.PAR, "tradeoff.csv"), newline="")))
    graphs, peaks, _, sel, _, _ = A.load_test(os.path.join(A.PAR, "test2"))
    rs10 = st.mean(peaks[i]["rs10"] / int(graphs[i]["ref"]) for i in sel)
    gpp = A.pick(A.pruns("0.001"), A.ALPHA)
    gpp_label = f"a0.001r{int(gpp['run']):02d}"
    alphas = ["0", "0.0001", "0.0003", "0.001", "0.003"]
    W, H, left, right, top, bottom = 880, 430, 64, 24, 92, 52
    ys = [float(t["test_peak_ratio"]) for t in T] + [rs10, 1.0]
    y0, y1 = math.floor(min(ys) * 100 - 0.5) / 100, math.ceil(max(ys) * 100 + 0.5) / 100
    sx = lambda s: left + math.log(s) / math.log(256) * (W - left - right)
    sy = lambda v: H - bottom - (v - y0) / (y1 - y0) * (H - top - bottom)
    o = frame(W, H, "Rule size against test peak for every run-best, by parsimony price alpha",
              f"{len(T)} run-bests on test set 2. Lower mean peak / ref is better; 1 = the best of five. Ringed: GPP and GP.")
    o += ['<text x="0" y="22" class="t1 ttl">Rule size against test peak: every GP run-best, by size price α</text>',
          '<text x="0" y="42" class="t2 lab">Each dot is the best rule of one run, scored on test set 2 (lower is better). Ringed: the two rules chosen on validation.</text>']
    lx = 0
    o.append(f'<text x="{lx}" y="68" class="t2 sm">size price α</text>')
    lx += 76
    for k, a in enumerate(alphas):
        o.append(f'<circle cx="{lx + 6}" cy="64" r="5" fill="var(--a{k})" stroke="var(--surface)" stroke-width="2"/>')
        lab = "0 (plain GP)" if a == "0" else a
        o.append(f'<text x="{lx + 16}" y="68" class="t1 sm">{lab}</text>')
        lx += 22 + 7.2 * len(lab) + 14
    for v in [x / 100 for x in range(int(round(y0 * 100)), int(round(y1 * 100)) + 1)]:
        o.append(f'<line x1="{left}" y1="{sy(v):.1f}" x2="{W - right}" y2="{sy(v):.1f}" class="{"axis" if abs(v - 1) < 1e-9 else "grid"}"/>')
        o.append(f'<text x="{left - 8}" y="{sy(v) + 4:.1f}" class="t2 sm" text-anchor="end">{v:.2f}</text>')
    o.append(f'<text x="{W - right}" y="{sy(1.0) - 6:.1f}" class="t2 sm" text-anchor="end">best of five = 1.00</text>')
    for s in (1, 3, 5, 10, 20, 50, 100, 200):
        o.append(f'<line x1="{sx(s):.1f}" y1="{H - bottom}" x2="{sx(s):.1f}" y2="{H - bottom + 5}" class="axis"/>')
        o.append(f'<text x="{sx(s):.1f}" y="{H - bottom + 18}" class="t2 sm" text-anchor="middle">{s}</text>')
    o.append(f'<text x="{(left + W - right) / 2:.0f}" y="{H - 10}" class="t2 sm" text-anchor="middle">rule size, nodes (log scale)</text>')
    o.append(f'<text x="14" y="{(top + H - bottom) / 2:.0f}" class="t2 sm" text-anchor="middle" transform="rotate(-90 14 {(top + H - bottom) / 2:.0f})">mean peak / best of five</text>')
    o.append(f'<line x1="{left}" y1="{sy(rs10):.1f}" x2="{W - right}" y2="{sy(rs10):.1f}" stroke="var(--muted)" stroke-dasharray="4 4"/>')
    o.append(f'<text x="{left + 6}" y="{sy(rs10) - 6:.1f}" class="t2 sm">rs10 (random search) {rs10:.3f}</text>')
    for k, a in enumerate(alphas):
        for t in T:
            if t["alpha"] == a:
                o.append(f'<circle cx="{sx(int(t["size"])):.1f}" cy="{sy(float(t["test_peak_ratio"])):.1f}" r="5" fill="var(--a{k})" stroke="var(--surface)" stroke-width="2">'
                         f'<title>{t["label"]}: {t["size"]} nodes, mean peak / ref {float(t["test_peak_ratio"]):.4f}</title></circle>')
    for lab, name in ((gpp_label, "GPP"), ("gp07", "GP")):
        t = next(x for x in T if x["label"] == lab)
        cx, cy = sx(int(t["size"])), sy(float(t["test_peak_ratio"]))
        o.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="8.5" fill="none" stroke="var(--text-1)" stroke-width="1.5"/>')
        o.append(f'<text x="{cx + 13:.1f}" y="{cy + 4:.1f}" class="t1 sm" font-weight="600">{name} {float(t["test_peak_ratio"]):.3f}</text>')
    o.append("</svg>")
    return "\n".join(o)


if __name__ == "__main__":
    os.makedirs(FIG, exist_ok=True)
    for name, f in (("headline.svg", headline), ("tradeoff.svg", tradeoff)):
        open(os.path.join(FIG, name), "w", encoding="utf-8", newline="\n").write(f() + "\n")
        print("wrote", os.path.join("fig", name))
