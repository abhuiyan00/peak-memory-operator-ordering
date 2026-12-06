// The JavaScript port must reproduce the C++ pilot: same graphs, same heuristic peaks, same exact optimum and DP work,
// same toy map; methods must respect the budget; the lab's aggregation must equal guide/build.mjs at the full budget.
// Run: npm test   (reads ../results/*.csv and ../guide/lab-data.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as G from '../src/core/graph.js';
import * as X from '../src/core/exact.js';
import * as S from '../src/core/search.js';
import * as A from '../src/core/agg.js';

const require = createRequire(import.meta.url);
const PM = require('../../guide/lib.js');
const res = name => new URL('../../results/' + name, import.meta.url);
function csv(name) {
  const lines = readFileSync(res(name), 'utf8').split(/\r?\n/).filter(l => l.length), head = lines[0].split(',');
  return lines.slice(1).map(l => { const c = l.split(','), o = {}; head.forEach((h, i) => { o[h] = c[i]; }); return o; });
}
const insts = csv('instances.csv');
const graphs = new Map(insts.map(r => [r.instance_id, G.graphFromId(r.instance_id)]));

test('every pilot graph rebuilds with the same seed, hash and edge count', () => {
  assert.equal(insts.length, 936);
  for (const r of insts) {
    assert.equal(G.instanceSeed(r.instance_id).toString(), r.gen_seed, r.instance_id + ' seed');
    const g = graphs.get(r.instance_id);
    assert.equal(g.n, Number(r.n));
    assert.equal(g.edges(), Number(r.edges), r.instance_id + ' edges');
    assert.equal(g.hash().toString(), r.graph_hash, r.instance_id + ' hash');
  }
});

test('heuristic peaks, best-of, lower bound and forced cuts match the C++ output', () => {
  const base = {};
  for (const r of csv('baselines.csv')) (base[r.instance_id] ||= {})[r.method] = Number(r.peak);
  for (const r of insts) {
    const g = graphs.get(r.instance_id), h = G.heuristics(g), b = base[r.instance_id];
    for (const x of h.list) assert.equal(x.peak, b[x.id], r.instance_id + ' ' + x.id);
    assert.equal(h.ref.peak, b.best_of, r.instance_id + ' best_of');
    assert.equal(h.ref.peak, Number(r.ref));
    assert.ok(G.isLegal(g, h.ref.order));
    assert.equal(G.lowerBound(g), Number(r.lb), r.instance_id + ' lb');
    assert.equal(X.forcedCuts(g).length - 2, Number(r.forced_cuts), r.instance_id + ' forced cuts');
  }
});

test('exact DP: same optimum, states, transitions and widest layer (graphs up to 60,000 states)', () => {
  let checked = 0;
  for (const r of insts) {
    if (Number(r.dp_states) > 60000) continue;
    const g = graphs.get(r.instance_id), x = X.exactOpt(g, Number(r.ref), true, 500000);
    assert.equal(x.states, Number(r.dp_states), r.instance_id + ' states');
    assert.equal(x.steps, Number(r.dp_steps), r.instance_id + ' steps');
    assert.equal(x.maxLayer, Number(r.dp_max_layer), r.instance_id + ' max layer');
    if (r.opt_status === 'exact') { assert.equal(x.opt, Number(r.opt), r.instance_id + ' opt'); assert.equal(G.simulate(g, x.order), x.opt); }
    checked++;
  }
  assert.ok(checked > 700, 'checked ' + checked);
});

test('toy kitchen: 90 orders, 29 done sets, 56 steps exactly as in the e0 files', () => {
  const g = G.toy(), orders = G.enumerateOrders(g), rows = csv('e0_toy_orders.csv');
  assert.equal(orders.length, 90);
  rows.forEach((r, i) => {
    assert.equal(orders[i].map(v => g.name[v]).join(' '), r.order);
    assert.equal(G.simulate(g, orders[i]), Number(r.peak));
    assert.equal(G.profileOf(g, orders[i]).join(' '), r.profile);
  });
  const L = X.lattice(g), nodes = csv('e0_lattice_nodes.csv'), edges = csv('e0_lattice_edges.csv');
  assert.equal(L.nodes.length, nodes.length);
  assert.equal(L.edges.length, edges.length);
  const done = nd => g.name.filter((_, v) => (nd.m[v >> 5] >>> (v & 31)) & 1).join(' ') || '-';
  const byDone = new Map(L.nodes.map((nd, i) => [done(nd), i]));
  for (const r of nodes) assert.equal(L.nodes[byDone.get(r.done)].live, Number(r.live), r.done);
  const id2done = Object.fromEntries(nodes.map(r => [r.node, r.done]));
  for (const r of edges) {
    const e = L.edges.find(x => x.from === byDone.get(id2done[r.from]) && x.to === byDone.get(id2done[r.to]));
    assert.ok(e && e.mem === Number(r.mem) && g.name[e.op] === r.op, 'edge ' + r.from + '>' + r.to);
  }
  assert.equal(X.countPaths(L), 90);
  assert.equal(X.countPaths(L, 14), 3);
  assert.equal(X.countPaths(L, 13), 2);
  assert.equal(X.countPaths(L, 12), 0);
  assert.equal(X.bottleneck(L), 13);
  // the guide's two worked examples
  const ids = s => s.split(' ').map(n => g.name.indexOf(n));
  const a = ids('In A1 B1 A2 B2 C1 C2 Mix'), b = ids('In A1 A2 B1 C1 B2 C2 Mix');
  const st = S.px2(g, a, G.profileOf(g, a), b, G.profileOf(g, b));
  assert.equal(G.simulate(g, st.child), 13);
  assert.equal(st.peak, 13);
  assert.equal(G.simulate(g, X.solveWindow(g, ids('In C1 C2 B1 B2 A1 A2 Mix'), 3, 7).order), 14);
});

test('operators: PX-peak and the exact window never make an order worse and stay legal', () => {
  const r = G.fastRng(3);
  for (const id of ['layered-n24-skewed-t00', 'randwire-n24-uniform-t01', 'pumpkin-n50-uniform-t02', 'cells3-n50-uniform-t04']) {
    const g = graphs.get(id);
    for (let t = 0; t < 40; t++) {
      const a = G.randomOrder(g, r), b = G.randomOrder(g, r), pa = G.profileOf(g, a), pb = G.profileOf(g, b);
      const px = S.px2(g, a, pa, b, pb);
      assert.ok(G.isLegal(g, px.child));
      assert.equal(G.simulate(g, px.child), px.peak);
      assert.ok(px.peak <= Math.min(Math.max(...pa), Math.max(...pb)));
      const lo = r.below(g.n - 8), w = X.solveWindow(g, a, lo, lo + 8);
      assert.ok(G.isLegal(g, w.order) && G.simulate(g, w.order) <= Math.max(...pa));
      const o = a.slice(); if (S.moveOp(g, o, r.below(g.n), r.below(g.n))) assert.ok(G.isLegal(g, o));
      assert.ok(G.isLegal(g, S.ppx(g, a, b, r)));
    }
  }
});

test('every method spends at most its budget and returns a legal order it scored correctly', () => {
  const id = 'layered-n24-skewed-t00', g = graphs.get(id), I = insts.find(r => r.instance_id === id), ref = G.heuristics(g).ref;
  for (const m of S.METHODS) {
    const budget = 1500 * g.n, run = S.startRun(g, m, { refOrder: ref.order }, budget, G.fastRng(11));
    X.run(run.it);
    const e = run.e;
    assert.ok(e.steps <= budget, m.id + ' budget');
    assert.ok(G.isLegal(g, e.bestOrder), m.id + ' legal');
    assert.equal(G.simulate(g, e.bestOrder), e.best, m.id + ' best');
    assert.ok(e.best >= Number(I.opt), m.id + ' not below the optimum');
    for (let i = 1; i < e.trace.length; i++) assert.ok(e.trace[i][0] >= e.trace[i - 1][0] && e.trace[i][1] < e.trace[i - 1][1], m.id + ' trace');
  }
});

const LABFILE = new URL('../../guide/lab-data.json', import.meta.url);
test('lab aggregation equals guide/build.mjs at the full budget (rows, contrasts, early contrasts)', { skip: !existsSync(LABFILE) && 'run node guide/build.mjs first' }, () => {
  const LAB = JSON.parse(readFileSync(LABFILE, 'utf8')), I = A.instances(LAB), K = LAB.grid.length - 1, close = (x, y, m) => assert.ok(Math.abs(x - y) < 6e-5, m + ': ' + x + ' vs ' + y);
  assert.equal(LAB.grid[K], 1);
  for (const [exp, e] of Object.entries(LAB.D.exps))
    for (const [n, rows] of Object.entries(e.rows))
      for (const r of rows) {
        const mine = A.rowAt(PM.stats, LAB, I, exp, n, r.method, K);
        for (const f of ['v', 'lo', 'hi', 'mean', 'hit']) close(mine[f], r[f], `${exp} ${n} ${r.method} ${f}`);  // build.mjs rounds to 1e-4 in the JSON
        assert.equal(mine.n, r.n);
      }
  const mine = A.verdicts(PM.stats, LAB, I, K);
  for (const c of LAB.D.contrasts) {
    const m = mine.find(x => x.id === c.id);
    for (const f of ['meanDiff', 'lo', 'hi', 'p', 'pHolm', 'meanA', 'meanB', 'a12', 'hl']) close(m[f], c[f], c.id + ' ' + f);
    assert.deepEqual([m.win, m.tie, m.loss, m.decision], [c.win, c.tie, c.loss, c.decision], c.id);
    const k = LAB.grid.indexOf(0.1), early = A.contrastAt(PM.stats, LAB, I, c.exp, 50, c.a, c.b, k, 2000, 11);
    close(early.lo, c.early.lo, c.id + ' early lo'); close(early.hi, c.early.hi, c.id + ' early hi'); close(early.meanA, c.early.a, c.id + ' early a');
  }
});
