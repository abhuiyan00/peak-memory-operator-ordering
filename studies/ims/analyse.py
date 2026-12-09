"""Population sizing: engine x scheme tables, contrasts, population counts; writes res/summary.txt. Standard library only."""
import importlib.util
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

ENGINES = ["gomU", "gomL", "gomLc", "ga", "gaW"]
FIXED = ["f16", "f32", "f64", "f128", "f256", "f512"]
SCHEMES = FIXED + ["rs32", "ims", "ims.c2", "ims.c8", "ims.p4", "ims.p32", "ims.s5", "ims.s30", "ims.s0"]


def section(D, budget):
    out = [f"=== {budget} evals/op: {len(D.configs)} configs, {len(D.graphs)} graphs, {len(D.rows)} runs ===", "", "Mean H, engine x scheme:"]
    out.append(f"  {'engine':6}" + "".join(f"{s:>8}" for s in SCHEMES))
    for e in ENGINES:
        out.append(f"  {e:6}" + "".join(f"{D.mean_h(e + '.' + s):8.3f}" if e + "." + s in D.H else f"{'-':>8}" for s in SCHEMES))
    out += ["", "Generations (all populations) / populations created / largest population, mean per run:"]
    for e in ENGINES:
        cells = []
        for s in ["f32", "rs32", "ims"]:
            c = e + "." + s
            cells.append(f"{s} {D.stat(c, 'generations'):.0f} / {D.stat(c, 'pops'):.1f} / {D.stat(c, 'max_pop'):.0f}")
        out.append(f"  {e:6} " + "   ".join(cells))
    out += ["", "Contrasts, mean H(a) - H(b) [95 % two-level bootstrap], W/T/L over graphs:"]
    for e in ENGINES:
        best_fixed = max((e + "." + f for f in FIXED), key=D.mean_h)
        best_ims = max((c for c in D.configs if c.startswith(e + ".ims")), key=D.mean_h)
        pairs = [(e + ".ims", e + ".f32"), (e + ".rs32", e + ".f32"), (e + ".ims", best_fixed), (e + ".ims", e + ".rs32")]
        if best_ims != e + ".ims":
            pairs.append((best_ims, e + ".ims"))
        for a, b in pairs:
            out.append(D.contrast_line(a, b, 14) + ("   (best fixed size, chosen after the fact)" if b == best_fixed else "")
                       + ("   (best IMS variant, chosen after the fact)" if a == best_ims and a != e + ".ims" else ""))
    out += ["", "Across engines (each with its default IMS):"]
    for a, b in [("gomL.ims", "gomU.ims"), ("gomLc.ims", "gaW.ims"), ("gomL.ims", "ga.ims"), ("gaW.ims", "gaW.f32")]:
        out.append(D.contrast_line(a, b, 14))
    return out


lines = []
for b in (1000, 10000):
    path = os.path.join(HERE, "res", f"ims_{b}.csv")
    if os.path.exists(path):
        lines += section(cmp.Data(path), b) + [""]
text = "\n".join(lines)
print(text)
open(os.path.join(HERE, "res", "summary.txt"), "w", encoding="utf-8").write(text + "\n")
