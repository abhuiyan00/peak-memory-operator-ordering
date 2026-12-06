#!/usr/bin/env node
// peaklab: run the lab's experiments headless, on the same engine the browser uses (src/core/engine.js).
// A session saved in the lab (live setting changes included) replays here run for run; --check proves it.
// Usage: node cli/peaklab.mjs help
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createSession, parseGraph, cellGraphs, summarize, headroom, graphKey, buildGraph, FORMAT } from '../src/core/engine.js';
import { PRESETS, ALGOS, PARAMS, presetById, presetParams, isLive } from '../src/core/search.js';
import { exactOpt } from '../src/core/exact.js';
import { heuristics } from '../src/core/graph.js';
import { pairStats } from '../src/core/agg.js';

const require = createRequire(import.meta.url);
const S = require('../../guide/lib.js').stats;
const DEFAULT_METHODS = ['random_search', 'ls_insert_equal', 'ls_insert_lexi', 'beam_search', 'brkga_p32', 'ga_ppx_p32', 'ga_ppx_p32_lns10', 'lns_only_peak10'];
const PILOT_BUDGET = { 24: 10000, 50: 25000, 100: 100000 };
const HELP = `peaklab: run the peak-memory lab's searches headless

  node cli/peaklab.mjs methods                 list the methods and every setting they take
  node cli/peaklab.mjs run [options]           run a session and print what each method reached
  node cli/peaklab.mjs run --session s.json    replay a session saved in the lab, live changes included

Graphs (repeat or comma-separate; default: layered-n50-skewed-t00)
  --graph <id>          a pilot graph (layered-n50-skewed-t00), toy, toy:4-8-1-6-2-5-1-3,
                        or random:<family>:<ops>:<sizes>:<seed>
  --cell <cell>         the ten test graphs of a pilot cell, e.g. --cell layered-n24-skewed

Runs
  --methods a,b,c       method presets (default: ${DEFAULT_METHODS.join(',')})
  --set m.p=v           change setting p of method m before the run, e.g. --set ga_ppx_p32.pm=0.3 (repeatable)
  --budget N            evaluations per run (default: the pilot's budget for the graph size, else 10000)
  --seeds N             runs per method and graph (default 3)

Output
  --compare a:b         paired comparison over graphs with the pilot's statistics (repeatable)
  --out file.json       write the session with every run's result (opens in the lab)
  --csv file.csv        write one row per run
  --check               with --session: exit 1 unless every run equals the result stored in the file
  --json                print the summary as JSON instead of a table
  --quiet               no progress line

Examples
  node cli/peaklab.mjs run --graph toy --methods beam_search,ga_ppx_p32 --budget 2000
  node cli/peaklab.mjs run --cell layered-n24-skewed --methods ga_ppx_p32_lns10,ga_ppx_p32_rndwin10 \\
       --seeds 5 --compare ga_ppx_p32_lns10:ga_ppx_p32_rndwin10 --out e6-like.json
  node cli/peaklab.mjs run --session session.json --check
`;

class Usage extends Error {}
function parseArgs(argv) {
  const o = { cmd: argv[0] || 'help', graphs: [], methods: null, set: [], compare: [], seeds: null, budget: null };
  const val = (i, flag) => { if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Usage(`${flag} needs a value`); return argv[i + 1]; };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--graph': o.graphs.push(...val(i, a).split(',')); i++; break;
      case '--cell': o.graphs.push(...cellGraphs(val(i, a)).map(graphKey)); i++; break;
      case '--methods': o.methods = val(i, a).split(',').filter(Boolean); i++; break;
      case '--set': o.set.push(val(i, a)); i++; break;
      case '--compare': o.compare.push(val(i, a)); i++; break;
      case '--budget': o.budget = Number(val(i, a)); i++; break;
      case '--seeds': o.seeds = Number(val(i, a)); i++; break;
      case '--session': o.session = val(i, a); i++; break;
      case '--out': o.out = val(i, a); i++; break;
      case '--csv': o.csv = val(i, a); i++; break;
      case '--check': o.check = true; break;
      case '--json': o.json = true; break;
      case '--quiet': o.quiet = true; break;
      case '-h': case '--help': o.cmd = 'help'; break;
      default: throw new Usage(`unknown option ${a} (see: node cli/peaklab.mjs help)`);
    }
  }
  return o;
}

// The optimum per graph: recorded by the C++ pilot where it exists, else solved here when that is cheap.
let recorded = null;
function optimumOf(spec) {
  if (spec.kind === 'pilot') {
    if (!recorded) {
      recorded = new Map();
      const file = new URL('../../results/instances.csv', import.meta.url);
      if (existsSync(file)) {
        const [head, ...rows] = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean), h = head.split(',');
        for (const r of rows) { const c = r.split(','); recorded.set(c[h.indexOf('instance_id')], c[h.indexOf('opt_status')] === 'exact' ? Number(c[h.indexOf('opt')]) : null); }
      }
    }
    if (recorded.has(spec.id)) return recorded.get(spec.id);
  }
  const g = buildGraph(spec), x = exactOpt(g, heuristics(g).ref.peak, true, 250000);
  return x.exact ? x.opt : null;
}

function buildSpec(o) {
  if (o.session) {
    const spec = JSON.parse(readFileSync(o.session, 'utf8'));
    if (o.graphs.length || o.methods || o.set.length || o.budget || o.seeds) throw new Usage('--session replays the file as saved; edit the file (or the session in the lab) to change it');
    return spec;
  }
  const graphs = (o.graphs.length ? o.graphs : ['layered-n50-skewed-t00']).map(parseGraph);
  const methods = (o.methods || DEFAULT_METHODS).map(id => { if (!presetById(id)) throw new Usage(`unknown method "${id}"; list them with: node cli/peaklab.mjs methods`); return { preset: id, params: {} }; });
  for (const s of o.set) {
    const m = /^([\w#]+)\.(\w+)=(.+)$/.exec(s);
    if (!m) throw new Usage(`--set takes method.setting=value, got "${s}"`);
    const target = methods.find(x => x.preset === m[1]);
    if (!target) throw new Usage(`--set names ${m[1]}, which is not among --methods`);
    target.params[m[2]] = m[3];
  }
  const n = buildGraph(graphs[0]).n;
  return { format: FORMAT, graphs: graphs.map(graphKey), budget: o.budget ?? PILOT_BUDGET[n] ?? 10000, seeds: o.seeds ?? 3, methods };
}

const fmt = (x, d = 2) => x === null || x === undefined || Number.isNaN(x) ? '-' : typeof x === 'number' ? x.toFixed(d) : String(x);
const pad = (s, w, right) => right ? String(s).padStart(w) : String(s).padEnd(w);
function table(rows) {
  const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length)));
  return rows.map((r, k) => r.map((c, i) => pad(c, w[i], i > 0)).join('  ') + (k === 0 ? '\n' + w.map(x => '-'.repeat(x)).join('  ') : '')).join('\n');
}
const label = m => { const p = presetById(m.preset), base = presetParams(p), diff = Object.keys(m.params).filter(k => ALGOS[p.algo].params.includes(k) && m.params[k] !== base[k]); return m.key + (diff.length ? ` (${diff.map(k => `${k} ${m.params[k]}`).join(', ')})` : ''); };

function main(argv) {
  const o = parseArgs(argv);
  if (o.cmd === 'help') { process.stdout.write(HELP); return 0; }
  if (o.cmd === 'methods') {
    for (const p of PRESETS) {
      const a = ALGOS[p.algo], cfg = presetParams(p);
      console.log(`${p.id}  (${a.label})`);
      for (const k of a.params) { const d = PARAMS[k]; console.log(`    ${k} = ${cfg[k]}  ${d.kind === 'enum' ? d.options.map(x => x[0]).join('|') : d.kind === 'bool' ? 'true|false' : `${d.min}..${d.max}`}  ${isLive(p.algo, k, cfg[k], cfg[k]) ? 'live' : 'restarts'}  ${d.label}`); }
    }
    return 0;
  }
  if (o.cmd !== 'run') throw new Usage(`unknown command "${o.cmd}" (commands: run, methods, help)`);
  const spec = buildSpec(o), session = createSession(spec), t0 = Date.now(), tty = process.stderr.isTTY && !o.quiet;
  session.runAll((i, total, job) => { if (tty && (i === total || i % 4 === 0)) process.stderr.write(`\r  ${i}/${total} runs  ${job.m.key} on ${session.graphs[job.gi].key}, seed ${job.seed}`.padEnd(100).slice(0, 100)); });
  if (tty) process.stderr.write('\r' + ' '.repeat(100) + '\r');
  const secs = (Date.now() - t0) / 1000, opts = session.graphs.map(G => optimumOf(G.spec)), snap = session.snapshot(false), results = session.results();
  const rows = summarize(S, snap.methods, snap.jobs, snap.graphs, gi => opts[gi]);
  const out = { session: session.export(true), seconds: secs, optimum: opts, summary: rows.map(r => ({ method: r.key, graphs: r.graphs, runs: r.runs, medianBestPeak: r.best, headroomClosed: r.h, middleHalf: r.h === null ? null : [r.hLo, r.hHi], optimumReached: r.hits === null ? null : `${r.hits}/${r.hitRuns}`, evalsToBest: r.atBest })), comparisons: [] };
  for (const c of o.compare) {
    const [a, b] = c.split(':');
    if (!rows.some(r => r.key === a) || !rows.some(r => r.key === b)) throw new Usage(`--compare ${c}: both methods must be in the session`);
    const pairs = [];
    session.graphs.forEach((G, gi) => {
      const hs = k => results.filter(r => r.method === k && r.graph === gi).map(r => headroom(G.ref.peak, opts[gi], r.best)).filter(h => h !== null);
      const ha = hs(a), hb = hs(b);
      if (ha.length && hb.length) pairs.push({ inst: { id: G.key }, a: ha, b: hb });
    });
    out.comparisons.push(pairs.length ? { a, b, ...pairStats(S, pairs) } : { a, b, n_graphs: 0 });
  }
  let status = 0;
  if (o.check) {
    if (!Array.isArray(spec.results)) throw new Usage('--check needs a session file saved with its results');
    const key = r => `${r.method}|${r.graph}|${r.seed}`, want = new Map(spec.results.map(r => [key(r), r])), bad = [];
    for (const r of results) {
      const w = want.get(key(r));
      if (!w || w.best !== r.best || w.evaluations !== r.evaluations || w.evalsAtBest !== r.evalsAtBest || JSON.stringify(w.trace) !== JSON.stringify(r.trace)) bad.push(key(r));
    }
    if (want.size !== results.length) bad.push(`${want.size} stored runs against ${results.length} replayed`);
    out.check = { runs: results.length, mismatches: bad };
    status = bad.length ? 1 : 0;
  }
  if (o.out) writeFileSync(o.out, JSON.stringify(out.session, null, 1) + '\n');
  if (o.csv) {
    const lines = ['method,preset,graph,seed,best_peak,optimum,headroom_closed,evaluations,evals_at_best'];
    for (const r of results) { const m = session.methods.find(x => x.key === r.method), G = session.graphs[r.graph], h = headroom(G.ref.peak, opts[r.graph], r.best); lines.push([r.method, m.preset, G.key, r.seed, r.best, opts[r.graph] ?? '', h === null ? '' : h.toFixed(6), r.evaluations, r.evalsAtBest].join(',')); }
    writeFileSync(o.csv, lines.join('\n') + '\n');
  }
  if (o.json) { const { session: _, ...rest } = out; process.stdout.write(JSON.stringify(rest, null, 1) + '\n'); return status; }
  console.log(`${results.length} runs: ${session.methods.length} methods × ${session.graphs.length} graph${session.graphs.length > 1 ? 's' : ''} × ${session.seeds} seeds, ${session.budget.toLocaleString('en-US')} evaluations each, ${secs.toFixed(1)} s`);
  if (session.graphs.length === 1) { const G = session.graphs[0]; console.log(`graph ${G.key}: ${G.g.n} ops, best heuristic ${G.ref.peak} (${G.ref.label}), optimum ${opts[0] ?? 'unknown'}`); }
  if (spec.changes && spec.changes.length) console.log(`${spec.changes.length} live setting changes replayed at their recorded points`);
  console.log('\n' + table([['method', 'median best peak', 'headroom closed', 'middle half', 'optimum reached', 'evals to best'],
    ...rows.map(r => [label(snap.methods.find(m => m.key === r.key)), fmt(r.best, 0), fmt(r.h), r.h === null ? '-' : `${fmt(r.hLo)} to ${fmt(r.hHi)}`, r.hits === null ? '-' : `${r.hits} of ${r.hitRuns}`, fmt(r.atBest, 0)])]));
  if (rows.every(r => r.h === null)) console.log('\nNo headroom closed column: the best heuristic is already optimal here, or the optimum is unknown.');
  for (const c of out.comparisons) {
    if (!c.n_graphs) { console.log(`\n${c.a} against ${c.b}: no graph with headroom to compare on`); continue; }
    const verdict = { keep: 'better (whole 95 % interval above zero)', drop: 'no gain worth keeping (interval below +0.05)', inconclusive: 'open (interval spans the decision bounds)' }[c.decision];
    console.log(`\n${c.a} against ${c.b}, ${c.n_graphs} graph${c.n_graphs > 1 ? 's' : ''} with headroom:\n  mean gain ${c.meanDiff >= 0 ? '+' : ''}${c.meanDiff.toFixed(3)}, 95 % interval ${c.lo.toFixed(3)} to ${c.hi.toFixed(3)}; won / tied / lost ${c.win} / ${c.tie} / ${c.loss}; Wilcoxon p ${c.p < 0.001 ? '< 0.001' : c.p.toFixed(3)}\n  by the pilot's rule: ${verdict}`);
  }
  if (out.check) console.log(out.check.mismatches.length ? `\nCHECK FAILED: ${out.check.mismatches.length} of ${out.check.runs} runs differ from the file: ${out.check.mismatches.slice(0, 5).join(', ')}` : `\ncheck passed: all ${out.check.runs} runs equal the results stored in the session file`);
  if (o.out) console.log(`\nsession written to ${o.out}`);
  if (o.csv) console.log(`runs written to ${o.csv}`);
  return status;
}

try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { console.error(`peaklab: ${e.message}`); process.exitCode = 2; }
