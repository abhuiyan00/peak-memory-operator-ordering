// Graph core, ported line by line from src/core.hpp and src/experiments.hpp: random numbers, generators, memory
// simulator, heuristics, lower bound. A graph id from the pilot rebuilds the identical graph here; test/port.test.mjs
// checks every seed and graph hash against results/instances.csv and every heuristic peak against baselines.csv.

const M64 = (1n << 64n) - 1n;

// splitmix64 (Rng in core.hpp). BigInt keeps the 64-bit arithmetic exact; only graph generation uses it.
export class Rng64 {
  constructor(seed) { this.s = BigInt.asUintN(64, BigInt(seed)); }
  next() {
    this.s = (this.s + 0x9E3779B97F4A7C15n) & M64;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M64;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M64;
    return z ^ (z >> 31n);
  }
  below(k) { return Number(((this.next() >> 32n) * BigInt(k)) >> 32n); }  // uniform in [0, k)
  real() { return Number(this.next() >> 11n) / 9007199254740992; }        // [0, 1)
}
export const hashMix = (a, b) => new Rng64(a ^ ((b + 0x9E3779B97F4A7C15n + ((a << 6n) & M64) + (a >> 2n)) & M64)).next();
export function hashStr(s) {  // FNV-1a over the UTF-8 bytes
  let h = 1469598103934665603n;
  for (const c of new TextEncoder().encode(s)) h = ((h ^ BigInt(c)) * 1099511628211n) & M64;
  return h;
}
export const instanceSeed = (id, master = 1n) => hashMix(BigInt(master), hashStr(id));

// Fast generator for the searches (they need speed, not parity with C++ streams).
export function fastRng(seed) {
  let a = seed >>> 0 || 1, b = 0x9E3779B9, c = 0x243F6A88, d = 0xB7E15162;
  const next = () => {  // sfc32
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return { real: next, below: k => Math.floor(next() * k) };
}

// ---------------------------------------------------------------- graph
// Ops are numbered in creation order and every input has a smaller id, so 0..n-1 is a legal order ("stock").
export class Graph {
  constructor() { this.n = 0; this.name = []; this.size = []; this.pred = []; this.succ = []; }
  add(nm, sz, preds) {
    const ps = [...new Set(preds)].sort((x, y) => x - y);
    const v = this.n++;
    for (const u of ps) { if (!(u >= 0 && u < v)) throw new Error('bad edge ' + u + ' -> ' + v); this.succ[u].push(v); }
    this.name.push(nm); this.size.push(sz); this.pred.push(ps); this.succ.push([]);
    return v;
  }
  edges() { return this.pred.reduce((a, p) => a + p.length, 0); }
  hash() {
    let h = hashMix(0x51EDn, BigInt(this.n));
    for (let v = 0; v < this.n; v++) {
      h = hashMix(h, BigInt(this.size[v]));
      for (const u of this.pred[v]) h = hashMix(h, (BigInt(u) * 1000003n + BigInt(v)) & M64);
    }
    return h;
  }
}

export function toy(sizes = [4, 8, 1, 6, 2, 5, 1, 3]) {
  const g = new Graph();
  const inn = g.add('In', sizes[0], []);
  const a1 = g.add('A1', sizes[1], [inn]), a2 = g.add('A2', sizes[2], [a1]);
  const b1 = g.add('B1', sizes[3], [inn]), b2 = g.add('B2', sizes[4], [b1]);
  const c1 = g.add('C1', sizes[5], [inn]), c2 = g.add('C2', sizes[6], [c1]);
  g.add('Mix', sizes[7], [a2, b2, c2]);
  return g;
}

// ---------------------------------------------------------------- generators (same random calls in the same order as C++)
export const DISTS = ['uniform', 'skewed', 'shapes'];
function drawSize(r, d, frac) {
  if (d === 'uniform') return 1 + r.below(9);
  if (d === 'skewed') return 1 << r.below(7);
  const stage = Math.min(3, Math.trunc(frac * 4));
  return (64 >> (2 * stage)) * (1 << stage) * (1 + r.below(2));
}
const opName = v => 'v' + v;

function genChain(n, d, r) {
  const g = new Graph();
  for (let i = 0; i < n; i++) g.add(opName(i), drawSize(r, d, i / n), i ? [i - 1] : []);
  return g;
}
function genPumpkin(n, branches, d, r) {
  const g = new Graph();
  g.add(opName(0), drawSize(r, d, 0), []);
  const ends = [];
  for (let b = 0; b < branches; b++) {
    const len = Math.floor((n - 2) / branches) + (b < (n - 2) % branches ? 1 : 0);
    let prev = 0;
    for (let i = 0; i < len; i++) prev = g.add(opName(g.n), drawSize(r, d, (i + 1) / (len + 1)), [prev]);
    ends.push(prev);
  }
  g.add(opName(g.n), drawSize(r, d, 1), ends);
  return g;
}
function genLayered(n, width, d, r) {
  const g = new Graph();
  g.add(opName(0), drawSize(r, d, 0), []);
  let prev = [0], prev2 = [];
  while (g.n < n - 1) {
    const w = Math.min(width, n - 1 - g.n), ps = Array.from({ length: w }, () => []), used = new Array(prev.length).fill(0);
    for (let i = 0; i < w; i++) {
      const k = Math.min(prev.length, 1 + r.below(2));
      while (ps[i].length < k) { const j = r.below(prev.length); if (!ps[i].includes(prev[j])) { ps[i].push(prev[j]); used[j] = 1; } }
      if (prev2.length && r.real() < 0.3) ps[i].push(prev2[r.below(prev2.length)]);
    }
    for (let j = 0; j < prev.length; j++) if (!used[j]) ps[r.below(w)].push(prev[j]);
    const cur = [];
    for (let i = 0; i < w; i++) cur.push(g.add(opName(g.n), drawSize(r, d, g.n / n), ps[i]));
    prev2 = prev; prev = cur;
  }
  g.add(opName(g.n), drawSize(r, d, 1), prev);
  return g;
}
function genRandwire(n, d, r) {  // Watts-Strogatz ring, k = 4, p = 0.75
  const m = n - 2, adj = Array.from({ length: m }, () => new Uint8Array(m));
  for (let j = 1; j <= 2; j++)
    for (let a = 0; a < m; a++) {
      let b = (a + j) % m;
      if (r.real() < 0.75) for (let t = 0; t < 20; t++) { const c = r.below(m); if (c !== a && !adj[a][c]) { b = c; break; } }
      adj[a][b] = adj[b][a] = 1;
    }
  const g = new Graph();
  g.add(opName(0), drawSize(r, d, 0), []);
  const open = [];
  for (let i = 0; i < m; i++) {
    const ps = []; let hasSucc = false;
    for (let j = 0; j < m; j++) { if (!adj[i][j]) continue; if (j < i) ps.push(j + 1); else hasSucc = true; }
    if (!ps.length) ps.push(0);
    const v = g.add(opName(g.n), drawSize(r, d, (i + 1) / n), ps);
    if (!hasSucc) open.push(v);
  }
  g.add(opName(g.n), drawSize(r, d, 1), open);
  return g;
}
function genCells(n, cell, joint, d, r) {
  const g = new Graph();
  g.add(opName(0), drawSize(r, d, 0), []);
  let prev = [0], left = n - 2;
  while (left > 0) {
    let m = Math.min(cell, left);
    if (left - m > 0 && left - m < joint + 1) m = left;
    const ps = Array.from({ length: m }, () => []), prevUsed = new Array(prev.length).fill(0), inner = new Array(m).fill(0);
    for (let i = 0; i < m; i++) {
      const pool = prev.length + i, k = Math.min(pool, 1 + r.below(2)), pick = [];
      while (pick.length < k) { const j = r.below(pool); if (!pick.includes(j)) pick.push(j); }
      for (const j of pick) {
        if (j < prev.length) { ps[i].push(prev[j]); prevUsed[j] = 1; } else { ps[i].push(-(j - prev.length) - 1); inner[j - prev.length] = 1; }
      }
    }
    for (let j = 0; j < prev.length; j++) if (!prevUsed[j]) ps[r.below(m)].push(prev[j]);
    const ids = [], outs = [];
    for (let i = 0; i < m; i++) { const p = ps[i].map(x => x < 0 ? ids[-x - 1] : x); ids.push(g.add(opName(g.n), drawSize(r, d, g.n / n), p)); }
    for (let i = 0; i < m; i++) if (!inner[i]) outs.push(ids[i]);
    left -= m;
    if (left === 0) { prev = outs; break; }
    const jn = Math.min(joint, outs.length), jp = Array.from({ length: jn }, () => []);
    for (let o = 0; o < outs.length; o++) jp[o < jn ? o : r.below(jn)].push(outs[o]);
    prev = [];
    for (let j = 0; j < jn; j++) prev.push(g.add(opName(g.n), drawSize(r, d, g.n / n), jp[j]));
    left -= jn;
  }
  g.add(opName(g.n), drawSize(r, d, 1), prev);
  return g;
}
export const FAMILIES = ['chain', 'pumpkin', 'layered', 'randwire', 'cells1', 'cells3'];
export function makeGraph(family, n, dist, r) {
  if (family === 'chain') return genChain(n, dist, r);
  if (family === 'pumpkin') return genPumpkin(n, 4, dist, r);
  if (family === 'layered') return genLayered(n, 4, dist, r);
  if (family === 'randwire') return genRandwire(n, dist, r);
  if (family === 'cells1') return genCells(n, 8, 1, dist, r);
  if (family === 'cells3') return genCells(n, 8, 3, dist, r);
  throw new Error('unknown family ' + family);
}
export const graphFromId = id => {  // e.g. "randwire-n50-skewed-t03"
  const m = /^(\w+)-n(\d+)-(\w+)-[tu]\d\d$/.exec(id);
  if (!m) throw new Error('not a pilot graph id: ' + id);
  return makeGraph(m[1], Number(m[2]), m[3], new Rng64(instanceSeed(id)));
};

// ---------------------------------------------------------------- memory simulator
export function isLegal(g, order) {
  if (order.length !== g.n) return false;
  const done = new Uint8Array(g.n);
  for (const v of order) { if (v < 0 || v >= g.n || done[v]) return false; for (const u of g.pred[v]) if (!done[u]) return false; done[v] = 1; }
  return true;
}
// profile[t] = memory while step t runs = tensors still needed + the new output; inputs are freed after their last
// consumer; graph outputs are never freed. Throws on an illegal order (it would otherwise return a believable number).
export function simulate(g, order, profile) {
  const left = new Int32Array(g.n), done = new Uint8Array(g.n);
  for (let v = 0; v < g.n; v++) left[v] = g.succ[v].length;
  let cur = 0, peak = 0;
  for (let t = 0; t < order.length; t++) {
    const v = order[t];
    if (done[v]) throw new Error('op twice');
    cur += g.size[v];
    if (cur > peak) peak = cur;
    if (profile) profile[t] = cur;
    for (const u of g.pred[v]) { if (!done[u]) throw new Error('illegal order'); if (--left[u] === 0) cur -= g.size[u]; }
    done[v] = 1;
  }
  return peak;
}
export const profileOf = (g, order) => { const p = new Array(order.length); simulate(g, order, p); return p; };
// What sits on the counter during each step: [[op, size, isNew]] (for the stacked memory chart).
export function counterOf(g, order) {
  const left = g.succ.map(s => s.length), live = new Set(), out = [];
  for (const v of order) {
    out.push([...[...live].map(u => [u, g.size[u], false]), [v, g.size[v], true]]);
    live.add(v);
    for (const u of g.pred[v]) if (--left[u] === 0) live.delete(u);
  }
  return out;
}
export function enumerateOrders(g, limit = 100000) {
  const out = [], order = [], missing = g.pred.map(p => p.length), done = new Uint8Array(g.n);
  (function rec() {
    if (out.length >= limit) return;
    if (order.length === g.n) { out.push(order.slice()); return; }
    for (let v = 0; v < g.n; v++) {
      if (done[v] || missing[v]) continue;
      done[v] = 1; order.push(v); for (const w of g.succ[v]) missing[w]--;
      rec();
      for (const w of g.succ[v]) missing[w]++; done[v] = 0; order.pop();
    }
  })();
  return out;
}

// ---------------------------------------------------------------- decoder and heuristics
export function decodeKeys(g, key) {  // run the ready op with the highest key; ties go to the lower id
  const missing = new Int32Array(g.n), ready = [], order = [];
  for (let v = 0; v < g.n; v++) { missing[v] = g.pred[v].length; if (!missing[v]) ready.push(v); }
  while (ready.length) {
    let bi = 0;
    for (let i = 1; i < ready.length; i++) { const a = key[ready[i]], b = key[ready[bi]]; if (a > b || (a === b && ready[i] < ready[bi])) bi = i; }
    const v = ready[bi]; ready[bi] = ready[ready.length - 1]; ready.pop(); order.push(v);
    for (const w of g.succ[v]) if (--missing[w] === 0) ready.push(w);
  }
  return order;
}
export const encode = (g, order) => { const k = new Array(g.n); order.forEach((v, t) => { k[v] = 1 - (t + 1) / (g.n + 1); }); return k; };
export const randomOrder = (g, r) => { const k = new Array(g.n); for (let i = 0; i < g.n; i++) k[i] = r.real(); return decodeKeys(g, k); };

export const orderStock = g => Array.from({ length: g.n }, (_, v) => v);
export function orderBfs(g) {
  const missing = g.pred.map(p => p.length), order = [];
  for (let v = 0; v < g.n; v++) if (!missing[v]) order.push(v);
  for (let h = 0; h < order.length; h++) for (const w of g.succ[order[h]]) if (--missing[w] === 0) order.push(w);
  return order;
}
export function orderDfsRpo(g) {
  const seen = new Uint8Array(g.n), post = [];
  const dfs = v => { seen[v] = 1; for (const w of g.succ[v]) if (!seen[w]) dfs(w); post.push(v); };
  for (let v = 0; v < g.n; v++) if (!g.pred[v].length && !seen[v]) dfs(v);
  return post.reverse();
}
export function orderPostSinks(g) {
  const seen = new Uint8Array(g.n), post = [];
  const dfs = v => { seen[v] = 1; for (const u of g.pred[v]) if (!seen[u]) dfs(u); post.push(v); };
  for (let v = 0; v < g.n; v++) if (!g.succ[v].length && !seen[v]) dfs(v);
  return post;
}
// delta: run the ready op that grows memory least (Inductor LPMF / XLA list scheduler); otherwise smallest output first.
export function orderGreedy(g, delta, tieRng) {
  const missing = g.pred.map(p => p.length), left = g.succ.map(s => s.length), order = [];
  let ready = [];
  for (let v = 0; v < g.n; v++) if (!missing[v]) ready.push(v);
  const score = v => { let s = g.size[v]; if (delta) for (const u of g.pred[v]) if (left[u] === 1) s -= g.size[u]; return s; };
  while (ready.length) {
    ready.sort((x, y) => x - y);
    let tied = [], bs = Infinity, bz = Infinity;
    for (let i = 0; i < ready.length; i++) {
      const s = score(ready[i]), z = tieRng ? 0 : g.size[ready[i]];
      if (s < bs || (s === bs && z < bz)) { bs = s; bz = z; tied = [i]; } else if (s === bs && z === bz) tied.push(i);
    }
    const bi = tieRng ? tied[tieRng.below(tied.length)] : tied[0], v = ready[bi];
    ready.splice(bi, 1); order.push(v);
    for (const u of g.pred[v]) left[u]--;
    for (const w of g.succ[v]) if (--missing[w] === 0) ready.push(w);
  }
  return order;
}
export const HEURISTICS = [
  ['stock', 'creation order', orderStock], ['bfs', 'layer by layer', orderBfs], ['dfs_rpo', 'depth first', orderDfsRpo],
  ['post_sinks', 'post-order from the outputs', orderPostSinks], ['greedy_delta', 'grow memory least', g => orderGreedy(g, true)],
  ['greedy_small', 'smallest output first', g => orderGreedy(g, false)],
];
// Peaks of every heuristic plus best-of (all but greedy_small: the production-style reference) and its order.
export function heuristics(g) {
  const out = HEURISTICS.map(([id, label, f]) => { const order = f(g); return { id, label, order, peak: simulate(g, order) }; });
  let ref = null;
  out.forEach((h, i) => { if (i !== 5 && (!ref || h.peak < ref.peak)) ref = h; });
  return { list: out, ref };
}
export function lowerBound(g) {
  let lb = 0, outs = 0;
  for (let v = 0; v < g.n; v++) {
    let s = g.size[v];
    for (const u of g.pred[v]) s += g.size[u];
    lb = Math.max(lb, s);
    if (!g.succ[v].length) outs += g.size[v];
  }
  return Math.max(lb, outs);
}
// Longest path from a source (depth), used for layouts.
export function depths(g) {
  const d = new Int32Array(g.n);
  for (let v = 0; v < g.n; v++) for (const u of g.pred[v]) d[v] = Math.max(d[v], d[u] + 1);
  return d;
}
