// Which chain-fusion edges to fuse, chosen jointly with the order. Thesis peak-memory model plus scratch for fused conv chains.
// Usage: node fsearch.mjs <tag> <graph> [<graph> ...]   graph = file:<name>.txt | pilot id
// Writes results_<tag>.csv (one row per graph and alpha), edges_<tag>.csv (one row per fusible edge), validation_<tag>.csv.
// Env: CAP (DP state cap, default 2e6), LS (local-search iterations on n100 graphs, default 6000 = memmodel run.sh).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('./', import.meta.url));
const PROJECT = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\\/]$/, '');
const MMDIR = PROJECT + '/studies/exploration-2026-12-05/memmodel';
const MM = await import(pathToFileURL(MMDIR + '/memmodel.mjs'));  // loadText, kinds, fuse (read-only reuse)
const G = await import(pathToFileURL(PROJECT + '/lab/src/core/graph.js'));
const X = await import(pathToFileURL(PROJECT + '/lab/src/core/exact.js'));

const ALPHAS = [0, 0.1, 0.25, 0.5], Q = 20;  // sizes are scaled by Q so alpha * size stays an integer (no float ties)
const CAP = Number(process.env.CAP || 2e6), LS = Number(process.env.LS || 6000), ENUM_MAX = 16;
// Real graphs. Conv-like: convs (also sep/dil/factorized/RandWire nodes), 1x1/3x3/5x5, *_reduce, pool_proj, fc, classifier, DARTS stem1.
// Not conv-like: input, pools, concat, sums (DARTS *_sum, RandWire convK_output), softmax. Synthetic graphs: every op is conv-like.
const CONV_RE = /conv|_1x1$|_3x3$|_5x5$|_reduce$|_proj$|^fc$|^classifier$|^stem1$/, SUM_RE = /^conv\d_output$/;
const EPI_RE = /pool(?!_proj)|_sum$|_add$|^conv\d_output$|softmax/;  // epilogue consumer: pool, add, unary
const convLike = (name, real) => !real || (CONV_RE.test(name) && !SUM_RE.test(name));
const edgeKind = (P, u, v) => !P.real ? 'conv-conv' : EPI_RE.test(P.g0.name[v]) ? 'epilogue'
  : convLike(P.g0.name[u], true) && convLike(P.g0.name[v], true) ? 'conv-conv' : 'prologue';
const region = (P, v) => {
  const f = P.spec, nm = P.g0.name[v];
  if (!P.real) return '';
  if (f.includes('googlenet')) return /^(conv1|pool1|conv2_reduce|conv2|pool2)$/.test(nm) ? 'stem' : /^\d[a-e]_/.test(nm) ? 'inception' : /^pool[34]$/.test(nm) ? 'transition' : 'head';
  if (f.includes('darts')) return /^stem/.test(nm) ? 'stem' : /^c\d+_/.test(nm) ? 'cell' : 'head';
  return /^conv[12]$/.test(nm) ? 'stem' : /^conv\d_node/.test(nm) ? 'stage' : 'head';
};

// ---------------------------------------------------------------- graph, fusion decision, model with scratch
function load(spec) {
  const real = spec.startsWith('file:'), g0 = real ? MM.loadText(spec.slice(5)) : G.graphFromId(spec), E = [];
  for (let u = 0; u < g0.n; u++) {  // same rule as memmodel fuse: one fusible edge u -> succ(u)[0] per u
    const v = g0.succ[u][0];
    if (g0.succ[u].length === 1 && g0.pred[v].length === 1 && g0.pred[u].length > 0) E.push(u);
  }
  return { spec, real, g0, k0: MM.kinds(g0, real), E, exact: !spec.includes('n100') };
}
// bits[i] = 1: fuse edge E[i]. A fused chain with >= 2 conv-like ops needs scratch = alpha * (largest removed intermediate).
function build(P, bits, alpha) {
  const on = new Uint8Array(P.g0.n); P.E.forEach((u, i) => { on[u] = bits[i]; });
  const F = MM.fuse(P.g0, P.k0, u => on[u] === 1), h = F.g, W = Math.max(1, Math.ceil(h.n / 32)), a = Math.round(alpha * Q);
  const scr = F.members.map(c => c.filter(u => convLike(P.g0.name[u], P.real)).length >= 2 ? a * Math.max(...c.slice(0, -1).map(u => P.g0.size[u])) : 0);
  const sm = h.succ.map(ss => { const m = new Uint32Array(W); for (const w of ss) m[w >> 5] |= 1 << (w & 31); return m; });
  return { h, W, S: h.size.map(s => s * Q), scr, sm, members: F.members };
}
const setBit = (m, i) => { m[i >> 5] |= 1 << (i & 31); };
const hasBit = (m, i) => (m[i >> 5] >>> (i & 31)) & 1;
// One step of v with done set m (v not in m): [during, after]. An input is freed when all its consumers are done; outputs stay.
function step(M, m, live, v) {
  let freed = 0;
  for (const u of M.h.pred[v]) {
    const nd = M.sm[u]; let ok = true;
    for (let w = 0; w < M.W && ok; w++) { let x = nd[w] & ~m[w]; if (w === v >> 5) x &= ~(1 << (v & 31)); if (x) ok = false; }
    if (ok) freed += M.S[u];
  }
  return [live + M.S[v] + M.scr[v], live + M.S[v] - freed];
}
function sim(M, order) {
  const m = new Uint32Array(M.W), prof = new Array(order.length);
  let live = 0, peak = 0;
  order.forEach((v, t) => {
    for (const u of M.h.pred[v]) if (!hasBit(m, u)) throw new Error('illegal order');
    const [d, a] = step(M, m, live, v);
    prof[t] = d; if (d > peak) peak = d;
    setBit(m, v); live = a;
  });
  return { peak, prof };
}
// Tensors on the counter while step t runs (largest first); scratch is reported separately.
function liveAt(M, order, t) {
  const m = new Uint32Array(M.W), alive = new Set();
  for (let i = 0; i < t; i++) {
    const v = order[i]; setBit(m, v); alive.add(v);
    for (const u of M.h.pred[v]) if (M.h.succ[u].every(w => hasBit(m, w))) alive.delete(u);
  }
  const L = [...alive, order[t]];
  if (L.reduce((s, u) => s + M.S[u], M.scr[order[t]]) !== sim(M, order).prof[t]) throw new Error('liveAt disagrees with sim');
  return L.map(u => [M.h.name[u], M.h.size[u]]).sort((x, y) => y[1] - x[1]);
}

// ---------------------------------------------------------------- inner solver: exact done-set DP (memmodel dp, thesis model + scratch)
function dp(M, ub) {
  const { h, W } = M, cuts = X.forcedCuts(h), order = [];
  let m0 = new Uint32Array(W), live0 = 0, opt = 0, states = 0;
  for (let c = 0; c + 1 < cuts.length; c++) {
    const ops = []; for (let v = cuts[c]; v < cuts[c + 1]; v++) ops.push(v);
    let layer = [{ m: m0, live: live0, best: 0, parent: -1, op: -1 }];
    const layers = [layer];
    for (let t = 0; t < ops.length; t++) {
      const next = [], idx = new Map();
      for (let si = 0; si < layer.length; si++) {
        const s = layer[si];
        for (const v of ops) {
          if (hasBit(s.m, v) || !h.pred[v].every(u => hasBit(s.m, u))) continue;
          const [d, a] = step(M, s.m, s.live, v);
          if (d > ub) continue;
          const m = s.m.slice(); setBit(m, v);
          let key = ''; for (let w = 0; w < W; w++) key += String.fromCharCode(m[w] & 0xffff, m[w] >>> 16);
          const best = Math.max(s.best, d), j = idx.get(key);
          if (j === undefined) { idx.set(key, next.length); next.push({ m, live: a, best, parent: si, op: v }); if (++states > CAP) return null; }
          else if (best < next[j].best) next[j] = { m, live: a, best, parent: si, op: v };
        }
      }
      if (!next.length) return { opt: Infinity, states };
      layers.push(next); layer = next;
    }
    const fin = layer[0], seg = [];
    opt = Math.max(opt, fin.best);
    let si = 0; for (let t = layers.length - 1; t > 0; t--) { const s = layers[t][si]; seg.push(s.op); si = s.parent; }
    order.push(...seg.reverse()); m0 = fin.m; live0 = fin.live;
  }
  return { opt, order, states };
}
// memmodel localSearch (random legal insertion, leximax: peak first, then the next highest steps), same seeds and moves
const cmpArr = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
function localSearch(M, start, iters, seed) {
  const g = M.h, r = G.fastRng(seed), n = g.n, obj = o => sim(M, o).prof.slice().sort((x, y) => y - x);
  let cur = start.slice(), cs = obj(cur);
  for (let it = 0; it < iters; it++) {
    const i = r.below(n), v = cur[i], pos = new Int32Array(n);
    cur.forEach((x, t) => { pos[x] = t; });
    let lo = 0, hi = n - 1;
    for (const u of g.pred[v]) lo = Math.max(lo, pos[u] + 1);
    for (const w of g.succ[v]) hi = Math.min(hi, pos[w] - 1);
    if (lo > i) lo = i; if (hi < i) hi = i;
    const j = lo + r.below(hi - lo + 1);
    if (j === i) continue;
    const o = cur.slice(); o.splice(i, 1); o.splice(j, 0, v);
    const s = obj(o);
    if (cmpArr(s, cs) <= 0) { cur = o; cs = s; }
  }
  return { peak: sim(M, cur).peak, order: cur };
}
// Best order. Exact: DP under min(ub, best heuristic); null = nothing <= ub. LS (n100): memmodel bestOrder with cap 0.
function solve(M, exact, ub = Infinity) {
  const hs = G.HEURISTICS.map(([, , f]) => { const o = f(M.h); return { order: o, peak: sim(M, o).peak }; });
  const h = hs.reduce((a, b) => (b.peak < a.peak ? b : a));
  if (!exact) {
    const ls = hs.map((x, i) => localSearch(M, x.order, LS, 12345 + i)).reduce((a, b) => (b.peak < a.peak ? b : a));
    return ls.peak < h.peak ? ls : h;
  }
  const d = dp(M, Math.min(ub, h.peak));
  if (!d) throw new Error('DP state cap hit');
  if (d.opt === Infinity) { if (h.peak <= ub) throw new Error('DP found nothing under a feasible ub'); return null; }
  if (sim(M, d.order).peak !== d.opt) throw new Error('DP/sim mismatch');
  return { peak: d.opt, order: d.order, states: d.states };
}
// f(bits, ub): best peak (Q units) of this fusion decision if <= ub, else null. Cached per graph and alpha.
function evaluator(P, alpha) {
  const cache = new Map(); let calls = 0;
  const f = (bits, ub = Infinity) => {
    const key = bits.join(''), c = cache.get(key);
    if (c && 'v' in c) return c.v <= ub ? c.v : null;
    if (c && c.lb > ub) return null;
    calls++;
    const r = solve(build(P, bits, alpha), P.exact, ub);
    cache.set(key, r ? { v: r.peak } : { lb: ub + 1 });
    return r && r.peak <= ub ? r.peak : null;
  };
  f.calls = () => calls;
  return f;
}

// ---------------------------------------------------------------- outer searches over the bits
function joint(f, start) {  // first-improvement bit flips in edge order, cyclic, until a full pass finds nothing better
  let cur = start.slice(), cv = f(cur), fails = 0, i = 0, flips = 0;
  const c0 = f.calls();
  while (fails < cur.length) {
    const nb = cur.slice(); nb[i] ^= 1;
    const v = f(nb, cv - 1);
    if (v !== null) { cur = nb; cv = v; fails = 0; flips++; } else fails++;
    i = (i + 1) % cur.length;
  }
  return { bits: cur, peak: cv, flips, evals: f.calls() - c0 };
}
function enumerate(f, E, best) {  // all 2^E subsets; best (an achieved peak) prunes the DP; counts the optimal subsets
  let bits = null, nOpt = 0;
  for (let mask = 0; mask < 2 ** E; mask++) {
    const b = Array.from({ length: E }, (_, i) => (mask >> i) & 1), v = f(b, best);
    if (v === null) continue;
    if (v < best) nOpt = 0;
    if (v < best || !bits) { best = v; bits = b; }
    nOpt++;
  }
  return { peak: best, bits, nOpt };
}

// ---------------------------------------------------------------- validation references (memmodel stored runs + rerun)
function memmodelRefs() {
  const ref = new Map();
  for (const file of ['out_p1.csv', 'out_p2.csv', 'out_p3.csv'].map(x => MMDIR + '/' + x).concat(HERE + 'memmodel_rerun.csv')) {
    if (!existsSync(file)) continue;
    const [head, ...lines] = readFileSync(file, 'utf8').trim().split('\n'), H = head.split(',');
    const [gi, vi, bi] = ['graph', 'variant', 'best_peak'].map(x => H.indexOf(x));
    for (const l of lines) {
      const c = l.split(','), key = c[gi] + '|' + c[vi], v = Number(c[bi]), old = ref.get(key);
      if (old && old.v !== v) throw new Error(`memmodel runs disagree on ${key}: ${old.v} vs ${v}`);
      ref.set(key, { v, src: (old ? old.src + '+' : '') + file.split(/[\\/]/).pop().replace('.csv', '') });
    }
  }
  return ref;
}

// ---------------------------------------------------------------- driver
const csv = rows => rows.length ? [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(x => String(x).includes(',') ? `"${x}"` : x).join(','))].join('\n') + '\n' : '';
const fmt = v => (v === '' || v === null ? '' : String(v / Q));
const describe = (M, r) => { const t = sim(M, r.order).prof.indexOf(r.peak), L = liveAt(M, r.order, t);
  return { op: M.h.name[r.order[t]], live: L.slice(0, 3).map(([nm, s]) => `${nm}:${s}`).join(' '), scratch: M.scr[r.order[t]] / Q }; };

function runGraph(P, refs, val) {
  const { g0, E, real } = P, nE = E.length, stock = G.simulate(g0, G.orderStock(g0)), rows = [], erows = [];
  const none = new Array(nE).fill(0), all = new Array(nE).fill(1);
  const epi = E.map(u => (real && EPI_RE.test(g0.name[g0.succ[u][0]]) ? 1 : 0)), mmPool = E.map(u => (/pool/.test(g0.name[g0.succ[u][0]]) ? 1 : 0));
  const group = real ? P.spec.slice(5).replace('.txt', '') : P.spec.replace(/-t\d\d$/, '');
  for (const alpha of ALPHAS) {
    const t0 = Date.now(), f = evaluator(P, alpha);
    const vNone = f(none), vAll = f(all), vEpi = real ? f(epi) : '', vMm = real && alpha === 0 ? f(mmPool) : '';
    if (alpha === 0) {  // validation: memmodel A / A+D / A+Dpool, the project's exact DP, the project's simulator
      const chk = (check, mine, ref, src) => val.push({ graph: P.spec, check, mine: mine / Q, ref, src, ok: mine === ref * Q ? 1 : 0 });
      for (const [vn, v] of [['A', vNone], ['A+D', vAll], ...(real ? [['A+Dpool', vMm]] : [])]) {
        const r = refs.get(P.spec + '|' + vn); if (r) chk('memmodel ' + vn, v, r.v, r.src);
      }
      chk('stock vs project simulate', sim(build(P, none, 0), G.orderStock(g0)).peak, stock, 'graph.js simulate');
      if (P.exact) for (const [nm, b, v] of [['none', none, vNone], ['all', all, vAll]]) {
        const h = build(P, b, 0).h; chk(`${nm} vs project exactOpt`, v, X.exactOpt(h).opt, 'exact.js exactOpt');
      }
    }
    const jn = joint(f, none), ja = joint(f, all), jb = ja.peak < jn.peak ? ja : jn;
    const en = nE <= ENUM_MAX ? enumerate(f, nE, jb.peak) : null, best = en ? en.bits : jb.bits;
    const MB = build(P, best, alpha), rB = solve(MB, P.exact), dB = describe(MB, rB);
    if (rB.peak !== (en ? en.peak : jb.peak)) throw new Error('best bits do not reproduce their peak');
    rows.push({ graph: P.spec, group, alpha, n: g0.n, E: nE, inner: P.exact ? 'dp' : 'ls', stock, none: fmt(vNone), all: fmt(vAll), epi: fmt(vEpi), mm_dpool: fmt(vMm),
      joint_from_none: fmt(jn.peak), joint_from_all: fmt(ja.peak), joint: fmt(jb.peak), joint_k: jb.bits.reduce((a, b) => a + b, 0), joint_evals: jn.evals + ja.evals,
      enum_opt: en ? fmt(en.peak) : '', enum_k: en ? en.bits.reduce((a, b) => a + b, 0) : '', enum_nopt: en ? en.nOpt : '', enum_evals: en ? 2 ** nE : '',
      best_k: best.reduce((a, b) => a + b, 0), best_peak_op: dB.op, best_live_top3: dB.live, best_scratch: dB.scratch, best_bits: best.join(''), sec: ((Date.now() - t0) / 1000).toFixed(1) });
    E.forEach((u, i) => {  // marginal effect of flipping each edge at the best decision (>= 0: the best is locally optimal)
      const v = g0.succ[u][0], nb = best.slice(); nb[i] ^= 1;
      const vf = f(nb), delta = vf - rB.peak;
      let d = { op: '', live: '', scratch: '' };
      if (delta > 0) { const M = build(P, nb, alpha); d = describe(M, solve(M, P.exact)); }
      erows.push({ graph: P.spec, group, alpha, edge: `${g0.name[u]}->${g0.name[v]}`, su: g0.size[u], sv: g0.size[v], kind: edgeKind(P, u, v),
        region: real ? region(P, u) + (region(P, v) !== region(P, u) ? '>' + region(P, v) : '') : '', in_best: best[i], in_joint: jb.bits[i], in_epi: epi[i],
        flip_peak: fmt(vf), flip_delta: fmt(delta), flip_peak_op: d.op, flip_live_top3: d.live, flip_scratch: d.scratch });
    });
    console.error(`${P.spec} a=${alpha} E=${nE} stock=${stock} none=${fmt(vNone)} all=${fmt(vAll)} epi=${fmt(vEpi)} joint=${fmt(jn.peak)}/${fmt(ja.peak)} (${jn.evals + ja.evals} ev)` +
      (en ? ` enum=${fmt(en.peak)} x${en.nOpt}` : '') + ` best@${dB.op} ${(Date.now() - t0) / 1000}s`);
  }
  return { rows, erows };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.length > 3) {
  const [tag, ...specs] = process.argv.slice(2), refs = memmodelRefs(), R = [], ER = [], V = [];
  for (const s of specs) {
    const { rows, erows } = runGraph(load(s), refs, V);
    R.push(...rows); ER.push(...erows);
    for (const [nm, x] of [['results', R], ['edges', ER], ['validation', V]]) writeFileSync(`${HERE}${nm}_${tag}.csv`, csv(x));
    const bad = V.filter(x => !x.ok); if (bad.length) throw new Error('validation failed: ' + JSON.stringify(bad));
  }
}
