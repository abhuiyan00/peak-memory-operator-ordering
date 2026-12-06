// Memory-model variants on top of the thesis engine (read-only import).
// A: thesis model. B: in-place. C: zero-copy concat. D: chain fusion (graph rewrite). E: arena (greedy-by-size first-fit).
// Usage: node memmodel.mjs <out.csv> <regions.csv> <graph> [<graph> ...]   graph = file:<name>.txt | pilot id
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const PROJECT = fileURLToPath(new URL('../../../', import.meta.url)).replace(/[\\/]$/, '');
const G = await import(pathToFileURL(PROJECT + '/lab/src/core/graph.js'));
const X = await import(pathToFileURL(PROJECT + '/lab/src/core/exact.js'));

// ---------------------------------------------------------------- graphs and op kinds
export function loadText(file) {
  const g = new G.Graph(), id = new Map();
  for (const line of readFileSync(`${PROJECT}/graphs/${file}`, 'utf8').split('\n')) {
    const t = line.trim().split(/\s+/);
    if (!t[0] || t[0].startsWith('#')) continue;
    id.set(t[0], g.add(t[0], Number(t[1]), t.slice(2).map(x => { if (!id.has(x)) throw new Error('unknown ' + x); return id.get(x); })));
  }
  return g;
}
// Real graphs: in-place = elementwise ops left in the files (DARTS *_sum, RandWire convK_output (sum of node outputs),
// softmax). Convs, pools, fc, concat, global_pool are not. ReLU/BN are already folded into the conv ops by make.mjs.
const IP_RE = /(_sum$|^conv\d_output$|^softmax$|_add$)/, CONCAT_RE = /concat/;
export function kinds(g, real) {
  const ip = new Uint8Array(g.n), cat = new Uint8Array(g.n);
  if (real) for (let v = 0; v < g.n; v++) { ip[v] = IP_RE.test(g.name[v]) ? 1 : 0; cat[v] = CONCAT_RE.test(g.name[v]) ? 1 : 0; }
  else {  // synthetic: 30 % of single-input ops are in-place-able (seeded by graph hash); no concats
    const r = G.fastRng(Number(BigInt.asUintN(32, g.hash())));
    for (let v = 0; v < g.n; v++) { const x = r.real(); ip[v] = g.pred[v].length === 1 && x < 0.3 ? 1 : 0; }
  }
  return { ip, cat };
}
function region(name, file, v, n) {
  if (!file) return 'Q' + (1 + Math.min(3, Math.floor(4 * v / n)));  // synthetic: quartile of creation order
  if (file.startsWith('googlenet')) {
    if (/^(input|conv1|pool1|conv2_reduce|conv2|pool2)$/.test(name)) return 'stem';
    const m = /^(\d[a-e])_/.exec(name); if (m) return 'inc' + m[1];
    if (/^pool[34]$/.test(name)) return 'trans_' + name;
    return 'head';
  }
  if (file.startsWith('darts')) {
    if (/^(input|stem)/.test(name)) return 'stem';
    const m = /^c(\d+)_/.exec(name); if (m) return 'cell' + m[1].padStart(2, '0') + ([4, 9].includes(+m[1]) ? 'R' : '');
    return 'head';
  }
  if (/^(input|conv1|conv2)$/.test(name)) return 'stem';
  const m = /^(conv[345])_/.exec(name); if (m) return 'stage_' + m[1];
  return 'head';
}

// ---------------------------------------------------------------- D: chain fusion as a graph rewrite
// u -> v contracts iff succ(u) = [v], pred(v) = [u] and u is not a source (the input image must exist).
// keep(u, v) restricts which edges may fuse (e.g. stem only). New node = chain, numbered by its tail (stays topological).
export function fuse(g, k, keep = () => true) {
  const next = new Int32Array(g.n).fill(-1), hasPrev = new Uint8Array(g.n);
  for (let u = 0; u < g.n; u++) {
    const v = g.succ[u][0];
    if (g.succ[u].length === 1 && g.pred[v].length === 1 && g.pred[u].length > 0 && keep(u, v)) { next[u] = v; hasPrev[v] = 1; }
  }
  const chains = [];
  for (let u = 0; u < g.n; u++) if (!hasPrev[u]) { const c = [u]; while (next[c[c.length - 1]] >= 0) c.push(next[c[c.length - 1]]); chains.push(c); }
  chains.sort((a, b) => a[a.length - 1] - b[b.length - 1]);
  const of = new Int32Array(g.n), h = new G.Graph(), ip = [], cat = [], members = [];
  chains.forEach((c, i) => { for (const u of c) of[u] = i; });
  for (const c of chains) {
    const tail = c[c.length - 1];
    h.add(c.length > 1 ? g.name[c[0]] + '..' + g.name[tail] : g.name[tail], g.size[tail], g.pred[c[0]].map(u => of[u]));
    ip.push(c.every(u => k.ip[u]) ? 1 : 0); cat.push(c.length === 1 ? k.cat[tail] : 0); members.push(c);
  }
  return { g: h, k: { ip: Uint8Array.from(ip), cat: Uint8Array.from(cat) }, members };
}

// ---------------------------------------------------------------- buffer model (B, C) with costs that depend only on the done set
// IPLOOSE=1: sensitivity run, in-place into the largest dying input even if the output is bigger (realloc semantics)
const LOOSE = process.env.IPLOOSE === '1';
const W_ = n => Math.max(1, Math.ceil(n / 32));
const setBit = (m, i) => { m[i >> 5] |= 1 << (i & 31); };
const hasBit = (m, i) => (m[i >> 5] >>> (i & 31)) & 1;
export function model(g, k, useIP, useCat) {
  const n = g.n, W = W_(n), buf = new Int32Array(n).fill(-1), bsize = [], bmem = [];
  if (useCat) for (let c = 0; c < n; c++) {
    if (!k.cat[c]) continue;
    // slices: non-source, non-concat inputs not already in another concat group
    const sl = g.pred[c].filter(u => g.pred[u].length > 0 && !k.cat[u] && buf[u] < 0);
    if (!sl.length) continue;
    const b = bsize.length;
    bsize.push(Math.max(g.size[c], sl.reduce((a, u) => a + g.size[u], 0))); bmem.push([c, ...sl]);
    buf[c] = b; for (const u of sl) buf[u] = b;
  }
  for (let v = 0; v < n; v++) if (buf[v] < 0) { buf[v] = bsize.length; bsize.push(g.size[v]); bmem.push([v]); }
  const B = bsize.length, need = [], mem = [], pinned = new Uint8Array(B);
  for (let b = 0; b < B; b++) {
    const nm = new Uint32Array(W), mm = new Uint32Array(W);
    for (const v of bmem[b]) { setBit(mm, v); setBit(nm, v); for (const w of g.succ[v]) setBit(nm, w); if (!g.succ[v].length) pinned[b] = 1; }
    need.push(nm); mem.push(mm);
  }
  const cand = [], single = new Uint8Array(n);
  for (let v = 0; v < n; v++) { cand.push([...new Set([buf[v], ...g.pred[v].map(u => buf[u])])]); single[v] = bmem[buf[v]].length === 1 ? 1 : 0; }
  return { g, n, W, buf, bsize, bmem, need, mem, pinned, cand, single, ip: useIP ? k.ip : new Uint8Array(n) };
}
// One step: m = done mask before v (not modified). Returns [during, after, inplaceInto(-1|buffer)].
function step(M, m, live, v) {
  const b = M.buf[v], mm = M.mem[b];
  let alloc = M.bsize[b];
  for (let w = 0; w < M.W; w++) if (mm[w] & m[w]) { alloc = 0; break; }
  let freed = 0, into = -1;
  for (const c of M.cand[v]) {
    if (M.pinned[c]) continue;
    const nd = M.need[c];
    let ok = true;
    for (let w = 0; w < M.W && ok; w++) { let x = nd[w] & ~m[w]; if ((v >> 5) === w) x &= ~(1 << (v & 31)); if (x) ok = false; }
    if (ok) { freed += M.bsize[c]; if (c !== b && (LOOSE ? (into < 0 || M.bsize[c] > M.bsize[into]) : M.bsize[c] >= alloc && (into < 0 || M.bsize[c] < M.bsize[into]))) into = c; }  // in-place: output must fit in a dying input buffer (best fit)
  }
  const ipOn = M.ip[v] && M.single[v] && alloc > 0 && into >= 0;
  return [ipOn ? live + Math.max(0, alloc - M.bsize[into]) : live + alloc, live + alloc - freed, ipOn ? into : -1];
}
export function sim(M, order, withArena = false) {
  const m = new Uint32Array(M.W), prof = new Array(order.length);
  let live = 0, peak = 0, ipFired = 0;
  const start = new Int32Array(M.bsize.length).fill(-1), end = new Int32Array(M.bsize.length).fill(order.length - 1), parent = M.bsize.map((_, i) => i);
  const findp = x => parent[x] === x ? x : (parent[x] = findp(parent[x]));
  order.forEach((v, t) => {
    for (const u of M.g.pred[v]) if (!hasBit(m, u)) throw new Error('illegal order');
    const [d, a, into] = step(M, m, live, v);
    prof[t] = d; if (d > peak) peak = d;
    if (start[M.buf[v]] < 0) start[M.buf[v]] = t;
    if (into >= 0) { ipFired++; parent[findp(M.buf[v])] = findp(into); }
    setBit(m, v);
    for (const c of M.cand[v]) if (!M.pinned[c] && end[c] === order.length - 1) {  // record the step a buffer is freed
      let ok = true; for (let w = 0; w < M.W; w++) if (M.need[c][w] & ~m[w]) { ok = false; break; }
      if (ok) end[c] = t;
    }
    live = a;
  });
  const r = { peak, prof, ipFired };
  if (withArena) {  // E: blocks = buffers, in-place pairs merged (size max, lifetime union); greedy by size, first fit
    const blk = new Map();
    for (let b = 0; b < M.bsize.length; b++) {
      const p = findp(b), x = blk.get(p) || { s: 0, a: Infinity, e: -1 };
      x.s = Math.max(x.s, M.bsize[b]); x.a = Math.min(x.a, start[b]); x.e = Math.max(x.e, end[b]); blk.set(p, x);
    }
    const bl = [...blk.values()].sort((x, y) => y.s - x.s || (y.e - y.a) - (x.e - x.a)), placed = [];
    let arena = 0, blockPeak = 0;
    for (const x of bl) {
      const ov = placed.filter(y => y.a <= x.e && x.a <= y.e).sort((p, q) => p.off - q.off);
      let off = 0;
      for (const y of ov) { if (off + x.s <= y.off) break; off = Math.max(off, y.off + y.s); }
      x.off = off; placed.push(x); arena = Math.max(arena, off + x.s);
    }
    for (let t = 0; t < order.length; t++) { let s = 0; for (const x of bl) if (x.a <= t && t <= x.e) s += x.s; blockPeak = Math.max(blockPeak, s); }
    if (arena < blockPeak || blockPeak < peak) throw new Error(`arena check failed ${arena} ${blockPeak} ${peak}`);
    r.arena = arena; r.blockPeak = blockPeak;
  }
  return r;
}

// ---------------------------------------------------------------- exact DP over done sets (same scheme as exact.js IdealDP)
function dp(M, ub, cap) {
  const g = M.g, W = M.W, cuts = X.forcedCuts(g), order = [];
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
          if (hasBit(s.m, v)) continue;
          let ok = true; for (const u of g.pred[v]) if (!hasBit(s.m, u)) { ok = false; break; }
          if (!ok) continue;
          const [d, a] = step(M, s.m, s.live, v);
          if (d > ub) continue;
          const m = s.m.slice(); setBit(m, v);
          let key = ''; for (let w = 0; w < W; w++) key += String.fromCharCode(m[w] & 0xffff, m[w] >>> 16);
          const best = Math.max(s.best, d), j = idx.get(key);
          if (j === undefined) { idx.set(key, next.length); next.push({ m, live: a, best, parent: si, op: v }); if (++states > cap) return null; }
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

// ---------------------------------------------------------------- heuristics + local search (random legal insertion)
// objective(o) returns an array compared lexicographically; a move is kept if it is not worse.
const cmpArr = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
const leximax = M => o => sim(M, o).prof.slice().sort((x, y) => y - x);  // peak first, then the next highest steps
const arenaObj = M => o => { const s = sim(M, o, true); return [s.arena, s.peak]; };
function localSearch(M, start, iters, seed, obj) {
  const g = M.g, r = G.fastRng(seed), n = g.n;
  let cur = start.slice(), cs = obj(cur);
  for (let it = 0; it < iters; it++) {
    const i = r.below(n), v = cur[i], pos = new Int32Array(n);
    cur.forEach((x, t) => { pos[x] = t; });
    let lo = 0, hi = n - 1;
    for (const u of g.pred[v]) lo = Math.max(lo, pos[u] + 1);
    for (const w of g.succ[v]) hi = Math.min(hi, pos[w] - 1);
    if (lo > i) lo = i; if (hi < i) hi = i;  // range in the array without v
    const j = lo + r.below(hi - lo + 1);
    if (j === i) continue;
    const o = cur.slice(); o.splice(i, 1); o.splice(j, 0, v);
    const s = obj(o);
    if (cmpArr(s, cs) <= 0) { cur = o; cs = s; }
  }
  return { peak: sim(M, cur).peak, order: cur };
}
export function bestOrder(M, cap, lsIters) {
  const hs = G.HEURISTICS.map(([id, , f]) => { const o = f(M.g); return { id, o, p: sim(M, o).peak }; });
  let h = hs.reduce((a, b) => (b.p < a.p ? b : a));
  // no DP (n100): local search from every heuristic start, keep the best; with DP: one start just to get a tight ub
  const starts = cap > 0 ? [h] : hs, lss = starts.map((x, i) => localSearch(M, x.o, lsIters, 12345 + i, leximax(M)));
  const ls = lss.reduce((a, b) => (b.peak < a.peak ? b : a));
  let res = ls.peak < h.p ? { peak: ls.peak, order: ls.order, how: 'ls' } : { peak: h.p, order: h.o, how: 'heur:' + h.id };
  const t0 = Date.now(), d = cap > 0 ? dp(M, res.peak, cap) : null;
  if (d && d.opt !== Infinity) {
    const check = sim(M, d.order).peak;
    if (check !== d.opt) throw new Error(`DP/sim mismatch ${d.opt} ${check}`);
    res = { peak: d.opt, order: d.order, how: 'dp-exact', states: d.states };
  } else if (d && d.opt === Infinity) throw new Error('DP found nothing under a feasible ub');
  res.dpMs = Date.now() - t0;
  const pol = localSearch(M, res.order, lsIters, 777, leximax(M));  // polish: same peak, lowest other steps (canonical lean order)
  if (pol.peak !== res.peak) throw new Error('polish changed the peak');
  res.order = pol.order;
  return res;
}

// ---------------------------------------------------------------- experiment driver
export const VARIANTS = [  // [name, inplace, concat, fusion]
  ['A', 0, 0, 0], ['A+B', 1, 0, 0], ['A+C', 0, 1, 0], ['A+D', 0, 0, 1], ['A+B+C', 1, 1, 0], ['A+B+C+D', 1, 1, 1], ['A+Dstem', 0, 0, 2], ['A+Dpool', 0, 0, 3],  // Dstem: fuse stem chains only; Dpool: fuse only producer->pool (epilogue)
];
function runGraph(spec, cap, lsIters) {
  const real = spec.startsWith('file:'), file = real ? spec.slice(5) : null;
  const g0 = real ? loadText(file) : G.graphFromId(spec), k0 = kinds(g0, real), group = real ? file.replace('.txt', '') : spec.replace(/-t\d\d$/, '');
  const rows = [], regs = [];
  for (const [vn, ip, cat, fu] of VARIANTS) {
    if (fu >= 2 && !real) continue;
    let g = g0, k = k0;
    if (fu) {
      const keep = fu === 2 ? (u, v) => region(g0.name[u], file, u, g0.n) === 'stem' && region(g0.name[v], file, v, g0.n) === 'stem'
        : fu === 3 ? (u, v) => /pool/.test(g0.name[v]) : undefined;
      const F = fuse(g0, k0, keep); g = F.g; k = F.k;
    }
    const M = model(g, k, ip, cat), stock = G.orderStock(g), t0 = Date.now();
    if (vn === 'A' && sim(M, stock).peak !== G.simulate(g, stock)) throw new Error('baseline mismatch vs project simulate');
    const sS = sim(M, stock, true), best = bestOrder(M, cap, lsIters), sB = sim(M, best.order, true);
    const regOf = v => region(g.name[v].split('..').pop(), file, v, g.n);  // fused: tail op's name (real) / quartile of fused ids (synthetic)
    const aLS = localSearch(M, best.order, Number(process.env.ALS || 1000), 99, arenaObj(M)), sA = sim(M, aLS.order, true);  // E: order chosen for the arena
    const loc = (o, s) => {
      const t = s.prof.indexOf(s.peak), near = s.prof.filter(x => x >= 0.95 * s.peak).length;
      return { op: g.name[o[t]], reg: regOf(o[t]), near, nearFrac: near / o.length, t };
    };
    const lS = loc(stock, sS), lB = loc(best.order, sB);
    rows.push({ graph: spec, group, variant: vn, n: g.n, inplaceable: k.ip.reduce((a, b) => a + b, 0) * ip, concat_groups: M.bmem.filter(x => x.length > 1).length,
      stock_peak: sS.peak, best_peak: best.peak, how: best.how, dp_states: best.states || '', stock_arena: sS.arena, best_arena: sB.arena,
      best_arena_ratio: (sB.arena / sB.peak).toFixed(3), arena_opt_arena: sA.arena, arena_opt_peak: sA.peak, arena_opt_ratio: (sA.arena / best.peak).toFixed(3), stock_arena_ratio: (sS.arena / sS.peak).toFixed(3), ip_fired_best: sB.ipFired,
      stock_peak_op: lS.op, stock_peak_region: lS.reg, stock_near5: lS.near, best_peak_op: lB.op, best_peak_region: lB.reg, best_near5: lB.near,
      best_near5_frac: lB.nearFrac.toFixed(3), sec: ((Date.now() - t0) / 1000).toFixed(1) });
    for (const [ot, o, s] of [['stock', stock, sS], ['best', best.order, sB]]) {
      const mx = new Map();
      o.forEach((v, t) => { const r = regOf(v); mx.set(r, Math.max(mx.get(r) || 0, s.prof[t])); });
      for (const [r, x] of mx) regs.push({ graph: spec, variant: vn, order: ot, region: r, max_step: x, peak: s.peak });
    }
    console.error(`${spec} ${vn} n=${g.n} stock=${sS.peak} best=${best.peak} (${best.how}, ${best.states || 0} st, ${best.dpMs} ms) arena/peak=${(sB.arena / sB.peak).toFixed(3)} arenaLS=${sA.arena}/${sA.peak} peak@${lB.op}[${lB.reg}]`);
  }
  return { rows, regs };
}
const csv = rows => rows.length ? [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(x => String(x).includes(',') ? `"${x}"` : x).join(','))].join('\n') + '\n' : '';

// self-check on the thesis toy: DP equals project exactOpt; zero techniques equals project simulate
{
  const g = G.toy(), M = model(g, kinds(g, false), 0, 0), d = dp(M, Infinity, 1e6), e = X.exactOpt(g);
  if (d.opt !== e.opt) throw new Error(`self-check: my DP ${d.opt} vs exactOpt ${e.opt}`);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.length > 4) {
  const [out, regOut, ...specs] = process.argv.slice(2), cap = Number(process.env.CAP || 1.5e6), ls = Number(process.env.LS || 3000);
  const R = [], RG = [];
  for (const s of specs) { const { rows, regs } = runGraph(s, s.includes('n100') ? Number(process.env.CAP100 || 0) : cap, ls); R.push(...rows); RG.push(...regs); writeFileSync(out, csv(R)); writeFileSync(regOut, csv(RG)); }
}
