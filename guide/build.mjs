// node guide/build.mjs [resultsDir]
// Reads the C++ CSVs, checks the JavaScript toy simulator against them, aggregates (unit of analysis = instance),
// and writes guide/figures/*.svg plus guide/lab-data.json for the interactive lab (lab/). No result number is typed by hand.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const PM = require('./lib.js');
const FIG = require('./figures.js');
const S = PM.stats;
const dir = resolve(process.argv[2] || join(here, '..', 'results'));
const check = (cond, msg) => { if (!cond) { console.error('BUILD CHECK FAILED: ' + msg); process.exit(1); } };

function csv(name) {
  const p = join(dir, name);
  if (!existsSync(p)) return null;
  const lines = readFileSync(p, 'utf8').split('\n').filter(l => l.length);
  const head = lines[0].split(',');
  return lines.slice(1).map(l => { const c = l.split(','), o = {}; head.forEach((h, i) => o[h] = c[i]); return o; });
}
const num = x => Number(x);

// results/SHA256SUMS (written after a run, in results/: sha256sum *.csv run_log.txt > SHA256SUMS) turns the scan for
// silent disk damage into an exact check: every listed file must still have its recorded hash.
if (existsSync(join(dir, 'SHA256SUMS')))
  for (const line of readFileSync(join(dir, 'SHA256SUMS'), 'utf8').split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim());
    check(m, 'SHA256SUMS: bad line ' + line);
    check(existsSync(join(dir, m[2])) && createHash('sha256').update(readFileSync(join(dir, m[2]))).digest('hex') === m[1], `${m[2]} does not match SHA256SUMS: damaged or changed since the run`);
  }

// ---------------------------------------------------------------- 1. the JS toy simulator must equal the C++ output
{
  const orders = csv('e0_toy_orders.csv'), nodes = csv('e0_lattice_nodes.csv'), edges = csv('e0_lattice_edges.csv');
  check(orders && nodes && edges, 'e0 CSVs missing - run: peakmem run e0');
  const mine = PM.allOrders();
  check(orders.length === 90 && mine.length === 90, '90 legal orders expected');
  orders.forEach((r, i) => {
    const o = PM.ids(r.order.split(' '));
    check(o.join() === mine[i].join(), 'order enumeration differs at ' + i);
    check(PM.legal(o) && PM.peak(o) === num(r.peak) && PM.profile(o).join(' ') === r.profile, 'profile differs for ' + r.order);
  });
  const lat = PM.lattice(), maskOf = s => s === '-' ? 0 : PM.ids(s.split(' ')).reduce((m, v) => m | 1 << v, 0);
  check(nodes.length === 29 && lat.layers.flat().length === 29 && edges.length === 56 && lat.edges.length === 56, '29 done sets and 56 steps expected');
  const byId = {};
  nodes.forEach(r => { const m = maskOf(r.done); byId[r.node] = m; check(PM.live(m) === num(r.live), 'resting memory differs for ' + r.done); });
  edges.forEach(r => { const e = lat.edges.find(x => x.from === byId[r.from] && x.to === byId[r.to]); check(e && e.mem === num(r.mem) && PM.toy.NAMES[e.op] === r.op, 'step differs ' + r.from + '>' + r.to); });
  check(PM.pathsUnder(14) === 3 && PM.pathsUnder(13) === 2 && PM.pathsUnder(12) === 0, 'limit slider counts');
  const st = PM.stitch(PM.ids('In A1 B1 A2 B2 C1 C2 Mix'.split(' ')), PM.ids('In A1 A2 B1 C1 B2 C2 Mix'.split(' ')));
  check(PM.peak(st.child) === 13, 'stitch example must give 13');
  check(PM.peak(PM.resolveWindow(PM.ids('In C1 C2 B1 B2 A1 A2 Mix'.split(' ')), 3, 7)) === 14, 'window example must give 14');
  // statistics on known cases
  const w = S.wilcoxon([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  check(w.p > 0.004 && w.p < 0.006, 'Wilcoxon known case (W+ = 55, n = 10, p = 0.0051), got ' + w.p);
  check(S.wilcoxon([0, 0, 0]).p === 1 && S.a12([3, 4], [1, 2]) === 1 && S.a12([1], [1]) === 0.5, 'A12 / zero handling');
  check(S.holm([0.01, 0.04, 0.03]).map(x => x.toFixed(2)).join() === '0.03,0.06,0.06', 'Holm known case');
  check(S.hodgesLehmann([1, 2, 3]) === 2 && Math.abs(S.spearman([1, 2, 3, 4], [2, 4, 6, 9]) - 1) < 1e-12, 'Hodges-Lehmann / Spearman');
}

// ---------------------------------------------------------------- 2. aggregate
const D = { exps: {}, meta: { generated: 'from ' + dir.replace(/\\/g, '/').split('/').slice(-2).join('/') } };
const inst = {};
for (const r of csv('instances.csv') || []) inst[r.instance_id] = { cell: r.cell, family: r.family, n: num(r.n), dist: r.size_dist, role: r.role, opt: num(r.opt), ref: num(r.ref), lb: num(r.lb), lbTrap: num(r.lb_trap), states: num(r.dp_states), steps: num(r.dp_steps), exact: r.opt_status === 'exact' };
const H = (i, peak) => i.exact && i.ref > i.opt ? (i.ref - peak) / (i.ref - i.opt) : null;

// E1: headroom per family and size, and the exact wall
{
  const base = {}, rnd = {};
  for (const r of csv('baselines.csv') || []) (base[r.instance_id] ||= {})[r.method] = num(r.peak);
  for (const r of csv('e1_random.csv') || []) if (r.sampler === 'keys') rnd[r.instance_id] = num(r.q50);
  const groups = {};
  for (const [id, i] of Object.entries(inst)) if (i.role === 'test') (groups[i.family + '|' + i.n] ||= []).push(id);
  D.e1 = Object.entries(groups).map(([k, ids]) => {
    const [family, n] = k.split('|'), ex = ids.filter(id => inst[id].exact), ratio = m => ex.map(id => (m === 'random' ? rnd[id] : base[id][m]) / inst[id].opt);
    const q = v => v.length ? [S.median(v), S.quantile(v, 0.25), S.quantile(v, 0.75)] : null;
    const open = ids.filter(id => !inst[id].exact);
    return { family, n: num(n), total: ids.length, solved: ex.length, bestOf: q(ratio('best_of')), stock: q(ratio('stock')), layer: q(ratio('bfs')), random: q(ratio('random')),
      lbRatio: ex.length ? S.median(ex.map(id => inst[id].lb / inst[id].opt)) : null, headroomShare: ex.length ? ex.filter(id => inst[id].ref > inst[id].opt).length / ex.length : null,
      // certified bound (max of simple, forward trap, reverse trap): how close to the optimum where it is known, how far the heuristic sits above it where it is not
      trapRatio: ex.length ? S.median(ex.map(id => inst[id].lbTrap / inst[id].opt)) : null, trapTight: ex.length ? ex.filter(id => inst[id].lbTrap === inst[id].opt).length / ex.length : null,
      simpleTight: ex.length ? ex.filter(id => inst[id].lb === inst[id].opt).length / ex.length : null, refOverTrap: open.length ? S.median(open.map(id => inst[id].ref / inst[id].lbTrap)) : null,
      states: S.median(ids.map(id => inst[id].states)), dpEvals: S.median(ids.map(id => inst[id].steps / inst[id].n)) };
  });
  // per family (sizes pooled, solved test graphs): how often each bound equals the optimum, is within 5 %, or is further below
  D.e1bounds = ['pumpkin', 'layered', 'randwire', 'cells1', 'cells3'].map(family => {
    const ex = Object.values(inst).filter(i => i.role === 'test' && i.family === family && i.exact), parts = b => [ex.filter(i => b(i) === i.opt).length, ex.filter(i => b(i) !== i.opt && b(i) >= 0.95 * i.opt).length, ex.filter(i => b(i) < 0.95 * i.opt).length];
    return { family, graphs: ex.length, simple: parts(i => i.lb), trap: parts(i => i.lbTrap) };
  });
  D.cells = (csv('cells.csv') || []).map(r => ({ cell: r.cell, family: r.family, n: num(r.n), retained: r.retained === '1', headroom: num(r.mean_headroom_pct), withHeadroom: num(r.with_headroom), tests: num(r.test_instances), solved: num(r.solved_exactly) }));
  D.tiers = csv('tiers.csv') || [];
  D.toyBase = csv('e0_baselines.csv') || [];
}

// search experiments: per (size, method) the median over instances of the mean H over seeds
const perInst = {};  // exp -> n -> method -> instance -> [H per seed]
for (const exp of ['e2', 'e3', 'e4', 'e6', 'e5', 'e7']) {
  const runs = csv(exp + '_runs.csv');
  if (!runs) continue;
  const g = perInst[exp] = {}, hits = {}, gens = {};
  for (const r of runs) {
    const i = inst[r.instance_id], h = H(i, num(r.best_peak)), k = i.n + '|' + r.method;
    (hits[k] ||= []).push(num(r.best_peak) === i.opt ? 1 : 0);
    if (h !== null) (((g[i.n] ||= {})[r.method] ||= {})[r.instance_id] ||= []).push(h);
  }
  for (const r of csv(exp + '_stats.csv') || []) if (r.key === 'generations') (gens[inst[r.instance_id].n + '|' + r.method] ||= []).push(num(r.value));
  const out = D.exps[exp] = { rows: {}, extra: {} };
  for (const [n, methods] of Object.entries(g)) out.rows[n] = Object.entries(methods).map(([method, byInst]) => {
    const means = Object.values(byInst).map(S.mean);
    return { method, v: S.median(means), lo: S.quantile(means, 0.25), hi: S.quantile(means, 0.75), mean: S.mean(means), hit: S.mean(hits[n + '|' + method]), n: means.length, gens: gens[n + '|' + method] ? S.mean(gens[n + '|' + method]) : null };
  });
  for (const r of csv(exp + '_stats.csv') || []) { if (r.key === 'generations') continue; const k = inst[r.instance_id].n + '|' + r.method + '|' + r.key; (out.extra[k] ||= []).push(num(r.value)); }
  for (const k of Object.keys(out.extra)) out.extra[k] = S.mean(out.extra[k]);
}

// anytime curves: median over instances of the mean H over seeds, on a log grid of full evaluations
function anytime(exp, n, methods) {
  const trace = csv(exp + '_trace.csv'), runs = csv(exp + '_runs.csv');
  if (!trace || !runs) return null;
  const ids = new Set(runs.filter(r => inst[r.instance_id].n === n).map(r => r.instance_id));
  if (!ids.size) return null;
  const budget = num(runs.find(r => ids.has(r.instance_id)).budget_steps) / n, grid = [];
  for (let k = 0; k <= 24; k++) grid.push(Math.round(10 ** (Math.log10(8) + (Math.log10(budget) - Math.log10(8)) * k / 24)));
  const by = {};
  for (const r of trace) if (ids.has(r.instance_id) && methods.includes(r.method)) ((by[r.method] ||= {})[r.instance_id + '#' + r.run] ||= []).push([num(r.steps) / n, num(r.best_peak)]);
  return methods.filter(m => by[m]).map(m => ({ method: m, pts: grid.map(x => {
    const perI = {};
    for (const [key, tr] of Object.entries(by[m])) { const id = key.split('#')[0]; let best = tr[0][1]; for (const [e, p] of tr) if (e <= x) best = p; const h = H(inst[id], best); if (h !== null) (perI[id] ||= []).push(h); }
    return [x, S.median(Object.values(perI).map(S.mean))];
  }) }));
}
D.anytime = {
  e3_50: anytime('e3', 50, ['random_search', 'ls_insert_equal', 'beam_search', 'brkga_p128', 'ga_keys_p128', 'ga_ppx_p128']),
  e6_50: anytime('e6', 50, ['ga_ppx_p32', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'lns_only_peak10', 'lns_only_rndwin10']),
  e6_100: anytime('e6', 100, ['ga_ppx_p32', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'lns_only_peak10', 'lns_only_rndwin10']),
};

// E2 census, E3 redundancy, E4 diagnostic, E5 linkage
{
  const cen = {};
  for (const r of csv('e2_neigh.csv') || []) { const k = [inst[r.instance_id].n, r.state, r.neighbourhood, r.fitness].join('|'), c = cen[k] ||= [0, 0, 0]; c[0] += num(r.better); c[1] += num(r.equal); c[2] += num(r.worse); }
  D.census = Object.entries(cen).map(([k, parts]) => { const [n, state, nb, fit] = k.split('|'); return { n: num(n), state, nb, fit, parts }; });
  const red = {};
  for (const r of csv('e3_redundancy.csv') || []) { const c = red[inst[r.instance_id].n] ||= [[], []]; c[0].push(num(r.share_key_resample_no_change)); c[1].push(num(r.share_random_keys_at_optimum)); }
  D.redundancy = Object.entries(red).map(([n, c]) => ({ n: num(n), noChange: S.mean(c[0]), atOptimum: S.mean(c[1]) }));
  const px = {};
  for (const r of csv('e4_px.csv') || []) { const k = [r.family, inst[r.instance_id].n, r.source].join('|'), c = px[k] ||= { pairs: 0, gains: 0, shared: [], forced: [], multi: [], gainPct: [] };
    c.pairs += num(r.pairs); c.gains += num(r.strict_gain_pairs); c.shared.push(num(r.mean_shared_interior)); c.forced.push(num(r.forced_interior)); c.multi.push(num(r.multi_parent_peak) < num(r.best_parent_peak) ? 1 : 0); if (num(r.strict_gain_pairs)) c.gainPct.push(num(r.mean_gain_pct_when_gain)); }
  D.px = Object.entries(px).map(([k, c]) => { const [family, n, source] = k.split('|'); return { family, n: num(n), source, gainShare: c.pairs ? c.gains / c.pairs : 0, shared: S.mean(c.shared), forced: S.mean(c.forced), multiGain: S.mean(c.multi), gainPct: c.gainPct.length ? S.mean(c.gainPct) : 0, instances: c.shared.length }; });
  const link = {};
  for (const r of csv('e5_linkage.csv') || []) (link[r.instance_id] ||= []).push(r);
  const rnd = S.rng(5);
  D.linkage = Object.entries(link).map(([id, rows]) => {
    const col = k => rows.map(r => num(r[k])), n = Math.max(...rows.map(r => num(r.j))) + 1;
    const mantel = (a, b) => {  // rank correlation of two pair tables against a label-permutation null (1000 permutations)
      const obs = S.spearman(col(a), col(b)), tab = {}; rows.forEach(r => tab[r.i + ',' + r.j] = num(r[b])); let ge = 0;
      for (let k = 0; k < 1000; k++) { const perm = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
        const pb = rows.map(r => { const x = perm[num(r.i)], y = perm[num(r.j)]; return tab[Math.min(x, y) + ',' + Math.max(x, y)]; }); if (S.spearman(col(a), pb) >= obs) ge++; }
      return { rho: obs, p: (ge + 1) / 1001 };
    };
    const o = { id, n, empEdge: mantel('empirical', 'edge'), empComparable: mantel('empirical', 'comparable'), empStructural: mantel('empirical', 'structural'), learnedComparable: mantel('learned', 'comparable'), learnedEdge: mantel('learned', 'edge') };
    if (id === 'toy') { o.names = PM.toy.NAMES; for (const k of ['empirical', 'learned', 'structural', 'edge', 'comparable']) { o[k] = Array.from({ length: n }, () => Array(n).fill(0)); rows.forEach(r => o[k][num(r.i)][num(r.j)] = o[k][num(r.j)][num(r.i)] = num(r[k])); } }
    return o;
  });
}

// the six confirmatory contrasts, on the confirmatory tier (50 ops), fixed before the runs
{
  const C = [
    ['C1', 'leximax fitness', 'e2', 'ls_insert_lexi', 'ls_insert_equal', 'accept-equal peak-only'],
    ['C2', 'PX-peak stitching', 'e4', 'ga_px_p32', 'ga_ppx_p32', 'PPX crossover'],
    ['C3', 'exact window on the peak', 'e6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'random window'],
    ['C4a', 'linkage from the graph', 'e5', 'gom_structural_p32', 'gom_random_struct_p32', 'random groups, same sizes'],
    ['C4b', 'linkage learned', 'e5', 'gom_learned_p32', 'gom_random_learned_p32', 'random groups, same sizes'],
    ['Full', 'full method vs prior art', 'e7', 'gom_full', 'brkga_p32', 'BRKGA (REGAL-style)'],
  ];
  // H per (method, instance, seed) when only a fraction of the budget has been spent (exploratory view: at the full
  // budget most methods reach the optimum on these graphs, so differences show earlier)
  const earlyH = (exp, methods, frac) => {
    const runs = csv(exp + '_runs.csv'), trace = csv(exp + '_trace.csv'), out = {}, best = {};
    const cut = {};
    for (const r of runs) if (inst[r.instance_id].n === 50 && methods.includes(r.method)) cut[r.instance_id + '|' + r.method + '|' + r.run] = frac * num(r.budget_steps);
    for (const r of trace) { const k = r.instance_id + '|' + r.method + '|' + r.run; if (!(k in cut)) continue; if (!(k in best) || num(r.steps) <= cut[k]) best[k] = num(r.best_peak); }
    for (const [k, peak] of Object.entries(best)) { const [id, m] = k.split('|'), h = H(inst[id], peak); if (h !== null) ((out[m] ||= {})[id] ||= []).push(h); }
    return out;
  };
  // Section 6 of the design: a population method that completes fewer than 10 generations is flagged, not scored.
  const gensAt50 = (exp, m) => { const r = (D.exps[exp] && D.exps[exp].rows[50] || []).find(x => x.method === m); return r ? r.gens : null; };
  const rows = C.map(([id, label, exp, a, b, control]) => {
    const g = perInst[exp] && perInst[exp][50];
    if (!g || !g[a] || !g[b]) return { id, label, exp, a, b, control, decision: 'not run' };
    const short = [a, b].filter(m => gensAt50(exp, m) !== null && gensAt50(exp, m) < 10).map(m => ({ method: m, gens: gensAt50(exp, m) }));
    // rounded to 1e-9: the rank test needs exact zeros and exact ties, which raw floating-point means do not give
    const ids = Object.keys(g[a]).filter(k => g[b][k]), diffs = ids.map(k => Math.round((S.mean(g[a][k]) - S.mean(g[b][k])) * 1e9) / 1e9);
    const [lo, hi] = S.bootstrapDiff(ids.map(k => ({ a: g[a][k], b: g[b][k] })), 2000, 7);
    const a12 = S.median(ids.map(k => S.a12(g[a][k], g[b][k])));
    const e = earlyH(exp, [a, b], 0.1), eIds = Object.keys(e[a] || {}).filter(k => e[b] && e[b][k]);
    const [elo, ehi] = eIds.length ? S.bootstrapDiff(eIds.map(k => ({ a: e[a][k], b: e[b][k] })), 2000, 11) : [NaN, NaN];
    return { id, label, exp, a, b, control, n: ids.length, meanDiff: S.mean(diffs), hl: S.hodgesLehmann(diffs), lo, hi, p: S.wilcoxon(diffs).p, a12,
      meanA: S.mean(ids.map(k => S.mean(g[a][k]))), meanB: S.mean(ids.map(k => S.mean(g[b][k]))),
      early: eIds.length ? { diff: S.mean(eIds.map(k => S.mean(e[a][k]) - S.mean(e[b][k]))), lo: elo, hi: ehi, a: S.mean(eIds.map(k => S.mean(e[a][k]))), b: S.mean(eIds.map(k => S.mean(e[b][k]))) } : null,
      win: diffs.filter(d => d > 1e-12).length, tie: diffs.filter(d => Math.abs(d) <= 1e-12).length, loss: diffs.filter(d => d < -1e-12).length,
      short, decision: short.length ? 'not scored' : lo > 0 ? 'keep' : hi < 0.05 ? 'drop' : 'inconclusive' };
  });
  const tested = rows.filter(r => r.p !== undefined), adj = S.holm(tested.map(r => r.p));
  tested.forEach((r, i) => r.pHolm = adj[i]);
  D.contrasts = rows;
}
// E8: beyond the exact wall and real networks, scored against the best certified bound (the optimum where known)
{
  const graphs = csv('e8_graphs.csv'), runs = csv('e8_runs.csv');
  if (graphs && runs) {
    const G = {};
    for (const r of graphs) {
      const exact = r.opt_status === 'exact', bound = exact ? num(r.opt) : num(r.lb_trap);
      G[r.instance_id] = { id: r.instance_id, group: r.family === 'net' ? r.instance_id.replace(/^net-/, '') : r.instance_id.replace(/-(uniform|skewed|shapes)-t\d\d$/, ''), n: num(r.n), ref: num(r.ref), bound, exact };
    }
    const per = {};  // group|method -> graph -> best peak of every run
    for (const r of runs) { const g = G[r.instance_id]; ((per[g.group + '|' + r.method] ||= {})[g.id] ||= []).push(num(r.best_peak)); }
    D.e8 = { graphs: Object.values(G), rows: Object.entries(per).map(([k, byG]) => {
      const [group, method] = k.split('|'), hs = [], gaps = [];
      let certified = 0, runCount = 0;
      for (const [id, peaks] of Object.entries(byG)) {
        const g = G[id];
        for (const p of peaks) { runCount++; if (p === g.bound) certified++; }
        gaps.push(S.mean(peaks.map(p => (p - g.bound) / g.bound)));
        if (g.ref > g.bound) hs.push(S.mean(peaks.map(p => (g.ref - p) / (g.ref - g.bound))));  // a lower bound on the headroom closed
      }
      return { group, method, graphs: Object.keys(byG).length, h: hs.length ? [S.median(hs), S.quantile(hs, 0.25), S.quantile(hs, 0.75)] : null, withHeadroom: hs.length, certified: certified / runCount, gap: S.median(gaps) };
    }) };
  }
}
const log = existsSync(join(dir, 'run_log.txt')) ? readFileSync(join(dir, 'run_log.txt'), 'utf8') : '';
D.meta.seconds = [...log.matchAll(/^(e\d): ([\d.]+) s/gm)].map(m => [m[1], num(m[2])]);
D.meta.instances = Object.keys(inst).length;

// ---------------------------------------------------------------- 3. write the static figures
const round = (k, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v;
mkdirSync(join(here, 'figures'), { recursive: true });
PM.useLiteralColours(true);
let count = 0;
for (const [name, make] of Object.entries(FIG.all(PM, D))) {
  let out;
  try { out = make(); } catch (e) { check(false, 'figure ' + name + ' failed: ' + e.message); }
  for (const [i, s] of (Array.isArray(out) ? out : [out]).entries()) {
    if (!s) continue;
    check(s.startsWith('<svg') && s.endsWith('</svg>') && !s.includes('var(--') && !s.includes('NaN') && !s.includes('undefined'), 'figure ' + name + ' is not clean standalone SVG');
    writeFileSync(join(here, 'figures', name + (Array.isArray(out) ? '_' + (i + 1) : '') + '.svg'), PM.wrapStandalone(s));
    count++;
  }
}
// ---------------------------------------------------------------- 4. data for the interactive lab (lab/)
// Per run: the best peak on a fixed grid of budget fractions, stored as the gap to the optimum (-1 = no order yet).
// The lab recomputes rows, curves and contrasts from these numbers; lab/test checks that at the full budget they
// equal the numbers above exactly.
let labKB = 0;
{
  const GRID = Array.from({ length: 13 }, (_, k) => +(10 ** (-3 + k / 4)).toPrecision(4));
  const raw = csv('instances.csv') || [];
  const idx = Object.fromEntries(raw.map((r, i) => [r.instance_id, i]));
  const heur = ['stock', 'bfs', 'dfs_rpo', 'post_sinks', 'greedy_delta', 'greedy_small', 'best_of'];
  const base = {}, rq = {};
  for (const r of csv('baselines.csv') || []) (base[r.instance_id] ||= {})[r.method] = num(r.peak);
  for (const r of csv('e1_random.csv') || []) if (r.sampler === 'keys') rq[r.instance_id] = num(r.q50);
  const runs = {};
  for (const exp of ['e2', 'e3', 'e4', 'e6', 'e5', 'e7']) {
    const rr = csv(exp + '_runs.csv'), tr = csv(exp + '_trace.csv');
    if (!rr || !tr) continue;
    const traces = {};
    for (const r of tr) (traces[r.instance_id + '|' + r.method + '|' + r.run] ||= []).push([num(r.steps), num(r.best_peak)]);
    const out = runs[exp] = {};
    for (const r of rr) {
      const i = inst[r.instance_id], t = traces[r.instance_id + '|' + r.method + '|' + r.run] || [], budget = num(r.budget_steps);
      check(i.exact, 'tier graph without exact optimum: ' + r.instance_id);
      const gaps = GRID.map(f => { let best = -1; for (const [s, p] of t) if (s <= f * budget) best = p; return best < 0 ? -1 : best - i.opt; });
      check(gaps[GRID.length - 1] === num(r.best_peak) - i.opt, 'trace does not end at best_peak: ' + r.instance_id + ' ' + r.method + ' ' + r.run);
      const m = (out[i.n] ||= {})[r.method] ||= { budget: budget / i.n, inst: [], gaps: [] };
      let k = m.inst.indexOf(idx[r.instance_id]);
      if (k < 0) { k = m.inst.push(idx[r.instance_id]) - 1; m.gaps.push([]); }
      m.gaps[k].push(gaps);  // runs in file order, as the contrasts above see them
    }
  }
  const L = {
    grid: GRID, heur,
    inst: raw.map(r => [r.instance_id, r.family, num(r.n), r.size_dist, r.role, r.gen_seed, r.graph_hash, r.opt_status === 'exact' ? num(r.opt) : null, num(r.ref), num(r.lb), num(r.dp_states), num(r.edges), num(r.forced_cuts)]),
    base: raw.map(r => [...heur.map(h => base[r.instance_id] && base[r.instance_id][h] !== undefined ? base[r.instance_id][h] : null), rq[r.instance_id] ?? null]),
    runs, D,
  };
  const text = JSON.stringify(L, round);
  writeFileSync(join(here, 'lab-data.json'), text);
  labKB = text.length / 1024;
}
console.log(`guide built: ${count} figures, lab-data.json (${labKB.toFixed(0)} KB), ${D.meta.instances} instances, contrasts: ${D.contrasts.map(c => c.id + '=' + c.decision).join(' ')}`);
