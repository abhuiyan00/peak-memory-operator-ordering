// The headless runner: a run writes a session that replays run for run (--check), a tampered file fails the check,
// and bad input exits with code 2 and a message that says what to fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../cli/peaklab.mjs', import.meta.url));
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const dir = mkdtempSync(join(tmpdir(), 'peaklab-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('run, save, replay with --check; a tampered result fails the check', () => {
  const file = join(dir, 's.json'), csv = join(dir, 's.csv');
  const r = cli('run', '--graph', 'layered-n24-skewed-t00,toy', '--methods', 'ga_ppx_p32,random_search', '--set', 'ga_ppx_p32.pm=0.25', '--budget', '600', '--seeds', '2',
    '--compare', 'ga_ppx_p32:random_search', '--out', file, '--csv', csv, '--quiet');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /8 runs: 2 methods × 2 graphs × 2 seeds, 600 evaluations each/);
  assert.match(r.stdout, /ga_ppx_p32 \(pm 0\.25\)/);
  assert.match(r.stdout, /ga_ppx_p32 against random_search, 1 graph with headroom/);
  const spec = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(spec.format, 'peak-memory-lab/session@1');
  assert.equal(spec.results.length, 8);
  assert.equal(readFileSync(csv, 'utf8').trim().split('\n').length, 9);
  const ok = cli('run', '--session', file, '--check', '--quiet');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /check passed: all 8 runs equal/);
  spec.results[3].best += 1;
  writeFileSync(file, JSON.stringify(spec));
  const bad = cli('run', '--session', file, '--check', '--quiet');
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /CHECK FAILED: 1 of 8 runs differ/);
});

test('JSON summary and the method list', () => {
  const r = cli('run', '--graph', 'toy', '--methods', 'beam_search', '--budget', '300', '--seeds', '1', '--json', '--quiet');
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.optimum, [13]);
  assert.equal(j.summary[0].medianBestPeak, 13);
  const m = cli('methods');
  assert.equal(m.status, 0);
  assert.match(m.stdout, /ga_ppx_p32 {2}\(GA\)/);
  assert.match(m.stdout, /pop = 32 {2}4\.\.256 {2}restarts/, 'BRKGA population restarts the run');
});

test('bad input exits with code 2 and says what to fix', () => {
  for (const [args, msg] of [[['run', '--methods', 'nope'], /unknown method "nope"/], [['run', '--graph', 'layered'], /not a pilot graph id/],
    [['run', '--set', 'ga_ppx_p32.pm=x', '--methods', 'ga_ppx_p32', '--graph', 'toy'], /pm must be a number/], [['run', '--bogus'], /unknown option --bogus/],
    [['run', '--seeds', '0', '--graph', 'toy'], /seeds must be a whole number from 1 to 20/], [['fly'], /unknown command "fly"/]]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, msg);
  }
});
