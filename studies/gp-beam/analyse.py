"""GP rule + beam search on 200-op graphs: tables and contrasts per budget; writes res/summary.txt. Standard library only."""
import importlib.util
import os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

W = "gakeys.sum.wr.s6"
CONTRASTS = [("beam.gppops", "beam"), ("beam.ub", "beam"), ("beam.ub.gppops", "beam"), ("beam.ub.gppops", "beam.ub"),
             ("beam.ub>lns", W), ("beam.ub>ga", W), ("port3", W), ("beam.ub.gppops", W), ("lns.peak.wr.s6", W), ("beam", W)]
lines = []
for b in (100, 1000):
    path = os.path.join(HERE, "res", f"gpb_{b}.csv")
    if os.path.exists(path):
        lines += cmp.report(path, CONTRASTS, f"{b} evals/op") + [""]
text = "\n".join(lines)
print(text)
open(os.path.join(HERE, "res", "summary.txt"), "w", encoding="utf-8").write(text + "\n")
