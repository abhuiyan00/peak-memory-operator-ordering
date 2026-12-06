// Search methods, ported from src/ea.hpp and src/hybrid.hpp with the same parameters: one evaluation counter
// (unit: one step evaluation; a full order costs n), moves, PPX, PX-peak, the exact window step, random search,
// randomised greedy, restarted local search, BRKGA, the GA skeleton and beam search. GOMEA (E5) is not ported.
// Every method is a generator over a live settings object: it yields after each piece of work, so the page can
// share the main thread and a setting changed mid-run takes effect at a known point (see core/engine.js).
import { simulate, randomOrder, decodeKeys, encode, orderGreedy, orderStock } from './graph.js';
import { IdealDP, solveWindowIter } from './exact.js';

// ---------------------------------------------------------------- fitness and the single counter
// key breaks ties between equal peaks: none (peak), the sorted-descending profile (leximax), the profile sum.
export function cmpFit(a, b) {
  if (a.peak !== b.peak) return a.peak < b.peak ? -1 : 1;
  const x = a.key, y = b.key, n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return x.length === y.length ? 0 : x.length < y.length ? -1 : 1;
}
const NOFIT = { peak: Infinity, key: [] };
export class Eval {
  constructor(g, mode, budget) { this.g = g; this.mode = mode; this.budget = budget; this.steps = 0; this.stepsAtBest = 0; this.best = Infinity; this.bestOrder = null; this.trace = []; }
  done() { return this.steps >= this.budget; }
  charge(s) { this.steps = Math.min(this.budget, this.steps + s); }  // exact sub-solver work (DP transitions)
  ev(order, prof, charged = true) {
    if (this.done()) return NOFIT;
    const n = this.g.n;
    if (charged) { if (this.steps + n > this.budget) { this.steps = this.budget; return NOFIT; } this.steps += n; }
    const p = prof || new Array(n), peak = simulate(this.g, order, p);
    let key = [];
    if (this.mode === 'lexi') key = p.slice().sort((a, b) => b - a);
    else if (this.mode === 'peaksum') key = [p.reduce((a, b) => a + b, 0)];
    if (peak < this.best) { this.best = peak; this.stepsAtBest = this.steps; this.bestOrder = order.slice(); this.trace.push([this.steps, peak]); }
    return { peak, key };
  }
}
const better = (a, b) => cmpFit(a.fit, b.fit) < 0;
const sameOrder = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };

// ---------------------------------------------------------------- moves and crossovers
const hasPred = (g, v, u) => g.pred[v].includes(u);
// Take the op at `from` and insert it at `to`; false (order untouched) if illegal or from == to.
export function moveOp(g, o, from, to) {
  if (from === to) return false;
  const v = o[from];
  if (to > from) { for (let t = from + 1; t <= to; t++) if (hasPred(g, o[t], v)) return false; o.splice(from, 1); o.splice(to, 0, v); }
  else { for (let t = to; t < from; t++) if (hasPred(g, v, o[t])) return false; o.splice(from, 1); o.splice(to, 0, v); }
  return true;
}
export function randomInsertion(g, o, r) {
  for (let t = 0; t < 20; t++) if (moveOp(g, o, r.below(g.n), r.below(g.n))) return true;
  return false;
}
// Precedence-preserving crossover (Bierwirth et al. 1996): coin flip, take that parent's first op not yet taken.
export function ppx(g, a, b, r) {
  const taken = new Uint8Array(g.n), child = [];
  let ia = 0, ib = 0;
  while (child.length < g.n) {
    const useA = r.below(2) === 1, p = useA ? a : b;
    let i = useA ? ia : ib;
    while (taken[p[i]]) i++;
    taken[p[i]] = 1; child.push(p[i]);
    if (useA) ia = i; else ib = i;
  }
  return child;
}
// PX-peak (C2): between done sets both parents pass, take the stretch with the lower maximum (ties: lower sum, then a).
// randomBlocks: choose stretches at random instead (control). Shared done sets are found by counting, not hashing.
export function px2(g, a, pa, b, pb, randomBlocks) {
  const inA = new Uint8Array(g.n), inB = new Uint8Array(g.n), child = [], from = [];
  let diff = 0, lo = 0, blocks = 0, peak = 0;
  const cuts = [0];
  for (let t = 0; t < g.n; t++) {
    const x = a[t], y = b[t];
    diff += inB[x] ? -1 : 1; inA[x] = 1;
    diff += inA[y] ? -1 : 1; inB[y] = 1;
    if (diff !== 0) continue;
    const hi = t + 1;
    let ma = 0, mb = 0, sa = 0, sb = 0;
    for (let i = lo; i < hi; i++) { ma = Math.max(ma, pa[i]); mb = Math.max(mb, pb[i]); sa += pa[i]; sb += pb[i]; }
    const takeA = randomBlocks ? randomBlocks.below(2) === 0 : (ma < mb || (ma === mb && sa <= sb));
    for (let i = lo; i < hi; i++) { child.push((takeA ? a : b)[i]); from.push(takeA ? 'A' : 'B'); }
    peak = Math.max(peak, takeA ? ma : mb); blocks++; lo = hi; cuts.push(hi);
  }
  return { child, blocks, peak, cuts, from };
}

// One exact window step of width k (C3): centred on a peak step (peakWindow) or placed at random (control), solved
// asking for a strictly lower window maximum. DP work is charged; an accepted order is re-evaluated (n more steps).
export function* lnsStep(e, r, ind, k, peakWindow, st) {
  const g = e.g;
  k = Math.min(k, g.n);
  let lo;
  if (peakWindow) {
    const at = [];
    for (let t = 0; t < g.n; t++) if (ind.prof[t] === ind.fit.peak) at.push(t);
    lo = Math.min(Math.max(at[r.below(at.length)] - (k >> 1), 0), g.n - k);
  } else lo = r.below(g.n - k + 1);
  let winMax = 0;
  for (let t = lo; t < lo + k; t++) winMax = Math.max(winMax, ind.prof[t]);
  const res = yield* solveWindowIter(g, ind.order, lo, lo + k, 200000, winMax - 1);
  const steps = Math.max(res.steps, 1);
  e.charge(steps);
  if (st) { st.calls++; st.dpSteps += steps; }
  if (sameOrder(res.order, ind.order)) return false;
  const prof = new Array(g.n), fit = e.ev(res.order, prof);
  if (fit.peak === Infinity) return false;
  ind.order = res.order; ind.prof = prof; ind.fit = fit;
  if (st) st.gains++;
  return true;
}

// ---------------------------------------------------------------- methods
// Each method reads its settings from a plain object `cfg` every time it needs one, so a setting changed while the
// run is in progress takes effect at the next point where the method looks at it (live steering). Settings that
// cannot change mid-run (encoding, population of BRKGA, the score, seeding) restart the run instead; see ALGOS.
const scored = (e, order) => { const prof = new Array(e.g.n); return { order, prof, fit: e.ev(order, prof) }; };

function* randomSearch(e, r) { while (!e.done()) { e.ev(randomOrder(e.g, r)); yield; } }
function* greedyMultistart(e, r) { while (!e.done()) { e.ev(orderGreedy(e.g, true, r)); yield; } }
// Width-limited DP over done sets, widths 1, 2, 4, ...; the DP work is charged before a result is used.
function* beamSearch(e, r, inst) {
  const g = e.g, ops = orderStock(g), none = new Uint8Array(g.n);
  for (let width = 1; !e.done(); width *= 2) {
    const dp = new IdealDP();
    yield* dp.build(g, none, ops, Infinity, 4e6, width);
    const affordable = e.steps + dp.steps + g.n <= e.budget;
    e.charge(dp.steps);
    if (!affordable || !dp.complete) break;
    e.ev(dp.bestOrder());
    yield;
    if (dp.maxLayer < width) break;  // nothing was cut off: this was the exact DP
    if (width > 1 << 28) break;
  }
  if (e.best === Infinity) { e.steps = 0; e.ev(inst.refOrder); e.charge(e.budget); }
}
// Restarted local search; restart after cfg.patience * n proposals without strict improvement (not tuned).
function* localSearch(e, r, inst, cfg) {
  const g = e.g;
  while (!e.done()) {
    let cur = scored(e, randomOrder(g, r));
    if (cur.fit.peak === Infinity) break;
    yield;
    for (let stale = 0; stale < cfg.patience * g.n && !e.done(); stale++) {
      const from = r.below(g.n), to = cfg.move === 'insert' ? r.below(g.n) : from + (r.below(2) ? 1 : -1);
      if (to < 0 || to >= g.n) continue;
      const order = cur.order.slice();
      if (!moveOp(g, order, from, to)) continue;
      const cand = scored(e, order);
      if (cand.fit.peak === Infinity) break;
      const c = cmpFit(cand.fit, cur.fit);
      if (c < 0) stale = -1;
      if (c < 0 || (c === 0 && cfg.accept === 'equal')) cur = cand;
      yield;
    }
  }
}
// C3 without an EA: from the best heuristic order, repeat the window step; when it changes nothing, one random
// insertion that does not worsen the fitness moves the order along the plateau.
function* lnsOnly(e, r, inst, cfg, stats) {
  let cur = scored(e, inst.refOrder.slice());
  const st = { calls: 0, gains: 0, dpSteps: 0 };
  while (!e.done() && cur.fit.peak !== Infinity) {
    if (yield* lnsStep(e, r, cur, cfg.k, cfg.at === 'peak', st)) { yield; continue; }
    const order = cur.order.slice();
    if (!randomInsertion(e.g, order, r)) { e.charge(1); continue; }
    const cand = scored(e, order);
    if (cand.fit.peak !== Infinity && cmpFit(cand.fit, cur.fit) <= 0) cur = cand;
    yield;
  }
  Object.assign(stats, st);
}
// BRKGA (the REGAL encoding): elite 20 %, mutants 15 %, elite-key probability 0.7 by default.
function* brkga(e, r, inst, cfg, stats) {
  const g = e.g, pop = cfg.pop, randomKeys = () => { const k = new Array(g.n); for (let i = 0; i < g.n; i++) k[i] = r.real(); return k; };
  const make = keys => { const x = scored(e, decodeKeys(g, keys)); x.keys = keys; return x; };
  let P = [];
  for (let i = 0; i < pop; i++) { const x = make(cfg.seeded && i === 0 ? encode(g, inst.refOrder) : randomKeys()); if (x.fit.peak === Infinity) break; P.push(x); yield; }
  let gens = 0;
  while (!e.done() && P.length === pop) {
    const elite = Math.max(1, Math.floor(pop * cfg.elite / 100)), mutants = Math.max(1, Math.floor(pop * cfg.mutants / 100));
    P.sort((a, b) => cmpFit(a.fit, b.fit));
    const next = P.slice(0, elite);
    for (let i = elite; i < pop && !e.done(); i++) {
      let k;
      if (i >= pop - mutants) k = randomKeys();
      else {
        const a = P[r.below(elite)], b = P[elite + r.below(pop - elite)];
        k = new Array(g.n);
        for (let v = 0; v < g.n; v++) k[v] = r.real() < cfg.rho ? a.keys[v] : b.keys[v];
      }
      const x = make(k);
      if (x.fit.peak === Infinity) break;
      next.push(x);
      yield;
    }
    for (let i = next.length; i < pop; i++) next.push(P[i]);  // budget ended mid-generation: keep the old ones
    P = next; gens++;
  }
  stats.generations = gens;
}
// The GA skeleton: same sampler, binary tournament, mutation rate and (mu + lambda) truncation for every variant;
// duplicate children are dropped; on ties children outrank parents.
function* ga(e, r, inst, cfg, stats) {
  const g = e.g, keys = cfg.crossover === 'keys';
  let P = [];
  for (let i = 0; i < cfg.pop; i++) {
    const x = scored(e, cfg.seeded && i === 0 ? inst.refOrder.slice() : randomOrder(g, r));
    if (keys) x.keys = encode(g, x.order);
    if (x.fit.peak === Infinity) break;
    P.push(x); yield;
  }
  const tournament = () => { const a = P[r.below(P.length)], b = P[r.below(P.length)]; return better(b, a) ? b : a; };
  let gens = 0, pxChildren = 0, pxGains = 0;
  const lns = { calls: 0, gains: 0, dpSteps: 0 };
  while (!e.done() && P.length) {
    const kids = [];
    let any = false;
    for (let c = 0; c < cfg.pop && !e.done(); c++) {
      const a = tournament(), b = tournament(), x = cfg.crossover;
      let order, xkeys, mutated = r.real() < cfg.pm;
      if (keys) {
        xkeys = new Array(g.n);
        for (let v = 0; v < g.n; v++) xkeys[v] = r.below(2) ? a.keys[v] : b.keys[v];
        if (mutated) xkeys[r.below(g.n)] = r.real();
        order = decodeKeys(g, xkeys);
      } else if (x === 'ppx') order = ppx(g, a.order, b.order, r);
      else if (x === 'copybetter') order = (better(b, a) ? b : a).order.slice();
      else { const px = px2(g, a.order, a.prof, b.order, b.prof, x === 'randblock' ? r : null); pxChildren++; if (px.peak < Math.min(a.fit.peak, b.fit.peak)) pxGains++; order = px.child; }
      if (!keys && mutated) mutated = randomInsertion(g, order, r);
      if (P.some(y => sameOrder(y.order, order)) || kids.some(y => sameOrder(y.order, order))) continue;
      const prof = new Array(g.n), fit = e.ev(order, prof, !(cfg.pxFree && x === 'px' && !mutated));
      if (fit.peak === Infinity) break;
      any = true;
      kids.push({ order, prof, fit, keys: xkeys });
      yield;
    }
    if (!any && !e.done()) {  // only duplicates (e.g. one legal order): score a fresh random order so the run ends
      const y = scored(e, randomOrder(g, r));
      if (keys) y.keys = encode(g, y.order);
      if (y.fit.peak !== Infinity) kids.push(y);
    }
    const all = kids.concat(P);
    all.sort((a, b) => cmpFit(a.fit, b.fit));
    P = all.slice(0, cfg.pop);
    if (cfg.window > 0 && !e.done()) { if ((yield* lnsStep(e, r, P[0], cfg.window, cfg.windowAt === 'peak', lns)) && keys) P[0].keys = encode(g, P[0].order); }
    gens++;
    yield;
  }
  Object.assign(stats, { generations: gens, pxStrictGainShare: pxChildren ? pxGains / pxChildren : undefined, lnsCalls: lns.calls, lnsGains: lns.gains });
}

// ---------------------------------------------------------------- settings, algorithms and the pilot's presets
// One entry per setting: how the lab shows it and whether a change applies to a running run (live) or restarts it.
const WHERE = [['peak', 'on the peak'], ['random', 'at random (control)']];
export const PARAMS = {
  move: { label: 'Move', kind: 'enum', options: [['insert', 'insert a step elsewhere'], ['swap', 'swap neighbours']], live: true, help: 'The local change tried at each proposal.' },
  accept: { label: 'Equal moves', kind: 'enum', options: [['equal', 'accept'], ['strict', 'reject']], live: true, help: 'Whether a move that leaves the score unchanged is taken, which lets the search walk along plateaus.' },
  fitness: { label: 'Score', kind: 'enum', options: [['peak', 'peak only'], ['lexi', 'leximax (whole profile)'], ['peaksum', 'peak, then profile sum']], live: false, help: 'How two orders with the same peak are compared. Leximax compares the sorted memory profile.' },
  patience: { label: 'Restart after', kind: 'int', min: 1, max: 50, step: 1, unit: '× n proposals without gain', live: true, help: 'A restart draws a fresh random order.' },
  pop: { label: 'Population', kind: 'int', min: 4, max: 256, step: 4, live: true, help: 'Orders kept per generation. In the GA it is also the number of children bred per generation.' },
  pm: { label: 'Mutation rate', kind: 'num', min: 0, max: 1, step: 0.05, live: true, help: 'Chance that a child gets one random move after crossover.' },
  crossover: { label: 'Crossover', kind: 'enum', options: [['ppx', 'PPX (precedence-preserving)'], ['px', 'PX-peak (stitch at shared done sets)'], ['copybetter', 'copy the better parent (control)'], ['randblock', 'random stretch at the same cuts (control)'], ['keys', 'uniform on random keys']],
    live: (a, b) => a !== 'keys' && b !== 'keys', help: 'How two parent orders make a child. Switching to or from keys changes the encoding, so it restarts the run.' },
  window: { label: 'Exact window', kind: 'int', min: 0, max: 20, step: 1, unit: 'steps (0 = off)', live: true, help: 'Once per generation, re-solve this many consecutive steps of the best order exactly.' },
  windowAt: { label: 'Window placed', kind: 'enum', options: WHERE, live: true, help: 'Around the most crowded step, or anywhere (the control of C3).' },
  seeded: { label: 'Start from the best heuristic', kind: 'bool', live: false, help: 'Put the best production heuristic order into the first population.' },
  elite: { label: 'Elite', kind: 'int', min: 5, max: 50, step: 5, unit: '% of the population', live: true, help: 'Best orders copied unchanged into the next generation.' },
  mutants: { label: 'Mutants', kind: 'int', min: 5, max: 40, step: 5, unit: '% of the population', live: true, help: 'Fresh random key vectors added each generation.' },
  rho: { label: 'Elite-key probability', kind: 'num', min: 0.5, max: 0.95, step: 0.05, live: true, help: 'Chance that a child inherits each key from its elite parent.' },
  k: { label: 'Window width', kind: 'int', min: 2, max: 20, step: 1, unit: 'steps', live: true, help: 'Consecutive steps re-solved exactly per window step.' },
  at: { label: 'Window placed', kind: 'enum', options: WHERE, live: true, help: 'Around the most crowded step, or anywhere (the control).' },
};
export const ALGOS = {
  random: { label: 'Random search', group: 'Baselines', params: [], defaults: {}, run: randomSearch },
  greedy: { label: 'Randomised greedy', group: 'Baselines', params: [], defaults: {}, run: greedyMultistart },
  ls: { label: 'Local search', group: 'Baselines', params: ['move', 'accept', 'fitness', 'patience'], defaults: { move: 'insert', accept: 'equal', fitness: 'peak', patience: 10 }, run: localSearch },
  beam: { label: 'Beam search', group: 'Baselines', params: [], defaults: {}, run: beamSearch },
  brkga: { label: 'BRKGA', group: 'Evolutionary', params: ['pop', 'elite', 'mutants', 'rho', 'seeded'], defaults: { pop: 32, elite: 20, mutants: 15, rho: 0.7, seeded: false }, fixed: ['pop'], run: brkga },
  ga: { label: 'GA', group: 'Evolutionary', params: ['crossover', 'pm', 'pop', 'window', 'windowAt', 'fitness', 'seeded'], defaults: { crossover: 'ppx', pm: 0.5, pop: 32, window: 0, windowAt: 'peak', fitness: 'peak', seeded: false, pxFree: false }, run: ga },
  window: { label: 'Exact window alone', group: 'Hybrids', params: ['k', 'at'], defaults: { k: 10, at: 'peak' }, run: lnsOnly },
};
// id = the method name in the C++ result files, so recorded runs line up with live ones.
export const PRESETS = [
  { id: 'random_search', algo: 'random' },
  { id: 'greedy_multistart', algo: 'greedy' },
  { id: 'ls_insert_equal', algo: 'ls' },
  { id: 'ls_insert_lexi', algo: 'ls', params: { accept: 'strict', fitness: 'lexi' } },
  { id: 'beam_search', algo: 'beam' },
  { id: 'brkga_p32', algo: 'brkga' },
  { id: 'ga_keys_p32', algo: 'ga', params: { crossover: 'keys' } },
  { id: 'ga_ppx_p32', algo: 'ga' },
  { id: 'ga_px_p32', algo: 'ga', params: { crossover: 'px' } },
  { id: 'ga_ppx_p32_lns10', algo: 'ga', params: { window: 10 }, group: 'Hybrids' },
  { id: 'ga_ppx_p32_rndwin10', algo: 'ga', params: { window: 10, windowAt: 'random' }, group: 'Hybrids' },
  { id: 'lns_only_peak10', algo: 'window' },
  { id: 'lns_only_rndwin10', algo: 'window', params: { at: 'random' } },
];
export const presetById = id => PRESETS.find(p => p.id === id);
export const presetParams = p => ({ ...ALGOS[p.algo].defaults, ...(p.params || {}) });
// Does changing `key` from a to b apply to running runs (true) or restart them (false)?
export function isLive(algo, key, a, b) {
  if ((ALGOS[algo].fixed || []).includes(key)) return false;
  const l = PARAMS[key].live;
  return typeof l === 'function' ? l(a, b) : l;
}
// Clamp and type a value for a setting; throws on an unknown setting or option (input from files and the CLI).
export function checkParam(algo, key, value) {
  if (!ALGOS[algo].params.includes(key)) throw new Error(`${ALGOS[algo].label} has no setting "${key}" (settings: ${ALGOS[algo].params.join(', ') || 'none'})`);
  const p = PARAMS[key];
  if (p.kind === 'bool') return value === true || value === 'true' || value === 1 || value === '1';
  if (p.kind === 'enum') { if (!p.options.some(o => o[0] === value)) throw new Error(`${key} must be one of ${p.options.map(o => o[0]).join(', ')}`); return value; }
  const x = Number(value);
  if (!Number.isFinite(x)) throw new Error(`${key} must be a number`);
  const c = Math.min(p.max, Math.max(p.min, x));
  return p.kind === 'int' ? Math.round(c) : Math.round(c * 1000) / 1000;
}
export const modeOf = cfg => cfg.fitness || 'peak';

// One run as an iterator over a live settings object: inst = { refOrder }; result in e (best, bestOrder, trace, steps).
export function makeRun(g, algo, cfg, inst, budgetSteps, rng) {
  const e = new Eval(g, modeOf(cfg), budgetSteps), stats = {};
  return { e, stats, cfg, it: ALGOS[algo].run(e, rng, inst, cfg, stats) };
}
// The pilot's methods with their recorded settings (kept for the port tests and the C++ comparison).
export const METHODS = PRESETS.map(p => ({ id: p.id, algo: p.algo, mode: modeOf(presetParams(p)), run: (e, r, i, s) => ALGOS[p.algo].run(e, r, i, presetParams(p), s) }));
export const methodById = id => METHODS.find(m => m.id === id);
export function startRun(g, method, inst, budgetSteps, rng) {
  const e = new Eval(g, method.mode, budgetSteps), stats = {};
  return { e, stats, it: method.run(e, rng, inst, stats) };
}
