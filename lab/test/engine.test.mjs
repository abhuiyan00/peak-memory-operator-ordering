// The session engine: interleaving never changes a result, a live session replays exactly from its export
// (changes, restarts, seeds and budget included), and untrusted session files are checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/core/engine.js';
import * as G from '../src/core/graph.js';

const strip = rs => rs.map(r => ({ method: r.method, graph: r.graph, seed: r.seed, best: r.best, evaluations: r.evaluations, evalsAtBest: r.evalsAtBest, trace: r.trace, order: r.order }));
const finish = s => { while (s.slice(50)); return s; };
const base = (over = {}) => ({ graphs: ['layered-n24-skewed-t00'], budget: 400, seeds: 2,
  methods: [{ preset: 'ga_ppx_p32' }, { preset: 'brkga_p32' }, { preset: 'ls_insert_equal' }, { preset: 'lns_only_peak10' }, { preset: 'beam_search' }], ...over });
// run k rounds of tiny slices, so that changes land in the middle of runs
const rounds = (s, k) => { for (let i = 0; i < k; i++) s.slice(0, 3); };

test('the result does not depend on how jobs are interleaved', () => {
  const a = E.createSession(base()), b = E.createSession(base());
  a.runAll();
  while (b.slice(0, 1 + Math.floor(Math.random() * 7)));
  assert.deepEqual(strip(b.results()), strip(a.results()));
  for (const r of a.results()) { assert.ok(r.done && r.best !== null && r.evaluations <= 400, r.method); }
});

test('common random numbers: two methods share each seed stream, two seeds differ', () => {
  const s = E.createSession(base({ methods: [{ preset: 'random_search' }, { key: 'again', preset: 'random_search' }] }));
  s.runAll();
  const r = s.results();
  assert.deepEqual(r[0].trace, r[2].trace);
  assert.notDeepEqual(r[0].trace, r[1].trace);
});

test('live changes, a restart, more seeds and an added method replay exactly from the export', () => {
  const s = E.createSession(base());
  rounds(s, 40);
  assert.equal(s.set('ga_ppx_p32', 'pm', 0.1).kind, 'set');
  assert.equal(s.set('brkga_p32', 'rho', 0.55).kind, 'set');
  rounds(s, 30);
  assert.equal(s.set('ga_ppx_p32', 'window', 6).kind, 'set');
  assert.equal(s.set('ga_ppx_p32', 'crossover', 'px').kind, 'set');
  assert.equal(s.set('brkga_p32', 'pop', 16).kind, 'restart');
  rounds(s, 20);
  assert.equal(s.setSeeds(3).kind, 'seeds');
  s.add({ preset: 'ga_ppx_p32', params: { pop: 12 } });
  rounds(s, 10);
  assert.equal(s.set('ga_ppx_p32#2', 'pm', 0.9).kind, 'set');
  finish(s);
  const spec = s.export(), again = E.createSession(JSON.parse(JSON.stringify(spec)));
  again.runAll();
  assert.ok(spec.changes.length > 6);
  assert.ok(!spec.changes.some(c => c.method === 'brkga_p32'), 'a restart forgets the earlier changes of that method');
  assert.equal(spec.methods.find(m => m.key === 'brkga_p32').params.pop, 16);
  assert.deepEqual(strip(again.results()), strip(spec.results));
});

test('a live change really steers the run (pm 0 against pm 1 differ after the change)', () => {
  const a = E.createSession(base({ methods: [{ preset: 'ga_ppx_p32' }] })), b = E.createSession(base({ methods: [{ preset: 'ga_ppx_p32' }] }));
  rounds(a, 30); rounds(b, 30);
  a.set('ga_ppx_p32', 'pm', 0); b.set('ga_ppx_p32', 'pm', 1);
  finish(a); finish(b);
  assert.notDeepEqual(strip(a.results()), strip(b.results()));
});

test('changing the budget restarts every run; a change after the end re-runs the method', () => {
  const s = E.createSession(base({ methods: [{ preset: 'ga_ppx_p32' }, { preset: 'random_search' }] }));
  rounds(s, 20);
  assert.equal(s.setBudget(600).kind, 'budget');
  finish(s);
  for (const r of s.results()) assert.ok(r.evaluations > 400 - 1e-9, 'ran on the new budget');
  assert.equal(s.set('ga_ppx_p32', 'pm', 0.2).kind, 'restart');
  assert.ok(s.active());
  finish(s);
  const again = E.createSession(s.export());
  again.runAll();
  assert.deepEqual(strip(again.results()), strip(s.results()));
});

test('graphs: pilot ids, toy, random and cells parse; bad input is refused with a clear message', () => {
  assert.deepEqual(E.parseGraph('toy:4-8-1-6-2-5-1-3'), { kind: 'toy', sizes: [4, 8, 1, 6, 2, 5, 1, 3] });
  assert.equal(E.buildGraph(E.parseGraph('random:layered:30:uniform:7')).n, 30);
  assert.equal(E.buildGraph(E.parseGraph('layered-n50-skewed-t00')).hash(), G.graphFromId('layered-n50-skewed-t00').hash());
  assert.equal(E.cellGraphs('pumpkin-n24-uniform').length, 10);
  assert.throws(() => E.parseGraph('layered-n50'), /not a pilot graph id/);
  assert.throws(() => E.createSession(base({ methods: [{ preset: 'nope' }] })), /unknown method "nope"/);
  assert.throws(() => E.createSession(base({ methods: [{ preset: 'ga_ppx_p32', params: { pm: 'lots' } }] })), /pm must be a number/);
  assert.throws(() => E.createSession(base({ methods: [{ preset: 'random_search', params: { pm: 1 } }] })), /has no setting "pm"/);
  assert.throws(() => E.createSession(base({ seeds: 99 })), /seeds must be a whole number/);
  assert.throws(() => E.createSession(base({ graphs: [] })), /at least one graph/);
  assert.throws(() => E.createSession({ ...base(), format: 'other@9' }), /unknown session format/);
  const clamped = E.createSession(base({ methods: [{ preset: 'ga_ppx_p32', params: { pm: 7 } }] }));
  assert.equal(clamped.methods[0].params.pm, 1, 'numbers are clamped to the setting range');
});

test('summaries: headroom closed per method from a finished session', async () => {
  const { createRequire } = await import('node:module');
  const PM = createRequire(import.meta.url)('../../guide/lib.js');
  // layered-n24-skewed-t00: best heuristic 174, optimum 146 (results/instances.csv); the toy has no headroom at all
  const s = E.createSession(base({ graphs: ['layered-n24-skewed-t00', 'toy'], methods: [{ preset: 'random_search' }, { preset: 'beam_search' }] }));
  s.runAll();
  const snap = s.snapshot(), rows = E.summarize(PM.stats, snap.methods, snap.jobs, snap.graphs, gi => [146, 13][gi]);
  const beam = rows.find(r => r.key === 'beam_search'), rnd = rows.find(r => r.key === 'random_search');
  assert.equal(snap.graphs[0].ref, 174);
  assert.equal(beam.per[0].best, 146);
  assert.equal(beam.per[1].h, null, 'no headroom on the toy');
  assert.ok(rnd.h < 1);
  assert.equal(beam.h, 1);
  assert.equal(beam.hits, 4);
  assert.equal(E.headroom(15, 13, 14), 0.5);
  assert.equal(E.headroom(13, 13, 13), null);
});
