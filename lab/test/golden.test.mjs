// Characterization: the settings refactor of core/search.js must leave every pilot method doing exactly what it did
// (same best, same work, same order, same improvement trace) on fixed graphs and seeds. Recorded before the refactor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/core/graph.js';
import * as X from '../src/core/exact.js';
import * as S from '../src/core/search.js';

const golden = JSON.parse(readFileSync(new URL('./methods.golden.json', import.meta.url), 'utf8'));

test('pilot methods reproduce the recorded runs exactly', () => {
  let n = 0;
  for (const [key, want] of Object.entries(golden)) {
    const [id, mid, seed] = key.split('|'), g = id === 'toy' ? G.toy() : G.graphFromId(id), ref = G.heuristics(g).ref;
    const run = S.startRun(g, S.methodById(mid), { refOrder: ref.order }, 600 * g.n, G.fastRng(Number(seed)));
    X.run(run.it);
    const e = run.e;
    assert.deepEqual({ best: e.best, steps: e.steps, stepsAtBest: e.stepsAtBest, order: e.bestOrder.join(' '), trace: e.trace.map(t => t.join(':')).join(' '), stats: JSON.parse(JSON.stringify(run.stats)) }, want, key);
    n++;
  }
  assert.equal(n, 104);
});

test('makeRun with preset settings equals the preset method', () => {
  const g = G.graphFromId('layered-n24-skewed-t00'), ref = G.heuristics(g).ref;
  for (const p of S.PRESETS) {
    const a = S.startRun(g, S.methodById(p.id), { refOrder: ref.order }, 300 * g.n, G.fastRng(5)), b = S.makeRun(g, p.algo, S.presetParams(p), { refOrder: ref.order }, 300 * g.n, G.fastRng(5));
    X.run(a.it); X.run(b.it);
    assert.deepEqual([b.e.best, b.e.steps, b.e.trace], [a.e.best, a.e.steps, a.e.trace], p.id);
  }
});
