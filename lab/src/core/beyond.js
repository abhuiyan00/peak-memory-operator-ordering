// Beyond the pilot: E8 (results/e8_*.csv) and the five studies of 2026-12 (studies/*), turned into the rows the Evidence
// view draws. Plain functions over parsed CSV rows, so the browser (raw imports, see beyond-data.js) and Node
// (test/beyond.test.mjs) run the very same code. S = PM.stats from guide/lib.js, passed in like core/agg.js does.

import { enumerateOrders, profileOf } from './graph.js';
// The project's CSV files have a header row and no quoted fields; a row with the wrong field count is refused.
export function parseCsv(text) {
  const lines = String(text).split(/\r?\n/).filter(l => l.length), head = lines[0].split(',');
  return lines.slice(1).map((l, i) => {
    const c = l.split(',');
    if (c.length !== head.length) throw new Error(`CSV row ${i + 2} has ${c.length} fields, the header ${head.length}`);
    const o = {};
    head.forEach((h, j) => { o[h] = c[j]; });
    return o;
  });
}
export const num = x => x === '' || x === undefined || x === null ? null : Number(x);
// Summary tables: numeric-looking fields become numbers (NaN and empty become null), everything else stays text.
const NUMERIC = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$|^NaN$/i;
export const numRows = rows => rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' ? null : NUMERIC.test(v) ? (Number.isNaN(Number(v)) ? null : Number(v)) : v])));

// ---------------------------------------------------------------- E8: scored against the optimum where the DP finished, else the trap bound
export function e8Graphs(rows) {
  return rows.map((r, idx) => {
    const exact = r.opt_status === 'exact';
    return { id: r.instance_id, idx, family: r.family, n: num(r.n), ref: num(r.ref), bound: exact ? num(r.opt) : num(r.lb_trap), exact,
      group: r.family === 'net' ? r.instance_id.replace(/^net-/, '') : r.instance_id.replace(/-(uniform|skewed|shapes)-t\d\d$/, '') };
  });
}
// "method|graph id" -> best peak of every run, in file order.
export function e8Runs(graphs, runRows) {
  const known = new Set(graphs.map(g => g.id)), m = new Map();
  for (const r of runRows) {
    if (!known.has(r.instance_id)) throw new Error(`run of unknown graph ${r.instance_id}`);
    const k = r.method + '|' + r.instance_id;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(num(r.best_peak));
  }
  return m;
}
const hClosed = (g, p) => (g.ref - p) / (g.ref - g.bound);  // a lower bound on the headroom closed where bound < opt
// Same rule as guide/build.mjs: per group and method, the median over graphs (with headroom) of the mean H over runs.
export function e8Rows(S, graphs, runMap) {
  const byId = new Map(graphs.map(g => [g.id, g])), per = new Map();
  for (const [k, peaks] of runMap) {
    const [method, id] = k.split('|'), g = byId.get(id), key = g.group + '|' + method;
    if (!per.has(key)) per.set(key, []);
    per.get(key).push({ g, peaks });
  }
  return [...per].map(([key, list]) => {
    const [group, method] = key.split('|'), hs = [], gaps = [];
    let certified = 0, runs = 0;
    for (const { g, peaks } of list) {
      for (const p of peaks) { runs++; if (p === g.bound) certified++; }
      gaps.push(S.mean(peaks.map(p => (p - g.bound) / g.bound)));
      if (g.ref > g.bound) hs.push(S.mean(peaks.map(p => hClosed(g, p))));
    }
    return { group, method, graphs: list.length, h: hs.length ? [S.median(hs), S.quantile(hs, 0.25), S.quantile(hs, 0.75)] : null, withHeadroom: hs.length, certified: certified / runs, gap: S.median(gaps) };
  });
}
// Graph-by-graph pairs of two methods in one group (graphs with headroom), in the shape pairStats (core/agg.js) takes.
export function e8Pairs(graphs, runMap, a, b, group) {
  const out = [];
  for (const g of graphs) {
    if (g.group !== group || !(g.ref > g.bound)) continue;
    const pa = runMap.get(a + '|' + g.id), pb = runMap.get(b + '|' + g.id);
    if (pa && pb) out.push({ inst: { id: g.id, idx: g.idx, family: g.family, n: g.n }, a: pa.map(p => hClosed(g, p)), b: pb.map(p => hClosed(g, p)) });
  }
  return out;
}

// ---------------------------------------------------------------- leximax-confirm (pre-registered): H against the trap bound, from raw peaks
export function lexiPairs(candRows, ctrlRows) {
  const group = rows => {
    const m = new Map();
    for (const r of rows) {
      if (!m.has(r.instance_id)) m.set(r.instance_id, { n: num(r.n), family: r.family, runs: [] });
      const ref = num(r.ref), lb = num(r.lb_trap);
      m.get(r.instance_id).runs.push({ seed: num(r.seed), h: (ref - num(r.best_peak)) / (ref - lb), gens: num(r.generations), time: num(r.time_s) });
    }
    for (const v of m.values()) v.runs.sort((x, y) => x.seed - y.seed);
    return m;
  };
  const A = group(candRows), Bm = group(ctrlRows), out = [];
  let idx = 0;
  for (const [id, a] of A) {
    const b = Bm.get(id);
    if (b) out.push({ inst: { id, idx: idx++, family: a.family, n: a.n }, a: a.runs.map(r => r.h), b: b.runs.map(r => r.h), gensA: a.runs.map(r => r.gens), gensB: b.runs.map(r => r.gens) });
  }
  return out;
}
// The verdict numbers exactly as the pre-registered analysis printed them (res/summary.txt).
export function lexiDocumented(text) {
  const block = name => { const i = text.indexOf('=== ' + name); if (i < 0) throw new Error(`summary has no ${name} section`); const j = text.indexOf('\n===', i + 4); return text.slice(i, j < 0 ? undefined : j); };
  const f = s => Number(s.replace('+', ''));
  const parse = (b, withP) => {
    const h = /mean H: candidate ([\d.]+), control ([\d.]+)/.exec(b), d = /mean ([+-][\d.]+), Hodges-Lehmann ([+-][\d.]+), 95% two-level bootstrap \[([+-][\d.]+), ([+-][\d.]+)\]/.exec(b), w = /win\/tie\/loss (\d+)\/(\d+)\/(\d+)/.exec(b);
    if (!h || !d || !w) throw new Error('summary section not in the expected format');
    const o = { meanDiff: f(d[1]), hl: f(d[2]), lo: f(d[3]), hi: f(d[4]), win: Number(w[1]), tie: Number(w[2]), loss: Number(w[3]) };
    if (withP) { const p = /exact p = ([\d.e+-]+)/.exec(b); o.p = p ? Number(p[1]) : null; }
    o.candH = Number(h[1]); o.ctrlH = Number(h[2]);
    return o;
  };
  const groups = b => [...b.matchAll(/n(\d+): median H cand ([\d.]+) ctrl ([\d.]+); median gap to bound cand ([\d.]+)% ctrl ([\d.]+)%; W\/T\/L (\d+)\/(\d+)\/(\d+); s\/run cand ([\d.]+) ctrl ([\d.]+) \(ratio ([\d.]+)\); gens\/run cand (\d+) ctrl (\d+)/g)]
    .map(m => ({ n: Number(m[1]), candH: Number(m[2]), ctrlH: Number(m[3]), candGap: Number(m[4]), ctrlGap: Number(m[5]), win: Number(m[6]), tie: Number(m[7]), loss: Number(m[8]), timeRatio: Number(m[11]), gensCand: Number(m[12]), gensCtrl: Number(m[13]) }));
  const P = block('PRIMARY'), v = /VERDICT: (\w+)/.exec(P), mg = /min generations (\d+)/.exec(P);
  return { primary: parse(P, true), s1: parse(block('S1'), false), s2: parse(block('S2'), false), verdict: v ? v[1] : null, minGens: mg ? Number(mg[1]) : null,
    groups: { primary: groups(P), s1: groups(block('S1')), s2: groups(block('S2')) } };
}

// ---------------------------------------------------------------- arena: arena / live peak of the same order
export function arenaSummary(rows) {
  const med = v => { const s = v.slice().sort((a, b) => a - b), i = (s.length - 1) / 2; return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2; };
  const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
  const R = rows.map(r => ({ id: r.instance_id, tier: r.tier, group: r.group, n: num(r.n), heurPeak: num(r.heur_peak), heurArena: num(r.heur_arena), bestPeak: num(r.best_peak), bestArena: num(r.best_arena),
    polishPeak: num(r.polish_peak), polishArena: num(r.polish_arena), source: r.best_source }));
  const ratio = (x, a, p) => x[a] / x[p], best = R.map(x => ratio(x, 'bestArena', 'bestPeak')), pol = R.map(x => ratio(x, 'polishArena', 'polishPeak'));
  const groups = [...new Set(R.map(x => x.group))].map(gname => {
    const xs = R.filter(x => x.group === gname), col = (a, p) => xs.map(x => ratio(x, a, p));
    return { group: gname, tier: xs[0].tier, graphs: xs.length,
      heur: [med(col('heurArena', 'heurPeak')), Math.max(...col('heurArena', 'heurPeak'))], best: [med(col('bestArena', 'bestPeak')), Math.max(...col('bestArena', 'bestPeak'))],
      polish: [med(col('polishArena', 'polishPeak')), Math.max(...col('polishArena', 'polishPeak'))],
      savePeak: mean(xs.map(x => (x.heurPeak - x.polishPeak) / x.heurPeak)), saveArena: mean(xs.map(x => (x.heurArena - x.polishArena) / x.heurArena)) };
  });
  return { graphs: R.length, rows: R, groups, bestMedian: med(best), bestMax: Math.max(...best), polishMedian: med(pol), polishMax: Math.max(...pol), notWorse: R.filter(x => x.polishArena <= x.heurArena).length };
}

// ---------------------------------------------------------------- fusion-search: peaks of stock, reorder only, fuse all, the joint choice
export function fusionRows(rows, alpha) {
  return rows.filter(r => num(r.alpha) === alpha).map(r => ({ graph: r.graph, group: r.group, n: num(r.n), edges: num(r.E), stock: num(r.stock), none: num(r.none), all: num(r.all), joint: num(r.joint), k: num(r.joint_k),
    enumOpt: num(r.enum_opt), peakOp: r.best_peak_op }));
}

// ---------------------------------------------------------------- cpsat: an own CP-SAT model on the 27 synthetic E8 graphs
export function cpsatSummary(rows) {
  const R = rows.map(r => ({ id: r.instance_id, n: num(r.n), ref: num(r.ref), lb: num(r.lb_trap), e8Best: num(r.e8_best), e8Method: r.e8_best_method, hint: num(r.hint_peak), status: r.status,
    peak: num(r.peak), bound: num(r.bound), time: num(r.time_s), gapE8: num(r.gap_e8_pct), gapCpsat: num(r.gap_cpsat_pct), boundGain: num(r.bound_gain), newBest: r.new_best === 'True' }));
  return { graphs: R.length, rows: R, optimal: R.filter(r => r.status === 'OPTIMAL').length, newBest: R.filter(r => r.newBest).length, boundGain: R.filter(r => r.boundGain > 0).length };
}

// ---------------------------------------------------------------- E0: every legal order of the toy, enumerated here and compared with the C++ run
// rows: results/e0_toy_orders.csv (order as step names, peak, profile). Counts orders whose peak and whole profile agree.
export function toyCheck(g, rows, enumerate = enumerateOrders) {
  const mine = new Map(enumerate(g).map(o => [o.map(v => g.name[v]).join(' '), profileOf(g, o)]));
  const mismatches = [];
  let same = 0;
  for (const r of rows) {
    const p = mine.get(r.order), rec = r.profile.split(' ').map(Number);
    if (p && Math.max(...p) === Number(r.peak) && p.length === rec.length && p.every((x, t) => x === rec[t])) same++;
    else mismatches.push(r.order);
  }
  const peaks = [...mine.values()].map(p => Math.max(...p)), min = Math.min(...peaks);
  return { orders: mine.size, recorded: rows.length, same, mismatches, minPeak: min, maxPeak: Math.max(...peaks), optCount: peaks.filter(x => x === min).length };
}

// ---------------------------------------------------------------- live runs paired graph by graph (same rule as the recorded contrasts)
// jobs: a session snapshot's jobs { m, gi, best }; graphs: [{ ref }]; boundOf(gi): optimum or certified bound.
// A graph enters only when both methods have an order there and the bound lies below the reference.
export function livePairs(jobs, graphs, a, b, boundOf) {
  const hs = (m, gi) => jobs.filter(j => j.m === m && j.gi === gi && j.best !== null).map(j => (graphs[gi].ref - j.best) / (graphs[gi].ref - boundOf(gi)));
  const out = [];
  graphs.forEach((G, gi) => {
    const lb = boundOf(gi);
    if (lb === null || lb === undefined || !(G.ref > lb)) return;
    const A = hs(a, gi), B = hs(b, gi);
    if (A.length && B.length) out.push({ gi, a: A, b: B });
  });
  return out;
}
// A study that reruns E8 methods must reproduce the E8 rows: same method, graph and seed give the same best peak.
// e8Rows: results/e8_runs.csv rows {instance_id, method, run, best_peak}; rows: a study's {config, instance_id, seed, best_peak}
export function reproCheck(e8Rows, rows) {
  const rec = new Map(e8Rows.map(r => [`${r.method}|${r.instance_id}|${r.run}`, Number(r.best_peak)]));
  const mismatches = rows.filter(r => rec.get(`${r.config}|${r.instance_id}|${r.seed}`) !== Number(r.best_peak));
  return { rows: rows.length, same: rows.length - mismatches.length, mismatches };
}
