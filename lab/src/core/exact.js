// The dynamic program over done sets (src/exact.hpp): exact optimum, exact window re-solve, beam search, plus the
// full map of done sets for drawing. Memory of a step depends only on (done set, op), so the best order is a
// min-bottleneck path through the layered graph of done sets. build() is a generator so long solves can yield to
// the page; run() drains it. test/port.test.mjs checks optimum and state counts against results/instances.csv.

const keyOf = (m, W) => { let s = ''; for (let i = 0; i < W; i++) s += String.fromCharCode(m[i] & 0xffff, m[i] >>> 16); return s; };
const test = (m, i) => (m[i >> 5] >>> (i & 31)) & 1;

export const run = it => { for (;;) { const r = it.next(); if (r.done) return r.value; } };

export class IdealDP {
  // done0: ops finished before the segment; ops: the segment (global ids); ub: steps above ub are not allowed;
  // cap: stop after this many states; beam > 0: keep only the best `beam` done sets per layer (a heuristic, not exact).
  *build(g, done0, ops, ub = Infinity, cap = 2e6, beam = 0, yieldEvery = 20000) {
    this.g = g; this.ops = ops; this.done0 = done0;
    const k = ops.length, W = Math.max(1, Math.ceil(k / 32)), loc = new Int32Array(g.n).fill(-1);
    this.W = W; this.loc = loc;
    ops.forEach((v, i) => { loc[v] = i; });
    const pmask = ops.map(v => {
      const m = new Uint32Array(W);
      for (const u of g.pred[v]) { if (loc[u] >= 0) m[loc[u] >> 5] |= 1 << (loc[u] & 31); else if (!done0[u]) throw new Error('input outside the segment is not done'); }
      return m;
    });
    const isDone = (m, v) => { const l = loc[v]; return l >= 0 ? test(m, l) === 1 : !!done0[v]; };
    let live0 = 0;
    for (let u = 0; u < g.n; u++) {
      if (!done0[u]) continue;
      let needed = g.succ[u].length === 0;
      for (const w of g.succ[u]) needed = needed || !done0[w];
      if (needed) live0 += g.size[u];
    }
    this.layer = [[{ m: new Uint32Array(W), live: live0, best: 0, parent: -1, op: -1 }]];
    this.states = 1; this.steps = 0; this.maxLayer = 1; this.complete = true;
    let work = 0;
    for (let t = 0; t < k; t++) {
      const cur = this.layer[t], next = [], idx = new Map();
      for (let si = 0; si < cur.length; si++) {
        const s = cur[si];
        for (let i = 0; i < k; i++) {
          if (test(s.m, i)) continue;
          const p = pmask[i];
          let ok = true;
          for (let w = 0; w < W; w++) if (p[w] & ~s.m[w]) { ok = false; break; }
          if (!ok) continue;
          this.steps++;
          const v = ops[i], during = s.live + g.size[v];
          if (during > ub) continue;
          let after = during;
          for (const u of g.pred[v]) {
            let last = true;
            for (const w of g.succ[u]) if (w !== v && !isDone(s.m, w)) { last = false; break; }
            if (last) after -= g.size[u];
          }
          const m = s.m.slice(); m[i >> 5] |= 1 << (i & 31);
          const key = keyOf(m, W), best = Math.max(s.best, during), j = idx.get(key);
          if (j === undefined) { idx.set(key, next.length); next.push({ m, live: after, best, parent: si, op: i }); this.states++; }
          else if (best < next[j].best) next[j] = { m, live: after, best, parent: si, op: i };
        }
        if (this.states > cap) { this.complete = false; return; }
        if ((work += k) >= yieldEvery) { work = 0; yield this.states; }
      }
      if (beam > 0 && next.length > beam) {
        next.sort((a, b) => a.best !== b.best ? a.best - b.best : a.live - b.live);  // Array.sort is stable
        next.length = beam;
      }
      this.maxLayer = Math.max(this.maxLayer, next.length);
      this.layer.push(next);
      if (!next.length) return;
    }
  }
  best() { return this.complete && this.layer.length === this.ops.length + 1 && this.layer[this.ops.length].length ? this.layer[this.ops.length][0].best : Infinity; }
  bestOrder() {
    const o = [];
    let si = 0;
    for (let t = this.layer.length - 1; t > 0; t--) { const s = this.layer[t][si]; o.push(this.ops[s.op]); si = s.parent; }
    return o.reverse();
  }
}

// Prefix lengths t such that every legal order runs ops 0..t-1 before all others: the problem splits there.
export function forcedCuts(g) {
  const W = Math.ceil(g.n / 32), anc = Array.from({ length: g.n }, () => new Uint32Array(W)), firstMissing = new Int32Array(g.n);
  for (let v = 0; v < g.n; v++) {
    for (const u of g.pred[v]) { for (let q = 0; q < W; q++) anc[v][q] |= anc[u][q]; anc[v][u >> 5] |= 1 << (u & 31); }
    let f = 0;
    while (f < v && test(anc[v], f)) f++;
    firstMissing[v] = f;
  }
  const cuts = [0], ok = new Uint8Array(g.n + 1);
  let suffixMin = Infinity;
  for (let t = g.n - 1; t >= 1; t--) { suffixMin = Math.min(suffixMin, firstMissing[t]); ok[t] = suffixMin >= t ? 1 : 0; }
  for (let t = 1; t < g.n; t++) if (ok[t]) cuts.push(t);
  cuts.push(g.n);
  return cuts;
}

// Exact minimum peak; ub (e.g. the best heuristic peak) prunes; split at forced cuts.
// Returns { opt, exact, order, states, steps, maxLayer }; opt = Infinity: nothing fits under ub; opt = -1: cap hit.
export function* exactOptIter(g, ub = Infinity, useCuts = true, cap = 2e6) {
  const r = { opt: 0, exact: true, order: [], states: 0, steps: 0, maxLayer: 0 };
  const cuts = useCuts ? forcedCuts(g) : [0, g.n], done = new Uint8Array(g.n);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const ops = [];
    for (let v = cuts[c]; v < cuts[c + 1]; v++) ops.push(v);
    const dp = new IdealDP();
    yield* dp.build(g, done, ops, ub, cap - r.states, 0);
    r.states += dp.states; r.steps += dp.steps; r.maxLayer = Math.max(r.maxLayer, dp.maxLayer);
    if (!dp.complete) return { ...r, exact: false, opt: -1, order: [] };
    if (dp.best() === Infinity) return { ...r, opt: Infinity, order: [] };
    r.opt = Math.max(r.opt, dp.best());
    r.order.push(...dp.bestOrder());
    for (const v of ops) done[v] = 1;
  }
  return r;
}
export const exactOpt = (...a) => run(exactOptIter(...a));

// Re-order positions [lo, hi) optimally with the done sets at both ends fixed; the peak never rises.
// ub: only arrangements whose window steps all stay <= ub (pass window max - 1 to ask for something strictly better).
export function* solveWindowIter(g, order, lo, hi, cap = 200000, ub = Infinity) {
  const done = new Uint8Array(g.n);
  for (let t = 0; t < lo; t++) done[order[t]] = 1;
  const dp = new IdealDP();
  yield* dp.build(g, done, order.slice(lo, hi), ub, cap, 0);
  if (dp.best() === Infinity) return { order, steps: dp.steps };
  const out = order.slice(), best = dp.bestOrder();
  for (let i = 0; i < best.length; i++) out[lo + i] = best[i];
  return { order: out, steps: dp.steps };
}
export const solveWindow = (...a) => run(solveWindowIter(...a));

// The whole map of done sets (every legal order is a path), for drawing. Null if it has more than `cap` dots.
// With ub, only roads with step memory <= ub are kept (and only dots reachable on them).
export function lattice(g, cap = 20000, ub = Infinity) {
  const W = Math.max(1, Math.ceil(g.n / 32)), nodes = [{ m: new Uint32Array(W), t: 0, live: 0 }], edges = [], layers = [[0]];
  const isDone = (m, v) => test(m, v) === 1;
  for (let t = 0; t < g.n; t++) {
    const idx = new Map(), next = [];
    for (const a of layers[t]) {
      const s = nodes[a];
      for (let v = 0; v < g.n; v++) {
        if (isDone(s.m, v) || g.pred[v].some(u => !isDone(s.m, u))) continue;
        const mem = s.live + g.size[v];
        if (mem > ub) continue;
        let after = mem;
        for (const u of g.pred[v]) if (g.succ[u].every(w => w === v || isDone(s.m, w))) after -= g.size[u];
        const m = s.m.slice(); m[v >> 5] |= 1 << (v & 31);
        const key = keyOf(m, W);
        let b = idx.get(key);
        if (b === undefined) {
          if (nodes.length >= cap) return null;
          b = nodes.length; idx.set(key, b); nodes.push({ m, t: t + 1, live: after }); next.push(b);
        }
        edges.push({ from: a, to: b, op: v, mem });
      }
    }
    layers.push(next);
    if (!next.length) break;
  }
  const end = layers[g.n] && layers[g.n][0];
  return { nodes, edges, layers, start: 0, end: end === undefined ? -1 : end, W };
}
// Number of orders whose every step stays <= limit (doubles: exact up to 2^53).
export function countPaths(L, limit = Infinity) {
  const cnt = new Float64Array(L.nodes.length);
  cnt[0] = 1;
  for (const e of L.edges) if (e.mem <= limit) cnt[e.to] += cnt[e.from];  // edges are listed layer by layer
  return L.end < 0 ? 0 : cnt[L.end];
}
// Dots and roads that lie on at least one order staying <= limit.
export function feasible(L, limit) {
  const fw = new Uint8Array(L.nodes.length), bw = new Uint8Array(L.nodes.length);
  fw[0] = 1;
  for (const e of L.edges) if (e.mem <= limit && fw[e.from]) fw[e.to] = 1;
  if (L.end >= 0) bw[L.end] = 1;
  for (let i = L.edges.length - 1; i >= 0; i--) { const e = L.edges[i]; if (e.mem <= limit && bw[e.to]) bw[e.from] = 1; }
  return { node: i => fw[i] && bw[i], edge: e => e.mem <= limit && fw[e.from] && bw[e.to] };
}
// Lowest limit that still connects start and end (= the optimum when the map is complete).
export function bottleneck(L) {
  const best = new Float64Array(L.nodes.length).fill(Infinity);
  best[0] = 0;
  for (const e of L.edges) { const c = Math.max(best[e.from], e.mem); if (c < best[e.to]) best[e.to] = c; }
  return L.end < 0 ? Infinity : best[L.end];
}
// The path of an order on the map: node index per prefix.
export function pathOf(L, g, order) {
  const W = L.W, index = new Map(L.nodes.map((nd, i) => [keyOf(nd.m, W), i])), m = new Uint32Array(W), out = [0];
  for (const v of order) { m[v >> 5] |= 1 << (v & 31); const i = index.get(keyOf(m, W)); if (i === undefined) return null; out.push(i); }
  return out;
}
