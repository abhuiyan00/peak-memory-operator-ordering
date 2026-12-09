// Beyond the pilot: E8 and the five studies of 2026-12, read from their own files. Each number the Evidence view shows
// for them is recomputed here from the raw rows and checked against what the study wrote down (docs/experiment-design.md
// sections 10 and 11, the study READMEs and the pre-registered analysis output).
// Run: npm test   (reads ../results/e8_*.csv, ../studies/**, ../guide/lab-data.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as B from '../src/core/beyond.js';
import { pairStats } from '../src/core/agg.js';

const require = createRequire(import.meta.url);
const S = require('../../guide/lib.js').stats;
const LAB = JSON.parse(readFileSync(new URL('../../guide/lab-data.json', import.meta.url), 'utf8'));
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);

test('numRows turns numeric fields into numbers, keeps text, and maps NaN and empty cells to null', () => {
  assert.deepEqual(B.numRows([{ group: 'googlenet', k: '1', C_best: 'NaN', wtl: '0/12/0', gap: '', x: '8.379999999999999' }]),
    [{ group: 'googlenet', k: 1, C_best: null, wtl: '0/12/0', gap: null, x: 8.379999999999999 }]);
});

const e8 = () => {
  const graphs = B.e8Graphs(B.parseCsv(read('results/e8_graphs.csv')));
  return { graphs, runs: B.e8Runs(graphs, B.parseCsv(read('results/e8_runs.csv'))) };
};

test('parseCsv reads a header row, CRLF line ends and empty cells; num maps empty to null', () => {
  assert.deepEqual(B.parseCsv('a,b,c\r\n1,,x\r\n2,3,y\r\n'), [{ a: '1', b: '', c: 'x' }, { a: '2', b: '3', c: 'y' }]);
  assert.equal(B.num(''), null);
  assert.equal(B.num(undefined), null);
  assert.equal(B.num('2.5'), 2.5);
});

test('E8: graphs are scored against the optimum where the DP finished, else the trap bound', () => {
  const { graphs } = e8();
  assert.equal(graphs.length, 30);
  const t00 = graphs.find(g => g.id === 'randwire-n100-uniform-t00'), ws = graphs.find(g => g.id === 'net-randwire_ws_small');
  assert.deepEqual([t00.group, t00.family, t00.n, t00.ref, t00.bound, t00.exact], ['randwire-n100', 'randwire', 100, 246, 151, false]);
  assert.deepEqual([ws.group, ws.ref, ws.bound, ws.exact], ['randwire_ws_small', 3824, 3346, true]);
});

test('E8: rows recomputed from the run file equal the guide build (lab-data.json)', () => {
  const { graphs, runs } = e8(), rows = B.e8Rows(S, graphs, runs);
  assert.equal(rows.length, LAB.D.e8.rows.length);
  for (const want of LAB.D.e8.rows) {
    const got = rows.find(r => r.group === want.group && r.method === want.method), what = want.group + ' ' + want.method;
    assert.ok(got, what + ' missing');
    assert.equal(got.graphs, want.graphs, what + ' graphs');
    assert.equal(got.withHeadroom, want.withHeadroom, what + ' withHeadroom');
    near(got.certified, want.certified, 5e-5, what + ' certified');
    near(got.gap, want.gap, 5e-5, what + ' gap');
    if (want.h === null) assert.equal(got.h, null, what + ' h');
    else want.h.forEach((v, i) => near(got.h[i], v, 5e-5, what + ' h' + i));
  }
});

test('E8: per-graph pairs of keys + random window against BRKGA on randomly wired graphs of 100 operations', () => {
  const { graphs, runs } = e8(), pairs = B.e8Pairs(graphs, runs, 'ga_keys_p32_rndwin10', 'brkga_p32', 'randwire-n100');
  assert.equal(pairs.length, 15);
  assert.ok(pairs.every(p => p.a.length === 5 && p.b.length === 5 && p.inst.family === 'randwire'));
  const med = side => S.median(pairs.map(p => S.mean(p[side]))), row = m => LAB.D.e8.rows.find(r => r.group === 'randwire-n100' && r.method === m);
  near(med('a'), row('ga_keys_p32_rndwin10').h[0], 5e-5, 'median H of keys + window');
  near(med('b'), row('brkga_p32').h[0], 5e-5, 'median H of BRKGA');
  const st = pairStats(S, pairs);
  assert.equal(st.n_graphs, 15);
  assert.ok(st.meanA > st.meanB);
});

test('leximax-confirm: pairs from the raw runs reproduce the pre-registered primary analysis', () => {
  const dir = 'studies/leximax-confirm/res/primary/';
  const pairs = B.lexiPairs(B.parseCsv(read(dir + 'ga_keys_rndwin10_lexi_100.csv')), B.parseCsv(read(dir + 'ga_keys_p32_rndwin10_100.csv')));
  assert.equal(pairs.length, 20);
  assert.ok(pairs.every(p => p.a.length === 10 && p.b.length === 10));
  const st = pairStats(S, pairs);
  near(st.meanDiff, 0.0427, 5e-5, 'mean paired difference');
  assert.deepEqual([st.win, st.tie, st.loss], [18, 1, 1]);
});

test('leximax-confirm: the documented verdict numbers are read from the analysis output', () => {
  const doc = B.lexiDocumented(read('studies/leximax-confirm/res/summary.txt'));
  assert.deepEqual(doc.primary, { meanDiff: 0.0427, hl: 0.0432, lo: 0.0249, hi: 0.061, win: 18, tie: 1, loss: 1, p: 3.81e-6, candH: 0.8039, ctrlH: 0.7613 });
  assert.deepEqual([doc.s1.meanDiff, doc.s1.lo, doc.s1.hi, doc.s1.win, doc.s1.tie, doc.s1.loss], [0.0182, 0.0009, 0.0354, 15, 1, 4]);
  assert.deepEqual([doc.s2.meanDiff, doc.s2.lo, doc.s2.hi, doc.s2.win, doc.s2.tie, doc.s2.loss], [0.0332, 0.0164, 0.0505, 18, 1, 1]);
  assert.equal(doc.verdict, 'keep');
});

test('arena: optimal orders need 6.3 % more arena than live peak at the median, polished ones 2.0 %', () => {
  const a = B.arenaSummary(B.parseCsv(read('studies/arena/arena.csv')));
  assert.equal(a.graphs, 105);
  assert.equal(a.bestMedian.toFixed(3), '1.063');
  assert.equal(a.polishMedian.toFixed(3), '1.020');
  assert.equal(a.bestMax.toFixed(3), '1.320');
  assert.equal(a.polishMax.toFixed(3), '1.273');
  assert.equal(a.notWorse, 104);
  assert.equal(a.groups.length, 13);
});

test('fusion-search: on GoogLeNet the chosen fusion keeps 47.5 % of the stock peak, fusing everything 57.5 %', () => {
  const rows = B.fusionRows(B.parseCsv(read('studies/fusion-search/results_1.csv')), 0), g = rows.find(r => r.group === 'googlenet');
  assert.equal(g.stock, 3920);
  assert.equal((g.joint / g.stock).toFixed(3), '0.475');
  assert.equal((g.all / g.stock).toFixed(3), '0.575');
  assert.equal(g.none, 3920);
});

test('cpsat: on the 27 synthetic E8 graphs CP-SAT proves 5 optimal, finds 2 new best orders and raises no bound', () => {
  const c = B.cpsatSummary(B.parseCsv(read('studies/cpsat/e8_cpsat.csv')));
  assert.deepEqual([c.graphs, c.optimal, c.newBest, c.boundGain], [27, 5, 2, 0]);
  assert.deepEqual(c.rows.filter(r => r.newBest).map(r => [r.id, r.e8Best, r.peak]).sort(), [['randwire-n100-skewed-t03', 743, 735], ['randwire-n100-uniform-t04', 185, 184]]);
});

test('toy check: all 90 legal orders of the toy give the same peak and profile in the browser port as in the C++ run', async () => {
  const { toy } = await import('../src/core/graph.js');
  const r = B.toyCheck(toy(), B.parseCsv(read('results/e0_toy_orders.csv')));
  assert.deepEqual([r.orders, r.recorded, r.same, r.minPeak, r.maxPeak, r.optCount], [90, 90, 90, 13, 23, 2]);
  assert.deepEqual(r.mismatches, []);
  // a corrupted record is caught, not averaged away
  const bad = B.parseCsv(read('results/e0_toy_orders.csv')).map((x, i) => i === 3 ? { ...x, peak: '99' } : x);
  assert.equal(B.toyCheck(toy(), bad).same, 89);
});

test('live pairs: per graph, the mean H over seeds of two live methods, against the bound of that graph', () => {
  const graphs = [{ ref: 20 }, { ref: 10 }, { ref: 30 }];
  const jobs = [
    { m: 'A', gi: 0, best: 12 }, { m: 'A', gi: 0, best: 14 }, { m: 'B', gi: 0, best: 16 },
    { m: 'A', gi: 1, best: 9 }, { m: 'B', gi: 1, best: null },  // graph 1: B has no order yet, so no pair
    { m: 'A', gi: 2, best: 25 }, { m: 'B', gi: 2, best: 30 },   // graph 2: no bound below ref, so no H
  ];
  const pairs = B.livePairs(jobs, graphs, 'A', 'B', gi => [10, 8, 30][gi]);
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0].a, [0.8, 0.6]);
  assert.deepEqual(pairs[0].b, [0.4]);
  assert.equal(pairs[0].gi, 0);
});

test('replication graphs: the browser port rebuilds the 27 synthetic E8 graphs with their recorded reference peak', async () => {
  const { graphFromId, heuristics } = await import('../src/core/graph.js');
  const synth = B.e8Graphs(B.parseCsv(read('results/e8_graphs.csv'))).filter(g => /^(pumpkin|randwire)-n\d+-/.test(g.id));
  assert.equal(synth.length, 27);
  for (const g of synth) assert.equal(heuristics(graphFromId(g.id)).ref.peak, g.ref, g.id);
});

test('combos: the four E8 methods in the combination study reproduce results/e8_runs.csv row for row (144 of 144)', () => {
  const e8 = B.parseCsv(read('results/e8_runs.csv')), dir = 'studies/exploration-2026-12-05/combos/res/';
  const rows = ['ga_keys_p32_rndwin10', 'brkga_p32', 'lns_only_rndwin10', 'beam_search'].flatMap(m => B.parseCsv(read(`${dir}${m}_1000.csv`)));
  const r = B.reproCheck(e8, rows);
  assert.deepEqual([r.rows, r.same, r.mismatches.length], [144, 144, 0]);
  const bad = rows.map((x, i) => i === 7 ? { ...x, best_peak: String(Number(x.best_peak) + 1) } : x);
  assert.equal(B.reproCheck(e8, bad).same, 143);
});
