"""Static SVG charts for the READMEs of the followup-studies branch. Standard library only.

GitHub shows SVG in <img> but runs no script, so every mark carries a direct label instead of hover, and every figure has
its numbers in a table next to it in the README. Same look as studies/gp-rules/figures.py: the dataviz reference palette
in emphasis form (one blue accent, the rest gray), own surface card, light and dark through prefers-color-scheme.
Validated: accent vs gray adjacent CVD dE 18.1 light / 17.6 dark; gray is under 3:1 on light, hence the value labels.

  forest(...)  paired differences with 95 % intervals (one row per contrast, optional group headers)
  bars(...)    horizontal bars, one or more panels sharing the row labels
  lines(...)   small multiples: one panel per group, x = ordered positions, one or two series per panel
usage: python svgfig.py     self-test: draws one chart of each kind and checks that it parses as XML
"""
import math
import xml.etree.ElementTree as ET

STYLE = """<style>
  svg { --text-1:#191919; --text-2:#666666; --grid:#e3e3e3; --axis:#bdbdbd; --surface:#ffffff; --muted:#a3a3a3; --accent:#257de0;
        font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
  @media (prefers-color-scheme: dark) {
    svg { --text-1:#efefef; --text-2:#9c9c9c; --grid:#2c2f36; --axis:#4a4f58; --surface:#0d1117; --muted:#6b6f78; --accent:#338ced; }
  }
  .t1 { fill: var(--text-1); } .t2 { fill: var(--text-2); } .ttl { font-size: 15px; font-weight: 600; } .lab { font-size: 12.5px; }
  .sm { font-size: 11.5px; } .num { font-variant-numeric: tabular-nums; } .b { font-weight: 600; }
  .grid { stroke: var(--grid); stroke-width: 1; } .axis { stroke: var(--axis); stroke-width: 1; }
</style>"""


def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def num(v, nd=3, sign=True):  # typographic minus
    return (f"{v:+.{nd}f}" if sign else f"{v:.{nd}f}").replace("-", "−")


def frame(W, H, title, desc):  # own surface card, so the text stays readable when page and OS themes differ
    return [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -18 {W + 48} {H + 36}" width="{W + 48}" height="{H + 36}" role="img" aria-labelledby="t d">',
            f'<title id="t">{esc(title)}</title>', f'<desc id="d">{esc(desc)}</desc>', STYLE,
            f'<rect x="-24" y="-18" width="{W + 48}" height="{H + 36}" rx="10" fill="var(--surface)" stroke="var(--grid)"/>']


def heading(title, sub):  # title states the finding; up to two subtitle lines say what was measured
    o = [f'<text x="0" y="22" class="t1 ttl">{esc(title)}</text>']
    for k, s in enumerate([sub] if isinstance(sub, str) else sub):
        o.append(f'<text x="0" y="{42 + 16 * k}" class="t2 lab">{esc(s)}</text>')
    return o, 42 + 16 * (1 if isinstance(sub, str) else len(sub))


def bar(x0, x1, y, h, r=4):  # horizontal bar anchored at x0, rounded only at the data end x1
    r = min(r, abs(x1 - x0), h / 2)
    s = 1 if x1 >= x0 else -1
    return (f"M{x0:.1f},{y:.1f} H{x1 - s * r:.1f} Q{x1:.1f},{y:.1f} {x1:.1f},{y + r:.1f} V{y + h - r:.1f} "
            f"Q{x1:.1f},{y + h:.1f} {x1 - s * r:.1f},{y + h:.1f} H{x0:.1f} Z")


def ticks(lo, hi, most=8):
    for step in (0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10):
        if (hi - lo) / step <= most:
            break
    k = math.ceil(lo / step - 1e-9)
    out = []
    while k * step <= hi + 1e-9:
        out.append(round(k * step, 6))
        k += 1
    return out, step


def crow(c, label, sub="", **kw):  # forest row from compare.Data.contrast's (d, lo, hi, wins, ties, losses)
    d, lo, hi, w, t, l = c
    return dict(label=label, sub=sub, d=d, lo=lo, hi=hi, wtl=f"{w}/{t}/{l}", **kw)


def forest(title, sub, rows, mei=None, W=880, xlabel="difference in mean H (headroom closed)"):
    """rows: dicts label, sub, d, lo, hi, wtl (str), emph (default: interval excludes 0); a plain string is a group header.
    mei: draws a dashed line at the minimum effect of interest."""
    data = [r for r in rows if not isinstance(r, str)]
    lo = min([0.0] + [r["lo"] for r in data] + ([mei] if mei else []))
    hi = max([0.0] + [r["hi"] for r in data] + ([mei] if mei else []))
    pad = 0.06 * (hi - lo or 1)
    lo, hi = lo - pad, hi + pad
    left, right, rh, hh = 300, 200, 34, 26
    o, y = heading(title, sub)
    top = y + 34
    H = top + sum(hh if isinstance(r, str) else rh for r in rows) + 44
    sx = lambda v: left + (v - lo) / (hi - lo) * (W - left - right)
    head = [frame(W, H, title, "; ".join(f"{r['label']} {r.get('sub', '')}: {num(r['d'])} [{num(r['lo'])}, {num(r['hi'])}]" for r in data))]
    o = head[0] + o
    o.append(f'<text x="0" y="{top - 14}" class="t2 sm">Dot: mean paired difference over graphs. Line: 95 % two-level bootstrap interval. '
             f'Blue: interval excludes 0.</text>')
    tv, step = ticks(lo, hi)
    nd = 2 if step >= 0.02 else 3
    bottom = H - 44
    for v in tv:
        o.append(f'<line x1="{sx(v):.1f}" y1="{top - 4}" x2="{sx(v):.1f}" y2="{bottom}" class="{"axis" if v == 0 else "grid"}"/>')
        o.append(f'<text x="{sx(v):.1f}" y="{bottom + 16}" class="t2 sm num" text-anchor="middle">{"0" if v == 0 else num(v, nd)}</text>')
    o.append(f'<text x="{sx((lo + hi) / 2):.1f}" y="{bottom + 34}" class="t2 sm" text-anchor="middle">{esc(xlabel)}</text>')
    if mei:
        o.append(f'<line x1="{sx(mei):.1f}" y1="{top - 4}" x2="{sx(mei):.1f}" y2="{bottom}" stroke="var(--text-2)" stroke-width="1" stroke-dasharray="4 4"/>')
        o.append(f'<text x="{sx(mei) + 4:.1f}" y="{top + 6}" class="t2 sm">minimum effect {num(mei, 2)}</text>')
    o.append(f'<text x="{W}" y="{top - 14}" class="t2 sm" text-anchor="end">difference [interval]  W/T/L</text>')
    for r in rows:
        if isinstance(r, str):
            o.append(f'<text x="0" y="{top + 17}" class="t1 lab b">{esc(r)}</text>')
            top += hh
            continue
        emph = r.get("emph", r["lo"] > 0 or r["hi"] < 0)
        col = "var(--accent)" if emph else "var(--muted)"
        cy = top + rh / 2
        o.append(f'<text x="0" y="{top + 13}" class="t1 lab{" b" if r.get("bold") else ""}">{esc(r["label"])}</text>')
        if r.get("sub"):
            o.append(f'<text x="0" y="{top + 28}" class="t2 sm">{esc(r["sub"])}</text>')
        o.append(f'<line x1="{sx(r["lo"]):.1f}" y1="{cy:.1f}" x2="{sx(r["hi"]):.1f}" y2="{cy:.1f}" stroke="{col}" stroke-width="2" stroke-linecap="round"/>')
        o.append(f'<circle cx="{sx(r["d"]):.1f}" cy="{cy:.1f}" r="5" fill="{col}" stroke="var(--surface)" stroke-width="2"/>')
        o.append(f'<text x="{W - 52}" y="{cy + 4:.1f}" class="t1 sm num" text-anchor="end">{num(r["d"])} [{num(r["lo"])}, {num(r["hi"])}]</text>')
        o.append(f'<text x="{W}" y="{cy + 4:.1f}" class="t2 sm num" text-anchor="end">{esc(r.get("wtl", ""))}</text>')
        top += rh
    o.append("</svg>")
    return "\n".join(o)


def forest_grid(title, sub, rows, cols, cells, subs=None, W=880, left=230, rh=40, gap=14):
    """Small-multiple forest: cells[r][c] = (d, lo, hi) or None; one shared x scale, one panel per column."""
    vals = [v for row in cells for c in row if c for v in c]
    lo, hi = min(0.0, *vals), max(0.0, *vals)
    pad = 0.06 * (hi - lo or 1)
    lo, hi = lo - pad, hi + pad
    o, y = heading(title, sub)
    top = y + 50
    H = top + rh * len(rows) + 30
    pw = (W - left - gap * (len(cols) - 1)) / len(cols)
    o = frame(W, H, title, "; ".join(f"{rows[r]} / {cols[c]}: {num(x[0])} [{num(x[1])}, {num(x[2])}]"
                                     for r in range(len(rows)) for c in range(len(cols)) if (x := cells[r][c]))) + o
    tv, step = ticks(lo, hi, 4)
    o.append(f'<text x="0" y="{top - 30}" class="t2 sm">Dot and number: mean paired difference in H. Line: 95 % interval. Blue: interval excludes 0. '
             f'Grid lines every {step:g}.</text>')
    for k, l in enumerate(rows):
        yy = top + k * rh
        o.append(f'<text x="0" y="{yy + rh / 2 + (0 if subs else 4):.1f}" class="t1 lab">{esc(l)}</text>')
        if subs:
            o.append(f'<text x="0" y="{yy + rh / 2 + 13:.1f}" class="t2 sm">{esc(subs[k])}</text>')
    for c, cname in enumerate(cols):
        x0 = left + c * (pw + gap)
        sx = lambda v: x0 + (v - lo) / (hi - lo) * pw
        o.append(f'<text x="{x0 + pw / 2:.1f}" y="{top - 10}" class="t1 lab b" text-anchor="middle">{esc(cname)}</text>')
        for v in tv:
            o.append(f'<line x1="{sx(v):.1f}" y1="{top}" x2="{sx(v):.1f}" y2="{top + rh * len(rows)}" class="{"axis" if v == 0 else "grid"}"/>')
        o.append(f'<text x="{sx(0):.1f}" y="{top + rh * len(rows) + 16}" class="t2 sm" text-anchor="middle">0</text>')
        for r in range(len(rows)):
            x = cells[r][c]
            if not x:
                continue
            d, a, b = x
            cy = top + r * rh + rh / 2 + 5
            col = "var(--accent)" if a > 0 or b < 0 else "var(--muted)"
            o.append(f'<line x1="{sx(a):.1f}" y1="{cy:.1f}" x2="{sx(b):.1f}" y2="{cy:.1f}" stroke="{col}" stroke-width="2" stroke-linecap="round"/>')
            o.append(f'<circle cx="{sx(d):.1f}" cy="{cy:.1f}" r="4" fill="{col}" stroke="var(--surface)" stroke-width="2"/>')
            o.append(f'<text x="{sx(d):.1f}" y="{cy - 8:.1f}" class="t1 sm num" text-anchor="middle">{num(d)}</text>')
    o.append("</svg>")
    return "\n".join(o)


def bars(title, sub, labels, panels, subs=None, nd=3, W=880, left=230, rh=24, gap=28):
    """labels: row names, shared by all panels; panels: (panel title, values, emph flags); subs: optional second label line."""
    o, y = heading(title, sub)
    top = y + 34
    H = top + rh * len(labels) + 30
    pw = (W - left - gap * (len(panels) - 1)) / len(panels)
    o = frame(W, H, title, "; ".join(f"{p[0]}: " + ", ".join(f"{l} {num(v, nd, False)}" for l, v in zip(labels, p[1])) for p in panels)) + o
    for k, l in enumerate(labels):
        yy = top + k * rh
        o.append(f'<text x="0" y="{yy + rh / 2 + 4:.1f}" class="t1 lab">{esc(l)}</text>' if not subs else
                 f'<text x="0" y="{yy + rh / 2:.1f}" class="t1 lab">{esc(l)}</text><text x="0" y="{yy + rh / 2 + 12:.1f}" class="t2 sm">{esc(subs[k])}</text>')
    for p, (ptitle, vals, emph) in enumerate(panels):
        x0 = left + p * (pw + gap)
        lo, hi = min(0.0, *vals), max(0.0, *vals)
        span = (hi - lo) or 1
        lo, hi = lo - (0.18 * span if lo < 0 else 0), hi + 0.18 * span  # room for the value labels
        sx = lambda v: x0 + (v - lo) / (hi - lo) * pw
        o.append(f'<text x="{x0:.1f}" y="{top - 12}" class="t1 lab b">{esc(ptitle)}</text>')
        o.append(f'<line x1="{sx(0):.1f}" y1="{top - 2}" x2="{sx(0):.1f}" y2="{top + rh * len(labels)}" class="axis"/>')
        for k, v in enumerate(vals):
            yy = top + k * rh
            col = "var(--accent)" if emph[k] else "var(--muted)"
            o.append(f'<path d="{bar(sx(0), sx(v), yy + 5, rh - 10)}" fill="{col}"/>')
            o.append(f'<text x="{sx(v) + (5 if v >= 0 else -5):.1f}" y="{yy + rh / 2 + 4:.1f}" class="t1 sm num{" b" if emph[k] else ""}" '
                     f'text-anchor="{"start" if v >= 0 else "end"}">{num(v, nd, v < 0)}</text>')
    o.append("</svg>")
    return "\n".join(o)


def lines(title, sub, xlabels, panels, series_names, cols=3, W=880, ylabel="mean H", split=None):
    """panels: (panel title, [values per series]) with values aligned to xlabels (None = missing). Series 0 is gray,
    series 1 blue. split: index where the line breaks (positions from there on are separate points, not a trend)."""
    o, y = heading(title, sub)
    top = y + 56
    rows_n = math.ceil(len(panels) / cols)
    ph, gx, gy = 190, 36, 64
    pw = (W - 40 - gx * (cols - 1)) / cols
    H = top + rows_n * (ph + gy) - 10
    vals = [v for _, ss in panels for s in ss for v in s if v is not None]
    _, step = ticks(min(vals), max(vals) + 0.03, 6)  # + room for the best-point label
    lo, hi = math.floor(min(vals) / step) * step, math.ceil((max(vals) + 0.03) / step) * step
    tv = [round(lo + k * step, 6) for k in range(round((hi - lo) / step) + 1)]
    o = frame(W, H, title, "; ".join(f"{p}: " + " | ".join(f"{series_names[i]} " + ", ".join(f"{x}={'-' if v is None else num(v, 3, False)}" for x, v in zip(xlabels, s))
                                                              for i, s in enumerate(ss)) for p, ss in panels)) + o
    lx = 0
    for i, name in enumerate(series_names):  # legend
        col = "var(--accent)" if i == len(series_names) - 1 and i > 0 else "var(--muted)"
        o.append(f'<circle cx="{lx + 5}" cy="{top - 38}" r="4.5" fill="{col}"/><text x="{lx + 15}" y="{top - 34}" class="t1 sm">{esc(name)}</text>')
        lx += 30 + 6.6 * len(name)
    n = len(xlabels)
    for p, (ptitle, ss) in enumerate(panels):
        x0 = 40 + (p % cols) * (pw + gx)
        y0 = top + (p // cols) * (ph + gy)
        sx = lambda j: x0 + 8 + j * (pw - 16) / (n - 1)
        sy = lambda v: y0 + ph - (v - lo) / (hi - lo) * ph
        o.append(f'<text x="{x0:.1f}" y="{y0 - 8}" class="t1 lab b">{esc(ptitle)}</text>')
        for v in tv:
            o.append(f'<line x1="{x0:.1f}" y1="{sy(v):.1f}" x2="{x0 + pw:.1f}" y2="{sy(v):.1f}" class="grid"/>')
            if p % cols == 0:
                o.append(f'<text x="{x0 - 6:.1f}" y="{sy(v) + 4:.1f}" class="t2 sm num" text-anchor="end">{num(v, 2, False)}</text>')
        for j, xl in enumerate(xlabels):
            o.append(f'<text x="{sx(j):.1f}" y="{y0 + ph + 16:.1f}" class="t2 sm" text-anchor="middle">{esc(xl)}</text>')
        if split:
            xs = (sx(split - 1) + sx(split)) / 2
            o.append(f'<line x1="{xs:.1f}" y1="{y0:.1f}" x2="{xs:.1f}" y2="{y0 + ph:.1f}" class="axis" stroke-dasharray="2 3"/>')
        for i, s in enumerate(ss):
            col = "var(--accent)" if i == len(ss) - 1 and i > 0 else "var(--muted)"
            pts = [(sx(j), sy(v)) for j, v in enumerate(s[:split] if split else s) if v is not None]
            if len(pts) > 1:
                o.append(f'<polyline points="{" ".join(f"{a:.1f},{b:.1f}" for a, b in pts)}" fill="none" stroke="{col}" stroke-width="2" stroke-linejoin="round"/>')
            for j, v in enumerate(s):
                if v is not None:
                    o.append(f'<circle cx="{sx(j):.1f}" cy="{sy(v):.1f}" r="4" fill="{col}" stroke="var(--surface)" stroke-width="2"><title>{esc(ptitle)} {esc(xlabels[j])}: {v:.3f}</title></circle>')
            best = max((v, j) for j, v in enumerate(s) if v is not None)  # label the best point; first of two series below it
            dy = 19 if i == 0 and len(ss) > 1 else -9
            o.append(f'<text x="{sx(best[1]):.1f}" y="{sy(best[0]) + dy:.1f}" class="t1 sm num" text-anchor="middle">{num(best[0], 3, False)}</text>')
    o.append(f'<text x="{W / 2:.0f}" y="{H - 2}" class="t2 sm" text-anchor="middle">{esc(ylabel)} by population scheme</text>')
    o.append("</svg>")
    return "\n".join(o)


if __name__ == "__main__":
    f = forest("Example", "sub", ["group", dict(label="a", sub="x", d=0.02, lo=-0.01, hi=0.05, wtl="3/0/1"),
                                  dict(label="b", d=-0.1, lo=-0.2, hi=-0.03, wtl="0/0/4")], mei=0.05)
    b = bars("Example", ["sub", "sub 2"], ["a", "b"], [("p1", [0.5, -0.2], [True, False]), ("p2", [0.1, 0.3], [False, True])])
    l = lines("Example", "sub", ["16", "32", "IMS"], [("A", [[0.5, 0.6, 0.7], [0.6, None, 0.8]])], ["1000", "10000"], split=2)
    g = forest_grid("Example", "sub", ["r1", "r2"], ["c1", "c2"], [[(0.01, -0.02, 0.04), None], [(-0.1, -0.2, -0.05), (0.2, 0.1, 0.3)]])
    for s in (f, b, l, g):
        ET.fromstring(s)
    assert "−0.100" in f and "minimum effect" in f
    print("svgfig selftest: ok")
