// Recorded runs -> chart numbers, at any point of the budget grid. Same rules as guide/build.mjs: the unit of
// analysis is the graph; seeds are averaged per graph first; graphs without headroom (best heuristic already optimal)
// have no H. S = PM.stats from guide/lib.js, passed in so the browser and Node use the very same code.
// test/port.test.mjs checks that at the full budget every row and contrast equals build.mjs exactly.

export const INST_FIELDS = ['id', 'family', 'n', 'dist', 'role', 'seed', 'hash', 'opt', 'ref', 'lb', 'states', 'edges', 'forced'];
export const instances = LAB => LAB.inst.map((r, idx) => { const o = { idx }; INST_FIELDS.forEach((f, i) => { o[f] = r[i]; }); return o; });

export const hasHeadroom = I => I.opt !== null && I.ref > I.opt;
export const hOf = (I, gap) => hasHeadroom(I) && gap >= 0 ? (I.ref - I.opt - gap) / (I.ref - I.opt) : null;

// Per graph with headroom: H of every run that has an order at grid point k (runs in file order).
export function perGraph(LAB, I, exp, n, method, k) {
  const m = LAB.runs[exp] && LAB.runs[exp][n] && LAB.runs[exp][n][method];
  if (!m) return null;
  const graphs = [];
  let hits = 0, runs = 0;
  m.inst.forEach((ii, j) => {
    const inst = I[ii], hs = [];
    for (const g of m.gaps[j]) { runs++; if (g[k] === 0) hits++; const h = hOf(inst, g[k]); if (h !== null) hs.push(h); }
    if (hs.length) graphs.push({ inst, h: hs });
  });
  return { graphs, hit: runs ? hits / runs : NaN, budget: m.budget, runs };
}

export function rowAt(S, LAB, I, exp, n, method, k) {
  const p = perGraph(LAB, I, exp, n, method, k);
  if (!p || !p.graphs.length) return null;
  const means = p.graphs.map(x => S.mean(x.h));
  return { method, v: S.median(means), lo: S.quantile(means, 0.25), hi: S.quantile(means, 0.75), mean: S.mean(means), hit: p.hit, n: means.length, budget: p.budget,
    perGraph: p.graphs.map((x, i) => ({ inst: x.inst, h: means[i] })) };
}

// Median over graphs of the mean H, at every grid point: the anytime curve.
export function anytime(S, LAB, I, exp, n, method) {
  const pts = [];
  LAB.grid.forEach((f, k) => { const r = rowAt(S, LAB, I, exp, n, method, k); if (r) pts.push([f * r.budget, r.v]); });
  return pts;
}

// The six confirmatory contrasts, fixed before the runs (same list as guide/build.mjs).
export const CONTRASTS = [
  ['C1', 'leximax fitness', 'e2', 'ls_insert_lexi', 'ls_insert_equal', 'accept-equal peak-only'],
  ['C2', 'PX-peak stitching', 'e4', 'ga_px_p32', 'ga_ppx_p32', 'PPX crossover'],
  ['C3', 'exact window on the peak', 'e6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'random window'],
  ['C4a', 'linkage from the graph', 'e5', 'gom_structural_p32', 'gom_random_struct_p32', 'random groups, same sizes'],
  ['C4b', 'linkage learned', 'e5', 'gom_learned_p32', 'gom_random_learned_p32', 'random groups, same sizes'],
  ['Full', 'full method vs prior art', 'e7', 'gom_full', 'brkga_p32', 'BRKGA (REGAL-style)'],
];

// Paired comparison of two methods of one experiment and size at grid point k.
export function contrastAt(S, LAB, I, exp, n, a, b, k, reps = 2000, seed = 7) {
  const pa = perGraph(LAB, I, exp, n, a, k), pb = perGraph(LAB, I, exp, n, b, k);
  if (!pa || !pb) return null;
  const byB = new Map(pb.graphs.map(x => [x.inst.idx, x.h]));
  const pairs = pa.graphs.filter(x => byB.has(x.inst.idx)).map(x => ({ inst: x.inst, a: x.h, b: byB.get(x.inst.idx) }));
  if (!pairs.length) return null;
  return { exp, n, a, b, k, ...pairStats(S, pairs, reps, seed) };
}
// Paired statistics over graphs, the pilot's rule: pairs [{ inst, a: [H per seed], b: [H per seed] }]. Shared with
// the live lab and the headless CLI, so a comparison made there is computed exactly like the thesis contrasts.
export function pairStats(S, pairs, reps = 2000, seed = 7) {
  // rounded to 1e-9: the rank test needs exact zeros and ties, which raw floating-point means do not give
  const diffs = pairs.map(p => Math.round((S.mean(p.a) - S.mean(p.b)) * 1e9) / 1e9);
  const [lo, hi] = S.bootstrapDiff(pairs.map(p => ({ a: p.a, b: p.b })), reps, seed);
  return {
    n_graphs: pairs.length, meanDiff: S.mean(diffs), hl: S.hodgesLehmann(diffs), lo, hi, p: S.wilcoxon(diffs).p,
    a12: S.median(pairs.map(p => S.a12(p.a, p.b))), meanA: S.mean(pairs.map(p => S.mean(p.a))), meanB: S.mean(pairs.map(p => S.mean(p.b))),
    win: diffs.filter(d => d > 1e-12).length, tie: diffs.filter(d => Math.abs(d) <= 1e-12).length, loss: diffs.filter(d => d < -1e-12).length,
    decision: lo > 0 ? 'keep' : hi < 0.05 ? 'drop' : 'inconclusive',
    pairs: pairs.map((p, i) => ({ inst: p.inst, a: S.mean(p.a), b: S.mean(p.b), d: diffs[i] })),
  };
}
// The verdict table at grid point k, Holm-corrected over the six (all six stay in the family, as declared).
// A method that completed fewer than 10 generations at the full budget is flagged, not scored (design, section 6).
export function verdicts(S, LAB, I, k) {
  const gens = (exp, m) => { const r = ((LAB.D.exps[exp] || {}).rows || {})[50]; const x = r && r.find(y => y.method === m); return x ? x.gens : null; };
  const rows = CONTRASTS.map(([id, label, exp, a, b, control]) => {
    const r = { id, label, control, ...(contrastAt(S, LAB, I, exp, 50, a, b, k) || { exp, a, b, decision: 'not run' }) };
    r.short = [a, b].filter(m => gens(exp, m) !== null && gens(exp, m) < 10).map(m => ({ method: m, gens: gens(exp, m) }));
    if (r.short.length && r.decision !== 'not run') r.decision = 'not scored';
    return r;
  });
  const tested = rows.filter(r => r.p !== undefined), adj = S.holm(tested.map(r => r.p));
  tested.forEach((r, i) => { r.pHolm = adj[i]; });
  return rows;
}
