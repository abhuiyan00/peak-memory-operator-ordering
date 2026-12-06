// Sessions: every method x every graph x every seed, run a slice at a time, steered live, replayed exactly.
// The same code runs in the lab (a Web Worker, or the main thread as a fallback) and headless (cli/peaklab.mjs).
//
// Reproducibility contract. A job (one method on one graph with one seed) is a deterministic generator: its random
// stream depends only on the graph and the seed index (common random numbers across methods and settings), and its
// settings are read from a live object. A live change is recorded as "at the y-th yield of this job, set p to v".
// Replaying a session applies each change at the same yield, so it reproduces every run exactly, however the jobs
// were interleaved and however fast the machine was. A change that cannot apply mid-run restarts that method's jobs
// from scratch with the new settings; the session then forgets that method's earlier changes.
import { graphFromId, toy, makeGraph, Rng64, heuristics, fastRng, FAMILIES, DISTS } from './graph.js';
import { ALGOS, PRESETS, presetById, presetParams, isLive, checkParam, makeRun } from './search.js';

export const FORMAT = 'peak-memory-lab/session@1';
export const LIMITS = { budget: [100, 2000000], seeds: [1, 20], graphs: 60, jobs: 2400 };

// ---------------------------------------------------------------- graphs
export function buildGraph(spec) {
  if (spec.kind === 'toy') return toy(spec.sizes);
  if (spec.kind === 'random') return makeGraph(spec.family, spec.n, spec.dist, new Rng64(BigInt(spec.seed)));
  return graphFromId(spec.id);
}
export const graphKey = s => s.kind === 'toy' ? (s.sizes ? 'toy:' + s.sizes.join('-') : 'toy') : s.kind === 'random' ? `random:${s.family}:${s.n}:${s.dist}:${s.seed}` : s.id;
const PILOT_ID = /^(chain|pumpkin|layered|randwire|cells1|cells3)-n(\d+)-(uniform|skewed|shapes)-([tu]\d\d)$/;
// "layered-n50-skewed-t00" | "toy" | "toy:4-8-1-6-2-5-1-3" | "random:layered:50:skewed:12345"
export function parseGraph(text) {
  const s = String(text).trim();
  if (s === 'toy') return { kind: 'toy' };
  if (s.startsWith('toy:')) {
    const sizes = s.slice(4).split('-').map(Number);
    if (sizes.length !== 8 || sizes.some(x => !Number.isInteger(x) || x < 1 || x > 99)) throw new Error('toy sizes must be 8 whole numbers from 1 to 99, e.g. toy:4-8-1-6-2-5-1-3');
    return { kind: 'toy', sizes };
  }
  if (s.startsWith('random:')) {
    const [, family, n, dist, seed] = s.split(':');
    if (!FAMILIES.includes(family) || !DISTS.includes(dist) || !(Number(n) >= 4 && Number(n) <= 400) || !/^\d+$/.test(seed || '')) throw new Error(`random graphs are random:<family>:<ops>:<sizes>:<seed>, family one of ${FAMILIES.join(', ')}, sizes one of ${DISTS.join(', ')}`);
    return { kind: 'random', family, n: Number(n), dist, seed };
  }
  if (!PILOT_ID.test(s)) throw new Error(`"${s}" is not a pilot graph id (like layered-n50-skewed-t00), "toy", or random:<family>:<ops>:<sizes>:<seed>`);
  return { kind: 'pilot', id: s };
}
// The ten test graphs of one pilot cell, e.g. "layered-n24-skewed" -> t00..t09.
export const cellGraphs = cell => Array.from({ length: 10 }, (_, i) => parseGraph(`${cell}-t0${i}`));
// The random stream of a job depends on the graph and the seed index only.
const jobRng = (g, seed) => fastRng(Number(BigInt.asUintN(32, g.hash() ^ (BigInt(seed + 1) * 0x9E3779B97F4A7C15n))));

// ---------------------------------------------------------------- spec checking (files and the CLI are untrusted input)
const int = (x, [lo, hi], what) => { const v = Number(x); if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(`${what} must be a whole number from ${lo} to ${hi}`); return v; };
export function checkSpec(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('a session must be a JSON object');
  if (spec.format && spec.format !== FORMAT) throw new Error(`unknown session format "${spec.format}" (expected ${FORMAT})`);
  const graphs = (spec.graphs || []).map(g => typeof g === 'string' ? parseGraph(g) : parseGraph(graphKey(g)));
  if (!graphs.length) throw new Error('a session needs at least one graph');
  if (graphs.length > LIMITS.graphs) throw new Error(`at most ${LIMITS.graphs} graphs per session`);
  const budget = int(spec.budget, LIMITS.budget, 'budget (evaluations per run)'), seeds = int(spec.seeds, LIMITS.seeds, 'seeds');
  const keys = new Set(), methods = (spec.methods || []).map(m => {
    const p = presetById(m.preset);
    if (!p) throw new Error(`unknown method "${m.preset}" (methods: ${PRESETS.map(x => x.id).join(', ')})`);
    const key = String(m.key || m.preset);
    if (keys.has(key)) throw new Error(`method key "${key}" appears twice`);
    keys.add(key);
    const params = presetParams(p);
    for (const [k, v] of Object.entries(m.params || {})) params[k] = checkParam(p.algo, k, v);
    return { key, preset: p.id, algo: p.algo, params };
  });
  if (graphs.length * methods.length * seeds > LIMITS.jobs) throw new Error(`${graphs.length * methods.length * seeds} runs is more than the ${LIMITS.jobs} a session allows`);
  const changes = (spec.changes || []).map(c => {
    const m = methods.find(x => x.key === c.method);
    if (!m) throw new Error(`a change names method "${c.method}", which is not in the session`);
    return { method: m.key, graph: int(c.graph, [0, graphs.length - 1], 'change.graph'), seed: int(c.seed, [0, seeds - 1], 'change.seed'), atYield: int(c.atYield, [0, Number.MAX_SAFE_INTEGER], 'change.atYield'), param: c.param, value: checkParam(m.algo, c.param, c.value) };
  });
  return { format: FORMAT, graphs, budget, seeds, methods, changes, notes: typeof spec.notes === 'string' ? spec.notes.slice(0, 20000) : '' };
}

// ---------------------------------------------------------------- the session
const visible = (algo, p) => Object.fromEntries(ALGOS[algo].params.map(k => [k, p[k]]));  // settings a person can see and set
export function createSession(input) {
  const spec = checkSpec(input), t0 = Date.now();
  const graphs = spec.graphs.map(s => { const g = buildGraph(s), h = heuristics(g); return { spec: s, key: graphKey(s), g, ref: h.ref }; });
  const S = { budget: spec.budget, seeds: spec.seeds, graphs, methods: [], jobs: [], changes: [], log: [], notes: spec.notes, rate: 0, evals: 0, seq: 0 };
  const note = (kind, text, extra = {}) => { const ev = { id: ++S.seq, t: Date.now() - t0, kind, text, ...extra }; S.log.push(ev); return ev; };

  function startJob(m, gi, seed, cfg) {
    const G = graphs[gi];
    return { m, gi, seed, cfg, y: 0, done: false, pend: [], run: makeRun(G.g, m.algo, cfg, { refOrder: G.ref.order }, S.budget * G.g.n, jobRng(G.g, seed)) };
  }
  function jobsFor(m) {
    for (let gi = 0; gi < graphs.length; gi++) for (let seed = 0; seed < S.seeds; seed++) {
      const j = startJob(m, gi, seed, { ...m.initial });
      // a job started after live changes begins at the method's current settings: record that at its yield 0
      for (const k of Object.keys(m.params)) if (m.params[k] !== m.initial[k]) { j.cfg[k] = m.params[k]; S.changes.push({ method: m.key, graph: gi, seed, atYield: 0, param: k, value: m.params[k] }); }
      S.jobs.push(j);
    }
  }
  function addMethod({ key, preset, params }) {
    const p = presetById(preset);
    if (!p) throw new Error(`unknown method "${preset}"`);
    let k = key || p.id;
    for (let i = 2; !key && S.methods.some(m => m.key === k); i++) k = `${p.id}#${i}`;
    if (S.methods.some(m => m.key === k)) throw new Error(`method key "${k}" is taken`);
    if (graphs.length * (S.methods.length + 1) * S.seeds > LIMITS.jobs) throw new Error(`more than ${LIMITS.jobs} runs: remove a method or seeds first`);
    const full = presetParams(p);
    for (const [pk, v] of Object.entries(params || {})) full[pk] = checkParam(p.algo, pk, v);
    const m = { key: k, preset: p.id, algo: p.algo, params: full, initial: { ...full } };
    S.methods.push(m);
    jobsFor(m);
    return m;
  }
  function restart(m) {
    S.jobs = S.jobs.filter(j => j.m !== m);
    S.changes = S.changes.filter(c => c.method !== m.key);
    m.initial = { ...m.params };
    jobsFor(m);
  }
  const medianSteps = js => { const v = js.map(j => j.run.e.steps / graphs[j.gi].g.n).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };

  // build from the spec: methods first, then the recorded changes as pending per job
  for (const m of spec.methods) { S.methods.push({ ...m, initial: { ...m.params } }); jobsFor(S.methods[S.methods.length - 1]); }
  for (const c of spec.changes) {
    const j = S.jobs.find(x => x.m.key === c.method && x.gi === c.graph && x.seed === c.seed);
    if (j) { j.pend.push(c); S.changes.push(c); }
  }
  for (const j of S.jobs) j.pend.sort((a, b) => a.atYield - b.atYield);
  note('start', `${S.methods.length} methods × ${graphs.length} graph${graphs.length > 1 ? 's' : ''} × ${S.seeds} seed${S.seeds > 1 ? 's' : ''}, ${S.budget.toLocaleString('en-US')} evaluations each`);

  // one job forward by up to `k` yields; false once it has finished
  function advance(j, k) {
    const e = j.run.e, s0 = e.steps;
    for (let q = 0; q < k; q++) {
      while (j.pend.length && j.pend[0].atYield <= j.y) { const c = j.pend.shift(); j.cfg[c.param] = c.value; }
      j.y++;
      if (j.run.it.next().done) { j.done = true; break; }
    }
    S.evals += (e.steps - s0) / graphs[j.gi].g.n;
    return !j.done;
  }
  const active = () => S.jobs.filter(j => !j.done);
  // canonical order for readers: method (as listed), graph, seed; a restart re-creates jobs, so S.jobs itself is not ordered
  const ordered = () => S.jobs.slice().sort((a, b) => S.methods.indexOf(a.m) - S.methods.indexOf(b.m) || a.gi - b.gi || a.seed - b.seed);

  const api = {
    get budget() { return S.budget; }, get seeds() { return S.seeds; }, graphs, get methods() { return S.methods; }, get jobs() { return S.jobs; }, get log() { return S.log; },
    get notes() { return S.notes; }, set notes(v) { S.notes = String(v).slice(0, 20000); },
    active: () => S.jobs.some(j => !j.done),
    progress() {
      if (!S.jobs.length) return 1;
      let s = 0;
      for (const j of S.jobs) s += j.done ? 1 : Math.min(1, j.run.e.steps / j.run.e.budget);
      return s / S.jobs.length;
    },
    // Round-robin for about `ms` milliseconds (the lab); returns true while any job is still running.
    slice(ms = 12, chunk = 16) {
      const t = Date.now(), e0 = S.evals;
      let live = active();
      do { for (const j of live) advance(j, chunk); live = live.filter(j => !j.done); } while (live.length && Date.now() - t < ms);  // at least one round
      S.rate = 0.7 * S.rate + 0.3 * ((S.evals - e0) * 1000 / Math.max(1, Date.now() - t));  // evaluations per second, smoothed
      return live.length > 0;
    },
    // Every job to its end, one after another (headless). onJob(job index, total) after each job.
    runAll(onJob) {
      S.jobs.forEach((j, i) => { while (advance(j, 1 << 14)); if (onJob) onJob(i + 1, S.jobs.length, j); });
    },
    rate: () => S.rate,
    // ---- live control; each returns the log entry it made
    set(key, param, raw) {
      const m = S.methods.find(x => x.key === key);
      if (!m) throw new Error(`no method "${key}" in this session`);
      const value = checkParam(m.algo, param, raw), from = m.params[param];
      if (value === from) return null;
      const label = `${key}: ${param} ${from} → ${value}`;
      // a live change needs a running run to steer; once this method has finished, re-run it with the new setting
      if (!isLive(m.algo, param, from, value) || !S.jobs.some(j => j.m === m && !j.done)) {
        m.params[param] = value;
        restart(m);
        return note('restart', `${label} (method re-runs)`, { method: key, param, from, to: value });
      }
      m.params[param] = value;
      const at = [];
      for (const j of S.jobs) if (j.m === m && !j.done) {
        j.cfg[param] = value;
        S.changes.push({ method: key, graph: j.gi, seed: j.seed, atYield: j.y, param, value });
        at.push([j.gi, j.seed, j.run.e.steps / graphs[j.gi].g.n]);
      }
      return note('set', label, { method: key, param, from, to: value, at, x: medianSteps(S.jobs.filter(j => j.m === m)) });
    },
    add(method) { const m = addMethod(method); return note('add', `added ${m.key}`, { method: m.key }); },
    remove(key) {
      const m = S.methods.find(x => x.key === key);
      if (!m) return null;
      S.methods = S.methods.filter(x => x !== m); S.jobs = S.jobs.filter(j => j.m !== m); S.changes = S.changes.filter(c => c.method !== key);
      return note('remove', `removed ${key}`, { method: key });
    },
    setSeeds(n) {
      n = int(n, LIMITS.seeds, 'seeds');
      if (n === S.seeds) return null;
      if (graphs.length * S.methods.length * n > LIMITS.jobs) throw new Error(`more than ${LIMITS.jobs} runs`);
      const from = S.seeds;
      if (n < S.seeds) { S.jobs = S.jobs.filter(j => j.seed < n); S.changes = S.changes.filter(c => c.seed < n); S.seeds = n; }
      else {
        S.seeds = n;
        for (const m of S.methods) for (let gi = 0; gi < graphs.length; gi++) for (let seed = from; seed < n; seed++) {
          const j = startJob(m, gi, seed, { ...m.initial });
          for (const k of Object.keys(m.params)) if (m.params[k] !== m.initial[k]) { j.cfg[k] = m.params[k]; S.changes.push({ method: m.key, graph: gi, seed, atYield: 0, param: k, value: m.params[k] }); }
          S.jobs.push(j);
        }
      }
      return note('seeds', `seeds ${from} → ${n}`, { from, to: n });
    },
    setBudget(b) {
      b = int(b, LIMITS.budget, 'budget');
      if (b === S.budget) return null;
      const from = S.budget;
      S.budget = b;
      for (const m of S.methods) restart(m);
      return note('budget', `budget ${from.toLocaleString('en-US')} → ${b.toLocaleString('en-US')} evaluations (all runs restart)`, { from, to: b });
    },
    // ---- reading
    export(withResults = true) {
      const out = { format: FORMAT, graphs: graphs.map(G => G.key), budget: S.budget, seeds: S.seeds, methods: S.methods.map(m => ({ key: m.key, preset: m.preset, params: visible(m.algo, m.initial) })),
        changes: S.changes.slice().sort((a, b) => a.method < b.method ? -1 : a.method > b.method ? 1 : a.graph - b.graph || a.seed - b.seed || a.atYield - b.atYield), notes: S.notes };
      if (withResults) out.results = api.results();
      return out;
    },
    results: () => ordered().map(j => ({ method: j.m.key, graph: j.gi, seed: j.seed, done: j.done, best: j.run.e.best === Infinity ? null : j.run.e.best, evaluations: j.run.e.steps / graphs[j.gi].g.n,
      evalsAtBest: j.run.e.stepsAtBest / graphs[j.gi].g.n, trace: j.run.e.trace.map(([s, p]) => [s / graphs[j.gi].g.n, p]), order: j.run.e.bestOrder })),
    // What the lab draws, ~10 times a second: small, structured-clone friendly.
    snapshot(withOrders = graphs.length === 1) {
      return {
        t: Date.now() - t0, active: api.active(), progress: api.progress(), rate: S.rate, budget: S.budget, seeds: S.seeds, notes: S.notes,
        graphs: graphs.map(G => ({ key: G.key, n: G.g.n, ref: G.ref.peak, refLabel: G.ref.label })),
        methods: S.methods.map(m => ({ key: m.key, preset: m.preset, algo: m.algo, params: { ...m.params }, initial: { ...m.initial } })),
        jobs: ordered().map(j => ({ m: j.m.key, gi: j.gi, seed: j.seed, done: j.done, evals: j.run.e.steps / graphs[j.gi].g.n, best: j.run.e.best === Infinity ? null : j.run.e.best,
          atBest: j.run.e.stepsAtBest / graphs[j.gi].g.n, trace: j.run.e.trace.map(([s, p]) => [s / graphs[j.gi].g.n, p]), gens: j.run.stats.generations ?? null, order: withOrders ? j.run.e.bestOrder : null })),
        log: S.log.slice(-200), changes: S.changes.length,
      };
    },
  };
  return api;
}

// ---------------------------------------------------------------- summaries (shared by the lab's tables and the CLI)
// H = share of the headroom closed: (best heuristic - peak) / (best heuristic - optimum); null without headroom.
export const headroom = (ref, opt, peak) => opt !== null && opt !== undefined && ref > opt && peak !== null ? (ref - peak) / (ref - opt) : null;
// results: session.results() or a snapshot's jobs; graphs: [{ ref }]; optOf(gi) -> optimum or null; S = guide stats.
export function summarize(S, methods, jobs, graphs, optOf) {
  return methods.map(m => {
    const js = jobs.filter(j => j.m === m.key || j.method === m.key), per = [];
    for (let gi = 0; gi < graphs.length; gi++) {
      const xs = js.filter(j => (j.gi ?? j.graph) === gi && j.best !== null);
      if (!xs.length) continue;
      const opt = optOf(gi), hs = xs.map(j => headroom(graphs[gi].ref, opt, j.best)).filter(h => h !== null);
      per.push({ gi, best: S.median(xs.map(j => j.best)), h: hs.length ? S.mean(hs) : null, hs, hits: opt === null ? null : xs.filter(j => j.best === opt).length, runs: xs.length, atBest: S.median(xs.map(j => j.atBest ?? j.evalsAtBest)) });
    }
    const withH = per.filter(p => p.h !== null), hv = withH.map(p => p.h), runs = per.reduce((a, p) => a + p.runs, 0), known = per.filter(p => p.hits !== null);
    return { key: m.key, preset: m.preset, per, graphs: per.length, runs, best: per.length ? S.median(per.map(p => p.best)) : null,
      h: hv.length ? S.median(hv) : null, hLo: hv.length ? S.quantile(hv, 0.25) : null, hHi: hv.length ? S.quantile(hv, 0.75) : null, hMean: hv.length ? S.mean(hv) : null,
      hits: known.length ? known.reduce((a, p) => a + p.hits, 0) : null, hitRuns: known.reduce((a, p) => a + p.runs, 0), atBest: per.length ? S.median(per.map(p => p.atBest)) : null };
  });
}
