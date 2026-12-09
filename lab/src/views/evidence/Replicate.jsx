// "Run it yourself": re-runs an experiment's two main methods in this browser, on the same graphs, and sets the live
// result beside the recorded C++ one. The browser port uses its own random numbers, so a live run is a fresh
// replication: expect the same direction and size, not the same digits. It uses the page's one live session (the Run
// view shows it too); replacing a session the reader started elsewhere asks first, inline.
import { useMemo, useState } from 'react';
import { DumbbellRows } from '../../charts.jsx';
import { Segmented, Icon, WinBar } from '../../ui.jsx';
import { useRun } from '../../run/RunContext.jsx';
import { FORMAT } from '../../core/engine.js';
import { pairStats } from '../../core/agg.js';
import { livePairs } from '../../core/beyond.js';
import { S, LAB, I, FULL, sgn } from '../../data.js';

// The session this page started last (kept across views: the session keeps running when the reader moves on).
let OURS = null;

// Evaluations per second of the browser port at 50 operations (measured with Node on one core, slowed by half for a
// worker on a busy page); larger graphs cost more per evaluation. Only for the time estimate shown before a run.
const RATE = { random: 3e5, greedy: 1e5, ls: 2e5, beam: 2.6e4, brkga: 1.4e5, ga: 1.2e5, window: 8e4 };
export function estimateSeconds(build) {
  let s = 0;
  for (const m of build.methods) {
    const algo = m.algo || (m.preset.startsWith('ls_') ? 'ls' : m.preset.startsWith('ga_') ? 'ga' : m.preset.startsWith('brkga') ? 'brkga' : m.preset.startsWith('lns_') ? 'window' : m.preset.startsWith('beam') ? 'beam' : 'random');
    for (const G of build.graphs) {
      const n = G.n || 50, rate = RATE[algo] * Math.pow(50 / n, 1.2) * (m.params && m.params.fitness === 'lexi' ? 0.6 : 1) * (m.params && m.params.window ? 0.45 : 1) / 1.5;
      s += build.seeds * build.budget / rate;
    }
  }
  return s;
}
const human = s => s < 90 ? `about ${Math.max(5, Math.round(s / 5) * 5)} seconds` : `about ${Math.round(s / 60)} minutes`;

// Recorded pilot runs of `methods` on experiment `exp` at size n, as replication graphs: H per seed at the full budget.
export function pilotGraphs(exp, n, methods, onlyCell) {
  const runs = LAB.runs[exp][n], first = runs[methods[0]], hOf = (inst, gap) => (inst.ref - inst.opt - gap) / (inst.ref - inst.opt);
  return first.inst.map(ii => I[ii]).filter(inst => inst.opt !== null && inst.ref > inst.opt && (!onlyCell || inst.id.startsWith(onlyCell))).map(inst => {
    const rec = {};
    for (const m of methods) { const R = runs[m], j = R ? R.inst.indexOf(inst.idx) : -1; rec[m] = j < 0 ? null : R.gaps[j].map(g => hOf(inst, g[FULL])); }
    return { key: inst.id, label: inst.id, n: inst.n, bound: inst.opt, rec };
  });
}

function statsOf(pairs, reps) {
  if (!pairs.length) return null;
  return pairStats(S, pairs.map(p => ({ inst: p.inst || { idx: p.gi }, a: p.a, b: p.b })), reps, 7);
}
const StatCells = ({ r }) => r ? <><td className="num">{r.meanA.toFixed(3)}</td><td className="num">{r.meanB.toFixed(3)}</td><td className="num">{sgn(r.meanDiff, 3)} <span className="muted">({sgn(r.lo, 3)} to {sgn(r.hi, 3)})</span></td><td className="num">{r.win}/{r.tie}/{r.loss}</td><td className="num">{r.n_graphs}</td></>
  : <td className="num" colSpan={5}>no graph with an order from both methods yet</td>;

// props: id (whose run), title, intro, sets [[id, label]] (optional), modes {quick, full}: {label, note}, build(mode, set) ->
//   { graphs [{key, label, n, bound, rec {methodKey: H[] | null}}], budget, seeds, methods [{key, preset, params, label}], pair [a, b] },
//   boundWord ('optimum' or 'certified lower bound')
export function Replicate({ id, title, intro, sets, build, boundWord = 'optimum', modes }) {
  const run = useRun(), [mode, setMode] = useState('quick'), [set, setSet] = useState(sets ? sets[0][0] : null), [asking, setAsking] = useState(false);
  const plan = useMemo(() => build(mode, set), [mode, set]), est = useMemo(() => estimateSeconds(plan), [plan]);
  const snap = run && run.snap, mine = OURS && OURS.id === id && run.sid === OURS.sid && snap ? OURS : null;
  const other = snap && !mine;
  const start = () => {
    const spec = { format: FORMAT, graphs: plan.graphs.map(G => G.key), budget: plan.budget, seeds: plan.seeds, methods: plan.methods.map(m => ({ key: m.key, preset: m.preset, params: m.params || {} })), notes: `Evidence view: ${title} (${mode === 'quick' ? modes.quick.label : modes.full.label}).` };
    OURS = { id, sid: run.sid + 1, mode, set, plan };
    run.start(spec);
    setAsking(false);
  };
  const shown = mine ? mine.plan : null, [a, b] = (shown || plan).pair, label = k => (shown || plan).methods.find(m => m.key === k).label;
  const recSeeds = ((shown || plan).graphs.map(G => G.rec[a]).find(Boolean) || []).length, seedWord = k => `${k} seed${k === 1 ? '' : 's'}`;
  const recPairs = useMemo(() => (shown || plan).graphs.filter(G => G.rec[a] && G.rec[b]).map((G, i) => ({ inst: { idx: i }, a: G.rec[a], b: G.rec[b] })), [shown, plan]);
  const rec = useMemo(() => statsOf(recPairs, 2000), [recPairs]);
  const live = useMemo(() => {
    if (!mine) return null;
    const ps = livePairs(snap.jobs, snap.graphs, a, b, gi => mine.plan.graphs[gi].bound);
    return { pairs: ps, r: statsOf(ps, snap.active ? 400 : 2000) };
  }, [mine, snap]);
  const pct = snap ? Math.round(100 * snap.progress) : 0;
  return (
    <div className="replicate">
      <p>{intro}</p>
      <div className="controls">{/* not sticky: these set the next run, and would cover the results while the reader scrolls */}
        <Segmented id={id + '-mode'} label="How much to run" value={mode} onChange={setMode} options={[['quick', modes.quick.label], ['full', modes.full.label]]} />
        {sets && <Segmented id={id + '-set'} label="Graphs" value={set} onChange={setSet} options={sets} />}
      </div>
      <p className="note">{mode === 'quick' ? modes.quick.note : modes.full.note} <b>{plan.methods.length} methods × {plan.graphs.length} graphs × {plan.seeds} seed{plan.seeds > 1 ? 's' : ''}</b>, {plan.budget.toLocaleString('en-US')} evaluations per run: {human(est)} on a typical laptop.</p>
      {!asking && <div className="row">
        <button type="button" className="primary" onClick={() => other ? setAsking(true) : start()}><Icon name={mine ? 'restart' : 'play'} />{mine ? 'Run again' : 'Run it in this browser'}</button>
        {mine && snap.active && <button type="button" onClick={() => run.paused ? run.resume() : run.pause()}><Icon name={run.paused ? 'play' : 'pause'} />{run.paused ? 'Resume' : 'Pause'}</button>}
        {mine && <a className="btn ghost" href="#lab">Watch it in the Run view<Icon name="right" /></a>}
      </div>}
      {asking && <div className="confirm" role="alertdialog" aria-labelledby={id + '-ask'}>
        <p id={id + '-ask'}><Icon name="info" />The page has one live session, and it holds {OURS && run.sid === OURS.sid ? 'another replication' : 'a race you started in the Run view'}: {snap.methods.length} methods on {snap.graphs.length} graph{snap.graphs.length > 1 ? 's' : ''}, {snap.active ? 'still running' : 'finished'}. Running this replaces it.</p>
        <div className="row"><button type="button" className="primary" onClick={start}>Replace it and run</button><button type="button" onClick={() => setAsking(false)}>Keep it</button></div>
      </div>}
      {mine && <div className="live">
        <div className="row live-state" role="status" aria-live="polite">
          <progress max={100} value={pct} aria-label="progress of the live run" />
          <span className="mono">{pct} %</span>
          <span>{snap.active ? (run.paused ? 'Paused' : `Running, ${Math.round(snap.rate).toLocaleString('en-US')} evaluations a second (${run.thread === 'worker' ? 'background thread' : 'main thread'})`) : 'Finished'}</span>
        </div>
        <table className="cmp">
          <thead><tr><th></th><th className="num">{label(a)}</th><th className="num">{label(b)}</th><th className="num">difference (95 % interval)</th><th className="num">better/same/worse</th><th className="num">graphs</th></tr></thead>
          <tbody>
            <tr><th scope="row">Recorded (C++), {seedWord(recSeeds)}</th><StatCells r={rec} /></tr>
            <tr><th scope="row">Live (this browser), {seedWord(mine.plan.seeds)}{snap.active ? ', so far' : ''}</th><StatCells r={live && live.r} /></tr>
          </tbody>
        </table>
        <p className="note">Headroom closed against the {boundWord} of each graph, mean over seeds, then over graphs. {snap.active ? 'Live numbers use the best order each run has found so far; they settle when every run has spent its budget.' : live && live.r && rec ? (Math.sign(live.r.meanDiff) === Math.sign(rec.meanDiff) ? 'The live run points the same way as the recorded one.' : 'The live run points the other way than the recorded one: with different random numbers, a small effect can flip; more seeds settle it.') : ''}</p>
        {live && live.r && <WinBar win={live.r.win} tie={live.r.tie} loss={live.r.loss} />}
        {live && live.pairs.length > 0 && <DumbbellRows xmin={Math.min(0, ...live.pairs.flatMap(p => [S.mean(p.a), S.mean(p.b)]))} xmax={1} ticks={[0, 0.25, 0.5, 0.75, 1]} xlabel="headroom closed per graph, live run, mean over seeds" labelWidth={250}
          series={[{ k: 'a', label: label(a), colour: 's1', shape: 'circle' }, { k: 'b', label: label(b), colour: 'neutral', shape: 'square' }, { k: 'r', label: `${label(a)}, recorded`, colour: 's1', shape: 'diamond' }]}
          rows={live.pairs.map(p => { const G = mine.plan.graphs[p.gi]; return { key: G.key, label: G.label, pts: { a: S.mean(p.a), b: S.mean(p.b), r: G.rec[a] ? S.mean(G.rec[a]) : null } }; })} />}
      </div>}
    </div>
  );
}
