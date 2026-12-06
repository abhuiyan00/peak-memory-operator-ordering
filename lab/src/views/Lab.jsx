// Run: the live console. One session (methods x graphs x seeds) runs in a background thread; every setting can be
// changed while it runs, and the whole session, changes included, saves to a file that cli/peaklab.mjs replays
// run for run. Layout: status bar on top (always visible), the rack of methods on the left, the live evidence on
// the right, then the graph itself, then the record (log, notes, session file, headless command).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, GraphScene, graphLayout, Terrain, terrainLayout } from '../scenes.jsx';
import { ProfileChart, LinesChart, StripChart } from '../charts.jsx';
import { Segmented, Slider, Select, Figure, c, Icon, WinBar, Verdict, CopyButton } from '../ui.jsx';
import { lowerBound, simulate, counterOf, FAMILIES, DISTS, heuristics } from '../core/graph.js';
import { exactOptIter, lattice, pathOf, countPaths, feasible, bottleneck } from '../core/exact.js';
import { buildGraph, parseGraph, graphKey, cellGraphs, summarize, headroom, FORMAT, checkSpec } from '../core/engine.js';
import { PRESETS, ALGOS, PARAMS, presetById, presetParams, isLive } from '../core/search.js';
import { hOf, pairStats } from '../core/agg.js';
import { useRun } from '../run/RunContext.jsx';
import { byId, LAB, S, FULL, famLong, style, shortName, fmtEvals, fixed, sgn } from '../data.js';

const SIZES_ALL = [24, 50, 100, 200], TAGS = [...Array.from({ length: 10 }, (_, i) => 't' + String(i).padStart(2, '0')), 'u00', 'u01', 'u02'];
const TIER_BUDGET = { 24: 10000, 50: 25000, 100: 100000 }, BUDGETS = [1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000];
const DEFAULT_METHODS = ['random_search', 'ls_insert_equal', 'ls_insert_lexi', 'beam_search', 'brkga_p32', 'ga_ppx_p32', 'ga_ppx_p32_lns10', 'lns_only_peak10'];
const EXACT_CAP = 250000, MAP_CAP = 15000, GRIDN = 44;
// One hue per idea; its control is dashed in the same hue (colour follows the method, never its rank).
const RACE = { random_search: ['neutral', false], greedy_multistart: ['neutral', true], ls_insert_lexi: ['s7', false], ls_insert_equal: ['s7', true], beam_search: ['ink2', false], brkga_p32: ['s2', false],
  ga_keys_p32: ['s4', false], ga_ppx_p32: ['s1', false], ga_px_p32: ['s3', false], ga_ppx_p32_lns10: ['s5', false], ga_ppx_p32_rndwin10: ['s5', true], lns_only_peak10: ['s8', false], lns_only_rndwin10: ['s8', true] };
const VARIANT_DASH = ['1.5 3.5', '8 3 2 3', '2 2'];  // the 2nd, 3rd, 4th copy of one method: same hue, a new line style
const defaultSpec = () => ({ format: FORMAT, graphs: ['randwire-n50-skewed-t00'], budget: 25000, seeds: 3, methods: DEFAULT_METHODS.map(preset => ({ preset })) });
const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
const mmss = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ---------------------------------------------------------------- naming, colour and line style of a method in the session
const copyIndex = (methods, m) => methods.filter(x => x.preset === m.preset).indexOf(m);
function changed(m) { const base = presetParams(presetById(m.preset)); return ALGOS[m.algo].params.filter(k => m.params[k] !== base[k]); }
const valueText = (k, v) => { const p = PARAMS[k]; if (p.kind === 'bool') return v ? 'on' : 'off'; if (p.kind === 'enum') return v; return String(v); };
export function methodLabel(methods, m) {
  const d = changed(m), i = copyIndex(methods, m);
  return shortName(m.preset) + (d.length ? ' · ' + d.map(k => `${k} ${valueText(k, m.params[k])}`).join(', ') : i > 0 ? ` · copy ${i + 1}` : '');
}
const looks = (methods, m) => { const [colour, dash] = RACE[m.preset] || [style(m.preset).colour, false], i = copyIndex(methods, m); return { colour, dash: i === 0 ? dash : VARIANT_DASH[Math.min(VARIANT_DASH.length - 1, i - 1)] }; };
const KeySwatch = ({ colour, dash }) => <span className={'key' + (dash === true ? ' dash' : dash ? ' dot3' : '')} style={{ background: dash ? undefined : c(colour), color: c(colour) }} />;

// ---------------------------------------------------------------- the selection of graphs, read back from the session
function selectionOf(keys) {
  const s = { src: 'pilot', fam: 'layered', n: 50, dist: 'skewed', tag: 't00', seed: '1', scope: 'one' };
  if (!keys || !keys.length) return s;
  const g = parseGraph(keys[0]);
  if (g.kind === 'toy') return { ...s, src: 'toy' };
  if (g.kind === 'random') return { ...s, src: 'random', fam: g.family, n: g.n, dist: g.dist, seed: g.seed };
  const m = /^(\w+)-n(\d+)-(\w+)-(\w+)$/.exec(g.id);
  return { ...s, fam: m[1], n: Number(m[2]), dist: m[3], tag: m[4], scope: keys.length > 1 ? 'cell' : 'one' };
}
function keysOf(sel) {
  if (sel.src === 'toy') return ['toy'];
  if (sel.src === 'random') return [`random:${sel.fam}:${sel.n}:${sel.dist}:${sel.seed}`];
  const cell = `${sel.fam}-n${sel.n}-${sel.dist}`;
  return sel.scope === 'cell' ? cellGraphs(cell).map(graphKey) : [`${cell}-${sel.tag}`];
}
const recordedOpt = key => { const x = byId.get(key); return x ? x.opt : null; };

// Run a generator a slice at a time so the page stays responsive; restarts when deps change.
function useSliced(make, deps) {
  const [st, setSt] = useState({ done: false, value: null, work: 0 });
  useEffect(() => {
    let stop = false, it;
    try { it = make(); } catch (e) { setSt({ done: true, value: null, error: e }); return; }
    if (!it) { setSt({ done: true, value: null }); return; }
    setSt({ done: false, value: null, work: 0 });
    const tick = () => {
      if (stop) return;
      const t0 = performance.now();
      let r, w = 0;
      while (performance.now() - t0 < 12) { r = it.next(); if (r.done) break; w = r.value; }
      if (r && r.done) setSt({ done: true, value: r.value, work: w }); else { setSt(s => ({ ...s, work: w })); setTimeout(tick, 0); }
    };
    setTimeout(tick, 0);
    return () => { stop = true; };
  }, deps);
  return st;
}
// Recorded C++ runs of a method on this very graph, at their own full budget.
function recorded(inst, method) {
  if (!inst) return null;
  for (const exp of ['e3', 'e2', 'e4', 'e6', 'e7', 'e5']) {
    const m = LAB.runs[exp] && LAB.runs[exp][inst.n] && LAB.runs[exp][inst.n][method];
    const j = m ? m.inst.indexOf(inst.idx) : -1;
    if (j < 0) continue;
    const peaks = m.gaps[j].map(gp => inst.opt + gp[FULL]), hs = m.gaps[j].map(gp => hOf(inst, gp[FULL])).filter(h => h !== null);
    return { exp, budget: m.budget, peak: S.median(peaks), h: hs.length ? S.median(hs) : null, hits: m.gaps[j].filter(gp => gp[FULL] === 0).length, runs: m.gaps[j].length };
  }
  return null;
}

// ---------------------------------------------------------------- curves: best so far against evaluations, for every method
// A point at x is drawn only once every run of the method has spent x evaluations, so a curve grows as its runs do.
function curves(snap, opts) {
  const B = snap.budget, grid = Array.from({ length: GRIDN }, (_, i) => 10 ** (Math.log10(B) * i / (GRIDN - 1)));
  const hGraphs = snap.graphs.map((G, gi) => opts[gi] !== null && G.ref > opts[gi]), useH = hGraphs.some(Boolean), multi = snap.graphs.length > 1;
  const bestAt = (j, x) => { let b = null; for (const [e, p] of j.trace) { if (e <= x * (1 + 1e-9)) b = p; else break; } return b; };
  const series = snap.methods.map(m => {
    const js = snap.jobs.filter(j => j.m === m.key), pts = [];
    for (const x of grid) {
      if (!js.length || js.some(j => !j.done && j.evals < x)) break;
      let v = null;
      if (useH) {
        const per = [];
        snap.graphs.forEach((G, gi) => { if (!hGraphs[gi]) return; const hs = js.filter(j => j.gi === gi).map(j => headroom(G.ref, opts[gi], bestAt(j, x))).filter(h => h !== null); if (hs.length) per.push(S.mean(hs)); });
        if (per.length) v = Math.max(-0.5, S.median(per));
      } else {
        const vals = js.map(j => { const b = bestAt(j, x); return b === null ? null : multi ? b / snap.graphs[j.gi].ref : b; });
        if (vals.every(b => b !== null)) v = S.median(vals);
      }
      if (v !== null) pts.push([x, v]);
    }
    return { key: m.key, label: methodLabel(snap.methods, m), ...looks(snap.methods, m), pts };
  });
  return { series, useH, multi, grid };
}

// ---------------------------------------------------------------- one setting of one method
function ParamControl({ m, k, onSet, running }) {
  const p = PARAMS[k], value = m.params[k], [draft, setDraft] = useState(value), timer = useRef(0), id = `p-${m.key}-${k}`.replace(/[^\w-]/g, '_');
  useEffect(() => setDraft(value), [value]);
  const commit = v => { clearTimeout(timer.current); timer.current = setTimeout(() => onSet(k, v), 250); };  // a drag sends one change, not fifty
  const live = isLive(m.algo, k, value, value), tag = !running ? <span className="tag plain">re-runs</span> : live ? <span className="tag live" title="Applies to the running runs at their next step"><Icon name="bolt" />live</span> : <span className="tag restart" title="Restarts this method's runs from zero with the same seeds"><Icon name="restart" />restarts</span>;
  let ctl;
  if (p.kind === 'bool') ctl = <label className="check" htmlFor={id}><input id={id} type="checkbox" checked={!!draft} onChange={e => { setDraft(e.target.checked); onSet(k, e.target.checked); }} />{draft ? 'on' : 'off'}</label>;
  else if (p.kind === 'enum') ctl = p.options.length <= 2 ? <div className="seg" role="group" aria-label={p.label}>{p.options.map(([v, t]) => <button key={v} id={`${id}-${v}`} type="button" aria-pressed={draft === v} onClick={() => { setDraft(v); onSet(k, v); }}>{t}</button>)}</div>
    : <select id={id} value={draft} onChange={e => { setDraft(e.target.value); onSet(k, e.target.value); }}>{p.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
  else ctl = <div className="val"><input id={id} type="range" min={p.min} max={p.max} step={p.step} value={draft} onChange={e => { const v = Number(e.target.value); setDraft(v); commit(v); }} aria-describedby={id + '-h'} /><output htmlFor={id}>{draft}</output></div>;
  return (
    <div className="param">
      <div className="ph">{p.kind === 'enum' && p.options.length <= 2 ? <span className="lab">{p.label}</span> : <label htmlFor={id}>{p.label}</label>}{tag}</div>
      {ctl}
      <div className="help" id={id + '-h'}>{p.help}{p.unit ? ` Unit: ${p.unit}.` : ''}</div>
    </div>
  );
}

// ---------------------------------------------------------------- the rack: one strip per method
function MethodStrip({ m, methods, jobs, row, open, setOpen, run, canRemove }) {
  const js = jobs.filter(j => j.m === m.key), done = js.filter(j => j.done).length, prog = js.length ? js.reduce((a, j) => a + (j.done ? 1 : Math.min(1, j.evals / (j.budget || 1))), 0) / js.length : 0;
  const lk = looks(methods, m), gens = js.map(j => j.gens).filter(g => g !== null), running = done < js.length, params = ALGOS[m.algo].params;
  return (
    <div className="mstrip" data-open={open} data-method={m.key}>
      <div className="mhead">
        <KeySwatch {...lk} />
        <span className="nm">{methodLabel(methods, m)}</span>
        <span className="acts">
          {params.length > 0 && <button type="button" aria-expanded={open} aria-label={`Settings of ${methodLabel(methods, m)}`} title="Settings" onClick={() => setOpen(open ? null : m.key)}><Icon name="gear" /></button>}
          <button type="button" aria-label={`Add a copy of ${methodLabel(methods, m)}`} title="Add a copy to compare settings" onClick={() => run.add({ preset: m.preset, params: Object.fromEntries(params.map(k => [k, m.params[k]])) })}><Icon name="dup" /></button>
          <button type="button" aria-label={`Remove ${methodLabel(methods, m)}`} title="Remove" disabled={!canRemove} onClick={() => run.remove(m.key)}><Icon name="trash" /></button>
        </span>
        <span className="sub">
          <span>{running ? `${done}/${js.length} runs done` : `${js.length} runs done`}</span>
          {row && row.best !== null && <span>best {fmtNum(row.best)}</span>}
          {row && row.h !== null && <span>H {fixed(row.h)}</span>}
          {gens.length > 0 && <span>gen {Math.round(S.median(gens))}</span>}
        </span>
      </div>
      <div className="mbar" aria-hidden="true"><i style={{ width: `${100 * prog}%`, background: c(lk.colour) }} /></div>
      {open && <div className="params" role="group" aria-label={`Settings of ${methodLabel(methods, m)}`}>
        {params.map(k => <ParamControl key={k} m={m} k={k} running={running} onSet={(key, v) => run.set(m.key, key, v)} />)}
        <p className="help" style={{ fontSize: 12.5, color: c('muted') }}>Live settings steer the running runs at their next step and leave a ◆ mark on the curve. A restart reruns this method from zero with the same seeds; its old curve stays as a faint line.</p>
      </div>}
      <div style={{ height: 8 }} />
    </div>
  );
}
const fmtNum = x => x === null || x === undefined ? '–' : Number.isInteger(x) ? x.toLocaleString('en-US') : x.toFixed(x < 10 ? 3 : 1);

function AddMenu({ run, onDone }) {
  const groups = ['Baselines', 'Evolutionary', 'Hybrids'];
  return (
    <div className="addmenu" role="group" aria-label="Add a method">
      {groups.map(gname => <div className="grp" key={gname}><span className="eyebrow">{gname}</span><div>
        {PRESETS.filter(p => (p.group || ALGOS[p.algo].group) === gname).map(p => <button key={p.id} type="button" className="sm" onClick={() => { run.add({ preset: p.id }); onDone(); }}><KeySwatch colour={(RACE[p.id] || [style(p.id).colour])[0]} dash={(RACE[p.id] || [])[1]} />{shortName(p.id)}</button>)}
      </div></div>)}
      <div><button type="button" className="ghost sm" onClick={onDone}>Close</button></div>
    </div>
  );
}

// ---------------------------------------------------------------- the graph(s) the session runs on
function GraphPicker({ sel, onPick, facts }) {
  const set = patch => onPick({ ...sel, ...patch });
  return (
    <div className="panel" aria-label="Graph">
      <div className="rack-head"><span className="eyebrow">Graph</span>{facts.hashOk !== null && <span className={'badge' + (facts.hashOk ? ' ok' : '')}><Icon name={facts.hashOk ? 'check' : 'x'} />{facts.hashOk ? 'same graph as the C++ run' : 'hash differs from the C++ run'}</span>}</div>
      <Segmented id="src" label="Source" value={sel.src} onChange={v => set({ src: v, ...(v === 'random' ? { seed: String(Math.floor(Math.random() * 2 ** 40)), n: Math.min(sel.n, 100) } : {}) })} options={[['pilot', 'Pilot graph'], ['toy', 'Toy kitchen'], ['random', 'New random']]} />
      {sel.src !== 'toy' && <div className="row" style={{ alignItems: 'flex-end' }}>
        <Select id="fam" label="Family" value={sel.fam} onChange={v => set({ fam: v })} options={FAMILIES.map(f => [f, famLong(f)])} />
        <Select id="n" label="Operations" value={String(sel.n)} onChange={v => set({ n: Number(v) })} options={(sel.src === 'pilot' ? SIZES_ALL : [12, 16, 20, 24, 32, 50, 100]).map(s => [String(s), String(s)])} />
        <Select id="dist" label="Tensor sizes" value={sel.dist} onChange={v => set({ dist: v })} options={DISTS.map(d => [d, d === 'shapes' ? 'CNN-like shapes' : d])} />
        {sel.src === 'pilot' && sel.scope === 'one' && <Select id="tag" label="Which graph" value={sel.tag} onChange={v => set({ tag: v })} options={TAGS.map(x => [x, (x[0] === 't' ? 'test ' : 'tuning ') + x.slice(1)])} />}
        {sel.src === 'random' && <button type="button" onClick={() => set({ seed: String(Math.floor(Math.random() * 2 ** 40)) })}>Draw another</button>}
      </div>}
      {sel.src === 'pilot' && <Segmented id="scope" label="Run on" value={sel.scope} onChange={v => set({ scope: v })} options={[['one', 'This graph'], ['cell', 'Its 10 test graphs']]} />}
      <dl className="facts">{facts.rows.map(([k, v]) => <FactRow key={k} k={k} v={v} />)}</dl>
      {facts.note && <p className="note">{facts.note}</p>}
    </div>
  );
}
const FactRow = ({ k, v }) => <><dt>{k}</dt><dd>{v}</dd></>;

// ---------------------------------------------------------------- the graph inspector (one graph): play any order through it
function Inspector({ gkey, g, refH, opt, optOrder, snap }) {
  const H0 = useMemo(() => heuristics(g), [g]);
  const best = useMemo(() => { const out = {}; if (snap && snap.graphs.length === 1 && snap.graphs[0].key === gkey) for (const j of snap.jobs) if (j.order && j.best !== null && (!out[j.m] || j.best < out[j.m].best)) out[j.m] = j; return out; }, [snap, gkey]);
  const orders = [...H0.list.map(h => [h.id, `${h.label}: peak ${h.peak}`, h.order]), ['best_of', `best heuristic (${refH.label}): peak ${refH.peak}`, refH.order]];
  if (optOrder) orders.push(['opt', `an optimal order: peak ${opt}`, optOrder]);
  for (const [k, j] of Object.entries(best)) { const m = snap.methods.find(x => x.key === k); if (m) orders.push(['run:' + k, `${methodLabel(snap.methods, m)}, best run: peak ${j.best}`, j.order]); }
  const [okey, setOkey] = useState('best_of'), cur = orders.find(o => o[0] === okey) || orders.find(o => o[0] === 'best_of'), order = cur[2];
  const counter = useMemo(() => counterOf(g, order), [g, order]);
  const peakAt = useMemo(() => { const p = counter.map(st => st.reduce((a, s) => a + s[1], 0)); return p.indexOf(Math.max(...p)); }, [counter]);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(4);
  useEffect(() => { setPlaying(false); setT(peakAt + 1); }, [g, okey, peakAt]);  // open at the most crowded moment
  useEffect(() => { if (!playing) return; const h = setInterval(() => setT(x => { if (x >= g.n) { setPlaying(false); return x; } return x + 1; }), 1000 / speed); return () => clearInterval(h); }, [playing, speed, g]);
  const tc = Math.min(t, counter.length), held = tc > 0 ? counter[tc - 1].reduce((a, s) => a + s[1], 0) : 0;
  const [view, setView] = useState('graph'), layout = useMemo(() => graphLayout(g), [g]);
  const map = useMemo(() => { if (view !== 'map') return null; const full = lattice(g, MAP_CAP); if (full) return { L: full, pruned: false }; const pr = lattice(g, MAP_CAP, refH.peak); return pr ? { L: pr, pruned: true } : { L: null }; }, [g, view]);
  const tl = useMemo(() => map && map.L ? terrainLayout(g, map.L) : null, [map]);
  const bestTo = useMemo(() => { if (!map || !map.L) return null; const b = new Array(map.L.nodes.length).fill(Infinity); b[0] = 0; for (const e of map.L.edges) b[e.to] = Math.min(b[e.to], Math.max(b[e.from], e.mem)); return b; }, [map]);
  const mapOpt = map && map.L ? bottleneck(map.L) : null, [limit, setLimit] = useState(null), lim = limit === null || !map || !map.L ? mapOpt : limit;
  useEffect(() => setLimit(null), [g]);
  const feas = useMemo(() => map && map.L && lim !== null ? feasible(map.L, lim) : null, [map, lim]);
  const mapPaths = map && map.L ? [optOrder && { nodes: pathOf(map.L, g, optOrder), colour: 's3' }, { nodes: pathOf(map.L, g, refH.order), colour: 's2' }, okey !== 'best_of' && okey !== 'opt' && { nodes: pathOf(map.L, g, order), colour: 's1' }].filter(p => p && p.nodes) : [];
  return (
    <section aria-labelledby="insp-t">
      <div className="sec-head"><span className="eyebrow">Inside the graph</span><h2 id="insp-t">Play any order through the network</h2>
        <p>Pick an order, including the best one each method has found so far, and watch which tensors sit in memory at each step. The order opens at its most crowded moment.</p></div>
      <div className="controls">
        <Segmented id="view" label="View" value={view} onChange={setView} options={[['graph', 'Network in 3D'], ['map', 'Map of done sets']]} />
        <Select id="order" label="Order to play" value={cur[0]} onChange={setOkey} options={orders.map(o => [o[0], o[1]])} />
        {view === 'map' && map && map.L && <Slider id="map-limit" label="Ceiling" min={mapOpt - 1} max={Math.max(...map.L.edges.map(e => e.mem))} value={lim} onChange={setLimit} />}
      </div>
      {view === 'graph' ? <>
        <Stage height={430} camera={{ position: [0, 3.5, 13], fov: 42 }} minDistance={2} maxDistance={60} label={`The network of ${g.n} operations in 3D`}>
          <GraphScene g={g} layout={layout} order={order} t={tc} held={held} />
        </Stage>
        <p className="note">Blue spheres hold a tensor in memory, yellow is the operation running now, grey ones are freed and pale ones have not run yet. Sphere size follows tensor size.</p>
      </> : map && map.L ? <>
        <Stage height={430} camera={{ position: [0, 6.2, 11.5], fov: 42 }} target={[0, 1.8, 0]} minDistance={2} maxDistance={60} label="Done sets as a terrain: steps done along the length, memory as height">
          <Terrain g={g} L={map.L} layout={tl} limit={lim} feas={feas} paths={mapPaths} bestTo={bestTo} />
        </Stage>
        <p className="msg" aria-live="polite">{map.L.nodes.length.toLocaleString('en-US')} done sets and {map.L.edges.length.toLocaleString('en-US')} roads{map.pruned ? `, keeping only roads up to the best heuristic's peak ${refH.peak}` : ''}. Under a ceiling of <b>{lim}</b>, {(() => { const k = countPaths(map.L, lim); return k ? <><b>{k > 1e6 ? k.toExponential(2) : k.toLocaleString('en-US')}</b> orders get through</> : <><b>no order</b> gets through; the lowest ceiling that still connects start and end is {mapOpt}, the optimum</>; })()}. Green: an optimal order; orange: the best heuristic{okey !== 'best_of' && okey !== 'opt' ? '; blue: the order you picked' : ''}.</p>
      </> : <p className="missing">This graph has more than {MAP_CAP.toLocaleString('en-US')} done sets even below the best heuristic's peak, too many to draw. That is the exact wall of E1. Try 24 operations, the toy, or a layered or cells graph.</p>}
      <div className="controls">
        <button type="button" className="primary" onClick={() => { if (t >= g.n) setT(0); setPlaying(!playing); }}><Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : t >= g.n ? 'Play again' : 'Play'}</button>
        <Slider id="step" label="Step" min={0} max={g.n} value={tc} onChange={v => { setPlaying(false); setT(v); }} format={v => `${v} of ${g.n}`} />
        <button type="button" onClick={() => { setPlaying(false); setT(peakAt + 1); }}>Jump to the peak</button>
        <Slider id="speed" label="Speed" min={1} max={20} value={speed} onChange={setSpeed} format={v => v + ' steps/s'} />
      </div>
      <ProfileChart g={g} order={order} limit={opt ?? undefined} limitLabel="optimum" playhead={tc > 0 ? tc - 1 : null} height={190} caption={`memory per step of the chosen order, peak ${simulate(g, order)}${opt !== null ? '; dashed line: the optimum' : ''}`} />
    </section>
  );
}

// ---------------------------------------------------------------- the record: save, load, replay headless
function SessionPanel({ run, snap, sel, onLoad }) {
  const [saved, setSaved] = useState(null), [msg, setMsg] = useState(''), [paste, setPaste] = useState(''), box = useRef(null), inIframe = (() => { try { return window.self !== window.top; } catch { return true; } })();
  const save = async () => { const s = await run.exportSession(); if (s) setSaved(JSON.stringify(s, null, 1)); };
  const load = text => {
    try { const spec = JSON.parse(text); checkSpec(spec); run.start(spec); onLoad(); setMsg(`Loaded: ${spec.methods.length} methods on ${spec.graphs.length} graph${spec.graphs.length > 1 ? 's' : ''}, replaying ${(spec.changes || []).length} recorded changes at their points.`); setPaste(''); }
    catch (e) { setMsg(`That file could not be loaded: ${e.message}.`); }
  };
  const download = () => { const url = URL.createObjectURL(new Blob([saved], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'peak-memory-session.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
  const variants = snap.methods.some(m => copyIndex(snap.methods, m) > 0);
  const fresh = ['node cli/peaklab.mjs run', sel.src === 'pilot' && sel.scope === 'cell' ? `--cell ${sel.fam}-n${sel.n}-${sel.dist}` : `--graph ${snap.graphs.map(G => G.key).join(',')}`, `--methods ${[...new Set(snap.methods.map(m => m.preset))].join(',')}`,
    ...snap.methods.filter(m => copyIndex(snap.methods, m) === 0).flatMap(m => changed(m).map(k => `--set ${m.preset}.${k}=${m.params[k]}`)), `--budget ${snap.budget}`, `--seeds ${snap.seeds}`].join(' ');
  return (
    <section aria-labelledby="sess-t">
      <div className="sec-head"><span className="eyebrow">Reproduce it</span><h2 id="sess-t">Save the session, replay it headless</h2>
        <p>A session file holds the graphs, the methods with their settings, every live change with the exact step it hit, and every run's result. The command-line runner replays it on the same engine and checks that every run comes out identical.</p></div>
      <div className="two">
        <div className="panel">
          <h3>This session</h3>
          <div className="row">
            <button type="button" className="primary" onClick={save}><Icon name="download" />Save session…</button>
            {saved && <CopyButton text={saved} label="Copy JSON" targetRef={box} />}
            {saved && !inIframe && <button type="button" className="sm" onClick={download}><Icon name="download" />Download file</button>}
          </div>
          {saved && <textarea ref={box} id="sess-out" className="mono" readOnly rows={7} aria-label="Session file" value={saved} style={{ fontSize: 12, background: c('panel') }} onFocus={e => e.target.select()} />}
          {saved && inIframe && <p className="note">Downloads are blocked inside this viewer, so copy the JSON into a file named <code>session.json</code>.</p>}
          <span className="lab">Replay it headless, from the <code>lab</code> folder</span>
          <div className="codebox"><code>node cli/peaklab.mjs run --session session.json --check</code><CopyButton text="node cli/peaklab.mjs run --session session.json --check" /></div>
          <span className="lab">Or start the same setup fresh, without the live changes</span>
          <div className="codebox"><code>{fresh}</code><CopyButton text={fresh} /></div>
          {variants && <p className="note">Copies of one method (variants) only travel in a session file; the fresh command runs each method once.</p>}
        </div>
        <div className="panel">
          <h3>Load a session</h3>
          <p className="note">A file saved here or written by <code>peaklab --out</code>. Loading replaces the running session and replays its recorded changes at their points.</p>
          <label className="btn" htmlFor="sess-file" style={{ alignSelf: 'flex-start' }}><Icon name="upload" />Choose a file…</label>
          <input id="sess-file" type="file" accept=".json,application/json" style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} onChange={e => { const f = e.target.files && e.target.files[0]; if (f) f.text().then(load); e.target.value = ''; }} />
          <label className="lab" htmlFor="sess-paste">or paste the JSON</label>
          <textarea id="sess-paste" rows={4} value={paste} onChange={e => setPaste(e.target.value)} placeholder='{"format": "peak-memory-lab/session@1", ...}' />
          <div className="row"><button type="button" disabled={!paste.trim()} onClick={() => load(paste)}><Icon name="play" />Replay pasted session</button></div>
          <p className="msg" role="status">{msg}</p>
        </div>
      </div>
    </section>
  );
}

const LOGICON = { start: 'play', set: 'bolt', restart: 'restart', add: 'plus', remove: 'trash', seeds: 'seeds', budget: 'budget' };

// ---------------------------------------------------------------- the view
export default function Lab() {
  const run = useRun(), snap = run.snap;
  useEffect(() => { if (run && !run.snap) run.start(defaultSpec()); }, []);  // open in a working state: the default race starts at once
  // what the reader picked is the truth at once; the session's snapshot catches up a moment later (quick changes must not undo each other)
  const derived = useMemo(() => selectionOf(snap && snap.graphs.map(G => G.key)), [snap && snap.graphs.map(G => G.key).join()]);
  const [local, setLocal] = useState(null), sel = local || derived;
  const pick = next => {
    const keys = keysOf(next), n = next.src === 'toy' ? 8 : next.n, was = sel.budget ?? (snap ? snap.budget : 25000);
    const budget = next.src === 'pilot' && next.n !== sel.n ? (TIER_BUDGET[n] || 10000) : was;
    if (keys.join() === keysOf(sel).join() && budget === was) return;  // the same graphs again: keep the running session
    setLocal({ ...next, budget });
    const methods = snap ? snap.methods.map(m => ({ key: m.key, preset: m.preset, params: Object.fromEntries(ALGOS[m.algo].params.map(k => [k, m.params[k]])) })) : defaultSpec().methods;
    run.start({ format: FORMAT, graphs: keys, budget, seeds: snap ? snap.seeds : 3, methods, notes: snap ? snap.notes : '' });
  };
  const setBudget = b => { setLocal(l => l && { ...l, budget: b }); run.budget(b); };

  // ---- the single graph, rebuilt here for the facts and the inspector
  const one = snap && snap.graphs.length === 1 ? snap.graphs[0].key : null;
  const g = useMemo(() => one ? buildGraph(parseGraph(one)) : null, [one]);
  const refH = useMemo(() => g ? heuristics(g).ref : null, [g]), inst = one ? byId.get(one) : null;
  const exact = useSliced(() => !g || (inst && (inst.opt !== null || inst.states > EXACT_CAP)) ? null : exactOptIter(g, refH.peak, true, EXACT_CAP), [g]);
  const computedOpt = exact.done && exact.value && exact.value.exact ? exact.value.opt : null;
  const optOrder = exact.done && exact.value && exact.value.exact && g && exact.value.order.length === g.n ? exact.value.order : null;
  const opts = useMemo(() => snap ? snap.graphs.map(G => { const r = recordedOpt(G.key); return r !== null ? r : G.key === one ? computedOpt : null; }) : [], [snap && snap.graphs.map(G => G.key).join(), computedOpt, one]);

  // ---- live numbers
  const cv = useMemo(() => snap ? curves(snap, opts) : null, [snap, opts]);
  const rows = useMemo(() => snap ? summarize(S, snap.methods, snap.jobs.map(j => ({ ...j, atBest: j.atBest })), snap.graphs, gi => opts[gi]) : [], [snap, opts]);
  // ghosts: the curve a method had before a restart, kept faint for comparison
  const [ghosts, setGhosts] = useState({}), seen = useRef({ id: 0, sid: -1 }), prev = useRef(null);
  useEffect(() => {
    if (!snap) return;
    const s = seen.current, lastId = snap.log.length ? snap.log[snap.log.length - 1].id : 0;
    if (run.sid !== s.sid) { s.sid = run.sid; s.id = lastId; setGhosts({}); prev.current = cv; return; }  // a new session: no ghosts
    const fresh = snap.log.filter(ev => ev.id > s.id);
    s.id = lastId;
    if (fresh.length && prev.current) {
      const add = {};
      for (const ev of fresh) {
        const keys = ev.kind === 'restart' ? [ev.method] : ev.kind === 'budget' ? snap.methods.map(m => m.key) : [];
        for (const k of keys) { const old = prev.current.series.find(x => x.key === k); if (old && old.pts.length) add[k] = { ...old, key: k + ':before', label: old.label + ' (before)', ghost: true }; }
        if (ev.kind === 'remove') add[ev.method] = null;
      }
      if (Object.keys(add).length) setGhosts(gh => { const out = { ...gh }; for (const [k, v] of Object.entries(add)) { if (v) out[k] = v; else delete out[k]; } return out; });
    }
    prev.current = cv;
  }, [snap]);

  // ---- keyboard: Space pauses and resumes
  useEffect(() => {
    const f = e => { if (e.key !== ' ' || typing(e) || (e.target && e.target.tagName === 'BUTTON')) return; e.preventDefault(); if (!run.snap || !run.snap.active) return; run.paused ? run.resume() : run.pause(); };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [run]);
  const [open, setOpen] = useState(null), [adding, setAdding] = useState(false), [cmp, setCmp] = useState([null, null]);
  const [notes, setNotes] = useState(''), notesTimer = useRef(0);
  useEffect(() => { if (snap) setNotes(snap.notes || ''); }, [snap && snap.graphs.map(G => G.key).join()]);

  if (!snap) return <section className="view-head"><span className="eyebrow">Run</span><h1>Starting the engine…</h1><p className="lede">The search engine is loading in a background thread.</p></section>;

  const pct = Math.round(100 * snap.progress), state = snap.active ? (run.paused ? 'Paused' : 'Running') : 'Finished', eta = snap.active && !run.paused && snap.progress > 0.03 ? snap.t * (1 - snap.progress) / snap.progress : null;
  const total = snap.jobs.length, doneRuns = snap.jobs.filter(j => j.done).length, multi = snap.graphs.length > 1;
  const rowOf = k => rows.find(r => r.key === k), byScore = rows.slice().sort((a, b) => (b.h ?? -Infinity) - (a.h ?? -Infinity) || (a.best ?? Infinity) - (b.best ?? Infinity));
  const series = [...cv.series, ...Object.values(ghosts).filter(gh => snap.methods.some(m => gh.key === m.key + ':before'))];
  const markers = snap.log.filter(ev => ev.kind === 'set').map(ev => { const s = cv.series.find(x => x.key === ev.method); if (!s) return null; let y = null; for (const p of s.pts) if (p[0] <= ev.x) y = p[1]; return { x: Math.max(1, ev.x), y, label: ev.text, colour: s.colour }; }).filter(Boolean);
  const ys = series.flatMap(s => s.pts.map(p => p[1])), useH = cv.useH;
  const ymin = useH ? Math.max(-0.5, Math.min(0, ...ys)) : ys.length ? Math.min(...ys) - (multi ? 0.02 : 1) : 0, ymax = useH ? 1 : ys.length ? Math.max(...ys) + (multi ? 0.02 : 1) : 1;
  const a = snap.methods.find(m => m.key === cmp[0]) || snap.methods[0], b = snap.methods.find(m => m.key === cmp[1] && m.key !== (a && a.key)) || snap.methods.find(m => m !== a);
  const factRows = g ? [['Operations', g.n], ['Edges', g.edges()], ['Best heuristic', `${refH.peak} (${refH.label})`],
    ['Optimum', opts[0] !== null ? `${opts[0]}${inst && inst.opt !== null ? ' (recorded)' : ' (computed here)'}` : exact.done ? 'unknown: beyond the exact wall' : `computing… ${fmtEvals(exact.work || 0)} done sets`],
    ['Headroom', opts[0] !== null ? (refH.peak > opts[0] ? `${refH.peak - opts[0]} (${Math.round(100 * (refH.peak - opts[0]) / opts[0])} % above the optimum)` : 'none: the heuristic is optimal') : 'n/a'], ['Lower bound', lowerBound(g)]]
    : [['Graphs', `${snap.graphs.length} test graphs of ${sel.fam}, ${sel.n} ops, ${sel.dist}`], ['With headroom', `${snap.graphs.filter((G, gi) => opts[gi] !== null && G.ref > opts[gi]).length} of ${snap.graphs.length} (the others are already optimal under the best heuristic)`]];
  const facts = { rows: factRows, hashOk: inst ? g.hash().toString() === inst.hash : null, note: inst && inst.opt === null ? 'The pilot\'s exact solver hit its cap of 500,000 done sets here: beyond the exact wall, where a search method has to earn its place.' : !g ? 'Each curve is the median over graphs of the mean over seeds, as in the experiments.' : g && !useH && opts[0] !== null ? 'The best heuristic is already optimal on this graph, so the chart shows raw peaks.' : null };

  return (
    <>
      <section className="view-head">
        <span className="eyebrow">Run · live searches</span>
        <h1>Race the searches, change them while they run</h1>
        <p className="lede">Every method here is the pilot's own, ported to the browser with its recorded settings. Change a setting mid-run and the curves react within a second; save the session and the command-line runner replays it run for run.</p>
      </section>

      <div className="statusbar" role="region" aria-label="Run status">
        <span className="state" role="status"><span className={'dot ' + (state === 'Running' ? 'live' : state === 'Paused' ? 'paused' : '')} aria-hidden="true" />{state} <span className="num mono">{pct} %</span></span>
        <div className="progress" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>
        <div className="readouts">
          <div className="readout"><span className="k">Runs</span><span className="v">{doneRuns}<small>/{total}</small></span></div>
          <div className="readout"><span className="k">Evals/s</span><span className="v">{snap.active ? fmtEvals(snap.rate) : '–'}</span></div>
          <div className="readout"><span className="k">Left</span><span className="v">{eta !== null ? mmss(eta) : '–'}</span></div>
        </div>
        <span className="spacer" />
        <div className="row" style={{ gap: 8 }}>
          {snap.active && <button type="button" onClick={() => (run.paused ? run.resume() : run.pause())} aria-keyshortcuts="Space"><Icon name={run.paused ? 'play' : 'pause'} />{run.paused ? 'Resume' : 'Pause'}</button>}
          <button type="button" className={snap.active ? '' : 'primary'} onClick={() => run.start({ format: FORMAT, graphs: snap.graphs.map(G => G.key), budget: snap.budget, seeds: snap.seeds, notes: snap.notes, methods: snap.methods.map(m => ({ key: m.key, preset: m.preset, params: Object.fromEntries(ALGOS[m.algo].params.map(k => [k, m.params[k]])) })) })}><Icon name="restart" />Run again</button>
        </div>
      </div>
      {run.error && <div className="banner" role="alert"><Icon name="info" /><span style={{ flex: 1 }}>{run.error}</span><button type="button" className="sm ghost" onClick={run.dismiss}>Dismiss</button></div>}
      {run.thread === 'main' && <div className="banner info"><Icon name="info" />This page may not start background threads here, so the searches share the page's thread. They finish all the same, a little slower.</div>}

      <div className="runlayout">
        <div className="rack">
          <GraphPicker sel={sel} onPick={pick} facts={facts} />
          <div className="panel">
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <Select id="budget" label="Budget per run (evaluations)" value={String(snap.budget)} onChange={v => setBudget(Number(v))} options={[...new Set([...BUDGETS, snap.budget])].sort((x, y) => x - y).map(x => [String(x), x.toLocaleString('en-US') + (g && x === TIER_BUDGET[g.n] ? ' (pilot)' : '')])} />
              <Select id="seeds" label="Seeds" value={String(snap.seeds)} onChange={v => run.seeds(Number(v))} options={Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)])} />
            </div>
            <p className="note">One evaluation is one full order simulated; exact-solver work inside beam search and the window step is charged in the same unit. A new budget restarts every run; more seeds add runs and leave the others alone.</p>
          </div>
          <div className="rack-head"><h2 className="h3">Methods <span className="muted num" style={{ fontSize: 15 }}>{snap.methods.length}</span></h2>{!adding && <button type="button" className="sm" onClick={() => setAdding(true)}><Icon name="plus" />Add method</button>}</div>
          {adding && <AddMenu run={run} onDone={() => setAdding(false)} />}
          {snap.methods.map(m => <MethodStrip key={m.key} m={m} methods={snap.methods} jobs={snap.jobs.map(j => ({ ...j, budget: snap.budget }))} row={rowOf(m.key)} open={open === m.key} setOpen={setOpen} run={run} canRemove={snap.methods.length > 1} />)}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 26, minWidth: 0 }}>
          <Figure title={useH ? (multi ? 'Headroom closed, median over graphs' : 'Headroom closed by the best order so far') : multi ? 'Best peak relative to the best heuristic' : 'Best peak so far'}
            caption={<>Median over {multi ? 'graphs of the mean over seeds' : 'seeds'}. {useH ? '1 is the exact optimum, 0 the best production heuristic. ' : ''}◆ marks a live setting change (hover it); a faint dotted line is a method's curve before its last restart.</>}
            table={() => <table><thead><tr><th>Method</th>{cv.grid.filter((_, i) => i % 8 === 7 || i === GRIDN - 1).map(x => <th className="num" key={x}>{fmtEvals(x)}</th>)}</tr></thead>
              <tbody>{cv.series.map(s => <tr key={s.key}><td>{s.label}</td>{cv.grid.filter((_, i) => i % 8 === 7 || i === GRIDN - 1).map(x => { const p = s.pts.find(q => q[0] === x); return <td className="num" key={x}>{p ? (useH || multi ? p[1].toFixed(3) : p[1]) : '…'}</td>; })}</tr>)}</tbody></table>}>
            {ys.length ? <LinesChart series={series} step xlog xmin={1} xmax={snap.budget} ymin={ymin} ymax={ymax} markers={markers}
              yticks={useH ? [-0.5, 0, 0.25, 0.5, 0.75, 1].filter(v => v >= ymin) : undefined} xticks={[1, 10, 100, 1000, 10000, 100000, 1000000].filter(x => x <= snap.budget)} xfmt={fmtEvals} yfmt={useH || multi ? v => v.toFixed(2) : v => String(Math.round(v))}
              xlabel="evaluations spent (log scale)" ylabel={useH ? 'headroom closed (1 = optimum, 0 = best heuristic)' : multi ? 'best peak ÷ best heuristic (lower is better)' : 'peak memory (lower is better)'} height={330} /> : <p className="missing">The first orders are being scored…</p>}
          </Figure>

          <div className="tablebox">
            <table>
              <thead><tr><th>Method</th><th className="num">Best peak</th><th className="num">Headroom closed</th>{multi && <th className="num">Middle half</th>}<th className="num">Reached optimum</th><th className="num">Evals to best</th>{inst && <th className="num">C++ on this graph</th>}</tr></thead>
              <tbody>{byScore.map(r => {
                const m = snap.methods.find(x => x.key === r.key), lk = looks(snap.methods, m), rec = inst && copyIndex(snap.methods, m) === 0 && changed(m).length === 0 ? recorded(inst, m.preset) : null;
                return <tr key={r.key} data-method={r.key}>
                  <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><KeySwatch {...lk} />{methodLabel(snap.methods, m)}</span></td>
                  <td className="num">{fmtNum(r.best)}</td><td className="num">{r.h !== null ? fixed(r.h) : '–'}</td>{multi && <td className="num">{r.h !== null ? `${fixed(r.hLo)} to ${fixed(r.hHi)}` : '–'}</td>}
                  <td className="num">{r.hits !== null ? `${r.hits} of ${r.hitRuns}` : '–'}</td><td className="num">{r.atBest !== null ? fmtEvals(r.atBest) : '–'}</td>
                  {inst && <td className="num">{rec ? `${rec.h !== null ? fixed(rec.h) : rec.peak} at ${fmtEvals(rec.budget)}` : '–'}</td>}
                </tr>; })}</tbody>
            </table>
          </div>

          {snap.methods.length >= 2 && a && b && <Compare snap={snap} opts={opts} a={a} b={b} setCmp={setCmp} />}
        </div>
      </div>

      {g && <Inspector gkey={one} g={g} refH={refH} opt={opts[0]} optOrder={optOrder} snap={snap} />}
      {!g && <p className="missing">Pick a single graph to play orders through it in 3D; on a set of graphs the lab shows the summary above.</p>}

      <div className="two">
        <section aria-labelledby="log-t">
          <div className="sec-head"><span className="eyebrow">What happened</span><h2 id="log-t">Event log</h2></div>
          <div className="log" role="log" aria-live="polite">
            {snap.log.slice().reverse().map((ev, i) => <div key={snap.log.length - i}><time>{mmss(ev.t)}</time><Icon name={LOGICON[ev.kind] || 'info'} /><span>{ev.text}{ev.kind === 'set' ? <span className="muted"> at {fmtEvals(ev.x)} evaluations</span> : null}</span></div>)}
          </div>
        </section>
        <section aria-labelledby="notes-t">
          <div className="sec-head"><span className="eyebrow">Your notes</span><h2 id="notes-t">Lab notebook</h2></div>
          <label className="lab" htmlFor="notes">What you tried and why; saved with the session file.</label>
          <textarea id="notes" rows={8} value={notes} onChange={e => { const v = e.target.value; setNotes(v); clearTimeout(notesTimer.current); notesTimer.current = setTimeout(() => run.notes(v), 400); }} placeholder="e.g. Raised the window to 14 at 5k evaluations: the GA reached the optimum on 3 of 3 seeds instead of 1 of 3." />
        </section>
      </div>

      <SessionPanel run={run} snap={snap} sel={sel} onLoad={() => setLocal(null)} />
      <div className="next"><span className="note">Next:</span><a className="btn" href="#experiments">How the recorded runs came out</a><a className="btn" href="#notes">Run it headless</a></div>
    </>
  );
}

// ---------------------------------------------------------------- paired comparison of two methods in this session
function Compare({ snap, opts, a, b, setCmp }) {
  const ready = [a, b].every(m => snap.jobs.filter(j => j.m === m.key).every(j => j.done));
  const r = useMemo(() => {
    if (!ready) return null;
    const pairs = [];
    snap.graphs.forEach((G, gi) => {
      const hs = k => snap.jobs.filter(j => j.m === k && j.gi === gi).map(j => headroom(G.ref, opts[gi], j.best)).filter(h => h !== null);
      const ha = hs(a.key), hb = hs(b.key);
      if (ha.length && hb.length) pairs.push({ inst: { id: G.key, family: G.key.split('-')[0], idx: gi }, a: ha, b: hb });
    });
    return pairs.length ? pairStats(S, pairs) : { n_graphs: 0 };
  }, [ready, snap, opts, a.key, b.key]);
  const opt = m => [m.key, methodLabel(snap.methods, m)];
  return (
    <section aria-labelledby="cmp-t" style={{ gap: 12 }}>
      <div className="sec-head"><span className="eyebrow">Compare</span><h2 className="h3" id="cmp-t">Is A better than B here?</h2></div>
      <div className="controls">
        <Select id="cmp-a" label="Method A" value={a.key} onChange={v => setCmp([v, b.key === v ? null : b.key])} options={snap.methods.map(opt)} />
        <Select id="cmp-b" label="Method B" value={b.key} onChange={v => setCmp([a.key, v])} options={snap.methods.filter(m => m !== a).map(opt)} />
      </div>
      {!ready ? <p className="missing">Waiting for both methods to finish their runs, so the comparison is made at equal budget.</p>
        : !r.n_graphs ? <p className="missing">No graph here has headroom (the best heuristic is already optimal), so there is nothing to close and nothing to compare.</p>
          : <div className="two">
            <div className="card" style={{ gap: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><Verdict decision={r.decision} /><span className="mono note">{r.n_graphs} graph{r.n_graphs > 1 ? 's' : ''} × {snap.seeds} seeds</span></div>
              <p className="idea-read">A closes <b>{Math.abs(r.meanDiff).toFixed(3)}</b> {r.meanDiff >= 0 ? 'more' : 'less'} of the headroom than B (95 % interval {sgn(r.lo, 3)} to {sgn(r.hi, 3)}). {r.decision === 'keep' ? 'The whole interval is above zero.' : r.decision === 'drop' ? 'The interval stays below the minimum effect of +0.05.' : 'The interval spans the decision bounds, so this stays open.'}{r.n_graphs === 1 ? ' With one graph the interval covers seed noise only.' : ''}</p>
              {r.n_graphs > 1 && <WinBar win={r.win} tie={r.tie} loss={r.loss} />}
              <p className="note">Same statistics as the thesis contrasts (two-level bootstrap, graphs then seeds; pilot rule: keep if the interval is above 0, drop if below +0.05). Exploratory: not declared before the run.</p>
            </div>
            {r.n_graphs > 1 ? <StripChart pairs={r.pairs} xlabel="headroom closed, A minus B, one dot per graph" /> : <div className="card"><dl className="facts"><dt>A, mean over seeds</dt><dd>{fixed(r.meanA, 3)}</dd><dt>B, mean over seeds</dt><dd>{fixed(r.meanB, 3)}</dd><dt>A beats B (A12)</dt><dd>{fixed(r.a12)}</dd></dl></div>}
          </div>}
    </section>
  );
}
