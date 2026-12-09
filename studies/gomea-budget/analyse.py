"""GOMEA with enough generations: tables and contrasts per budget; writes res/summary.txt. Standard library only."""
import importlib.util
import os

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("cmp", os.path.join(HERE, "..", "permutations", "compare.py"))
cmp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cmp)

CONTRASTS = [("gomS.sum.w0.s0", "gomRS.sum.w0.s0"),  # graph-distance groups vs the same groups with labels permuted
             ("gomL.sum.w0.s0", "gomR.sum.w0.s0"),   # learned groups vs the same groups with labels permuted
             ("gomL.sum.w0.s0", "gomU.sum.w0.s0"),   # a linkage tree vs single-op groups
             ("gomS.sum.w0.s0", "gomU.sum.w0.s0"),
             ("gomL.sum.wr.s6", "gomR.sum.wr.s6"),   # learned vs random in the winner's context
             ("gomL.sum.w0.s0", "gakeys.sum.w0.s0"), # bare GOMEA vs bare GA
             ("gomL.sum.wr.s6", "gakeys.sum.wr.s6")] # GOMEA vs GA, both with window and seed
lines = []
for b in (1000, 3000, 10000):
    path = os.path.join(HERE, "res", f"gb_{b}.csv")
    if os.path.exists(path):
        lines += cmp.report(path, CONTRASTS, f"{b} evals/op") + [""]
text = "\n".join(lines)
print(text)
open(os.path.join(HERE, "res", "summary.txt"), "w", encoding="utf-8").write(text + "\n")
