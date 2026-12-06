import { useMemo, useState } from 'react';
import { RowsChart, LinesChart, SharesChart, HeatChart, StripChart } from '../charts.jsx';
import { Segmented, Select, Figure, Pill, Icon, Verdict, WinBar, c } from '../ui.jsx';
import { rowAt, anytime, contrastAt, CONTRASTS } from '../core/agg.js';
import { S, LAB, I, D, GRID, FULL, style, shortName, baseOf, famName, famLong, FAMILY_COLOUR, fmtEvals, pct, sgn, SIZES, EXP_NAMES, methodsOf, fixed } from '../data.js';
import { BudgetSlider } from './Overview.jsx';
import { findingE1, findingE2, findingE3, findingE4, findingE5, findingE6, findingE7, contrast } from './text.jsx';

const near = (sizes, n) => sizes.includes(n) ? n : sizes.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
const BUDGET = { 24: 10000, 50: 25000, 100: 100000 };
// One rating scale for headroom closed, behind every method chart (like a benchmark's poor-to-perfect bands).
const H_SCALE = [[-1, 0, 'worse than the heuristic'], [0, 0.5, 'less than half'], [0.5, 0.9, 'most of it'], [0.9, 1.0001, 'near or at the optimum']];

// Method rows at budget point k; "|" starts a new group.
function useRows(exp, n, methods, k) {
  return useMemo(() => {
    let sep = false;
    const out = [];
    for (const m of methods) {
      if (m === '|') { sep = true; continue; }
      const r = rowAt(S, LAB, I, exp, n, m, k), full = (D.exps[exp].rows[n] || []).find(x => x.method === m), st = style(m);
      out.push({ key: m, label: st.label, colour: st.colour, v: r ? r.v : null, lo: r ? r.lo : null, hi: r ? r.hi : null, mean: r ? r.mean : null, hit: r ? r.hit : null, n: r ? r.n : 0, sep,
        flag: full && full.gens !== null && full.gens < 10, note: r ? `reaches the optimum in ${pct(r.hit)} of runs` + (full && full.gens !== null ? `, ${full.gens.toFixed(0)} generations at the full budget` : '') : '' });
      sep = false;
    }
    return out;
  }, [exp, n, methods.join(), k]);
}
function MethodRows({ exp, n, methods, k, band, bandLabel, labelWidth = 330, title, caption, strong = [] }) {
  const rows = useRows(exp, n, methods, k), [sel, setSel] = useState(null);
  const lo = Math.min(0, ...rows.filter(r => r.v !== null).map(r => r.lo)), xmin = Math.max(-1, Math.floor(lo * 4) / 4);
  const b = band ? rows.find(r => r.key === band) : null, picked = sel ? rowAt(S, LAB, I, exp, n, sel, k) : null;
  const flagged = rows.some(r => r.flag);
  return (
    <Figure title={title} caption={<>{caption} {flagged && '⚑ marks methods that completed fewer than 10 generations at the full budget: flagged, not scored.'} Click a row to see every graph.</>}
      table={() => <table><thead><tr><th>Method</th><th className="num">Median</th><th className="num">Middle half</th><th className="num">Mean</th><th className="num">Optimum reached</th><th className="num">Graphs</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.key}><td>{r.label}{r.flag ? ' ⚑' : ''}</td>{r.v === null ? <td className="num" colSpan={5}>no order yet</td> : <><td className="num">{r.v.toFixed(3)}</td><td className="num">{r.lo.toFixed(2)} to {r.hi.toFixed(2)}</td><td className="num">{r.mean.toFixed(3)}</td><td className="num">{pct(r.hit)}</td><td className="num">{r.n}</td></>}</tr>)}</tbody></table>}>
      <RowsChart scale={H_SCALE} rows={rows.map(r => ({ ...r, strong: strong.includes(r.key) }))} xmin={xmin} xmax={1} ticks={xmin < 0 ? [xmin, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]} band={b && b.v !== null ? [b.lo, b.hi] : null} bandLabel={bandLabel}
        labelWidth={labelWidth} onSelect={m => setSel(sel === m ? null : m)} selected={sel} xlabel={`headroom closed at ${n} operations (0 = best heuristic, 1 = exact optimum)`} />
      {picked && <div className="panel">
        <div className="fig-title">{style(sel).label}: every graph</div>
        <RowsChart rows={picked.perGraph.slice().sort((a, b2) => b2.h - a.h).map(p => ({ key: p.inst.id, label: p.inst.id, colour: FAMILY_COLOUR[p.inst.family] || 'neutral', v: p.h, lo: p.h, hi: p.h }))}
          xmin={Math.min(0, Math.floor(Math.min(...picked.perGraph.map(p => p.h)) * 4) / 4)} xmax={1} labelWidth={240} valueLabel="mean over seeds" xlabel="headroom closed per graph, mean over seeds" />
      </div>}
    </Figure>
  );
}
function Anytime({ exp, n, methods, title }) {
  const series = useMemo(() => methods.map(m => { const st = style(m); return { key: m, label: shortName(m), colour: st.colour, dash: /random|control/.test(st.label), pts: anytime(S, LAB, I, exp, n, m).map(p => [p[0], Math.max(-0.5, p[1])]) }; }).filter(s => s.pts.length), [exp, n, methods.join()]);
  if (!series.length) return null;
  const ys = series.flatMap(s => s.pts.map(p => p[1])), ymin = Math.max(-0.5, Math.min(0, ...ys)), budget = Math.max(...series.flatMap(s => s.pts.map(p => p[0])));
  return (
    <Figure title={title} caption="The same methods over the budget: median over graphs of the mean over seeds. Early random orders are far worse than the heuristic; values below −0.5 are drawn at −0.5."
      table={() => <table><thead><tr><th>Method</th>{GRID.map(f => <th className="num" key={f}>{fmtEvals(f * budget)}</th>)}</tr></thead><tbody>{series.map(s => <tr key={s.key}><td>{s.label}</td>{s.pts.map(p => <td className="num" key={p[0]}>{p[1].toFixed(2)}</td>)}</tr>)}</tbody></table>}>
      <LinesChart series={series} xlog ymin={ymin} ymax={1} yticks={[-0.5, 0, 0.5, 1].filter(t => t >= ymin)} xticks={[10, 100, 1000, 10000, 100000].filter(t => t <= budget)} xfmt={fmtEvals}
        xlabel="search effort in full evaluations (log scale); exact-solver work is charged in the same unit" ylabel="headroom closed (median over graphs)" />
    </Figure>
  );
}
const Card = ({ id, eid, title, setup, readIt, children, finding, rule }) => (
  <section className="ecard" id={id} aria-labelledby={id + '-t'}>
    <div className="ecard-head"><span className="eid">{eid}</span><h2 id={id + '-t'}>{title}</h2></div>
    <div className="readit"><p><b>Setup.</b> {setup}</p><p><b>How to read it.</b> {readIt}</p></div>
    {children}
    {finding && <p className="finding"><b>Finding at the full budget.</b> {finding}</p>}
    {rule && <p className="finding"><b>Rule.</b> {rule}</p>}
  </section>
);
const RuleNote = ({ id, text }) => { const c = contrast(id); return <>{text} <Pill decision={c ? c.decision : 'not run'} />{c && c.n ? <span className="note"> {sgn(c.meanDiff)} headroom closed against the control, 95 % interval {sgn(c.lo)} to {sgn(c.hi)}</span> : null}</>; };

function E1() {
  const [refKey, setRef] = useState('best_of'), [dist, setDist] = useState('all');
  const rows = useMemo(() => {
    const groups = {};
    for (const x of I) if (x.role === 'test' && (dist === 'all' || x.dist === dist)) (groups[x.family + '|' + x.n] ||= []).push(x);
    const order = ['chain', 'cells1', 'cells3', 'pumpkin', 'layered', 'randwire'];
    return Object.entries(groups).map(([k, xs]) => {
      const [family, n] = k.split('|'), ex = xs.filter(x => x.opt !== null), ratios = ex.map(x => baseOf(x)[refKey] / x.opt).filter(Number.isFinite);
      return { family, n: Number(n), total: xs.length, solved: ex.length, ratios, states: S.median(xs.map(x => x.states)) };
    }).sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family) || a.n - b.n);
  }, [refKey, dist]);
  let last = '';
  const chartRows = rows.map(r => { const row = { key: r.family + r.n, label: `${famLong(r.family)}, ${r.n} ops`, colour: r.family === 'chain' ? 'neutral' : 's1', sep: r.family !== last && last !== '',
    v: r.ratios.length ? S.median(r.ratios) : null, lo: r.ratios.length ? S.quantile(r.ratios, 0.25) : null, hi: r.ratios.length ? S.quantile(r.ratios, 0.75) : null, note: `solved exactly: ${r.solved} of ${r.total} graphs` }; last = r.family; return row; });
  const fams = ['chain', 'cells1', 'layered', 'cells3', 'pumpkin', 'randwire'];
  const wall = [...fams.map(fm => ({ key: fm, label: famName(fm), colour: FAMILY_COLOUR[fm], pts: rows.filter(r => r.family === fm).map(r => [r.n, Math.log10(Math.max(1, r.states))]) })),
    { key: 'cap', label: 'cap: 500,000 done sets', colour: 'bad', dash: true, pts: [[24, Math.log10(5e5)], [200, Math.log10(5e5)]] }];
  const REFS = [['best_of', 'best production heuristic'], ['stock', 'creation order'], ['bfs', 'layer by layer'], ['dfs_rpo', 'depth first'], ['post_sinks', 'post-order from the outputs'], ['greedy_delta', 'grow memory least'], ['greedy_small', 'smallest output first'], ['random', 'a random order (median)']];
  return (
    <Card id="e1" eid="E1" title="Is there anything to win, and where does the exact solver stop?"
      setup="936 generated graphs in six families and four sizes. For each one: the orders a framework would use (creation order, layer by layer, depth first, post-order, greedy), the exact optimum, and random orders."
      readIt="The further a dot sits right of the optimum, the more memory the chosen order wastes. No data means the exact solver hit its cap, so the optimum is unknown there."
      finding={findingE1()} rule={<>A family and size goes forward only if every graph was solved exactly and the best heuristic is above the optimum on at least half of them. Frozen before any search method ran. Chosen by that rule: {(D.tiers || []).map(t => t.cell).join(', ')}.</>}>
      <div className="controls">
        <Select id="e1-ref" label="Order to compare with the optimum" value={refKey} onChange={setRef} options={REFS} />
        <Segmented id="e1-dist" label="Tensor sizes" value={dist} onChange={setDist} options={[['all', 'all'], ['uniform', 'uniform'], ['skewed', 'skewed'], ['shapes', 'CNN-like']]} />
      </div>
      <Figure title="Memory used relative to the exact optimum (test graphs)" caption="Dot: median over graphs; line: middle half."
        table={() => <table><thead><tr><th>Family and size</th><th className="num">Median</th><th className="num">Middle half</th><th className="num">Solved exactly</th></tr></thead><tbody>{chartRows.map(r => <tr key={r.key}><td>{r.label}</td>{r.v === null ? <td className="num" colSpan={2}>no exact optimum</td> : <><td className="num">{r.v.toFixed(3)}</td><td className="num">{r.lo.toFixed(2)} to {r.hi.toFixed(2)}</td></>}<td className="num">{r.note.replace('solved exactly: ', '')}</td></tr>)}</tbody></table>}>
        <RowsChart rows={chartRows} xmin={1} xmax={refKey === 'random' || refKey === 'bfs' ? 2.5 : 1.5} ticks={refKey === 'random' || refKey === 'bfs' ? [1, 1.5, 2, 2.5] : [1, 1.1, 1.2, 1.3, 1.4, 1.5]} fmt={v => v === 1 ? 'optimum' : '+' + Math.round((v - 1) * 100) + '%'} labelWidth={290} valueLabel="median over graphs" missingText="no exact optimum" xlabel="memory used relative to the exact optimum" />
      </Figure>
      <Figure title="Work of the exact solver" caption="Difficulty follows the width of the graph, not its size: narrow layered graphs stay cheap at 200 operations, randomly wired graphs explode at 50."
        table={() => <table><thead><tr><th>Family</th>{[24, 50, 100, 200].map(n => <th className="num" key={n}>{n} ops</th>)}</tr></thead><tbody>{fams.map(fm => <tr key={fm}><td>{famName(fm)}</td>{[24, 50, 100, 200].map(n => { const r = rows.find(x => x.family === fm && x.n === n); return <td className="num" key={n}>{r ? Math.round(r.states).toLocaleString() : '–'}</td>; })}</tr>)}</tbody></table>}>
        <LinesChart series={wall} xlog xmin={24} xmax={200} ymin={1} ymax={6} yticks={[1, 2, 3, 4, 5, 6]} yfmt={v => ['', '10', '100', '1k', '10k', '100k', '1M'][Math.round(v)] || ''} xticks={[24, 50, 100, 200]} height={320}
          xlabel="operations in the graph (log scale)" ylabel="done sets the exact solver visits (median, log scale)" />
      </Figure>
    </Card>
  );
}

// ---------------------------------------------------------------- any two methods, paired graph by graph (exploratory)
function Compare({ k }) {
  const [exp, setExp] = useState('e3'), sizes = SIZES[exp], [n0, setN] = useState(50), n = sizes.includes(n0) ? n0 : sizes[sizes.length - 1];
  const ms = methodsOf(exp, n), [a0, setA] = useState('brkga_p32'), [b0, setB] = useState('ga_ppx_p32');
  const a = ms.includes(a0) ? a0 : ms[0], b = ms.includes(b0) && b0 !== a ? b0 : ms.find(m => m !== a);
  const r = useMemo(() => contrastAt(S, LAB, I, exp, n, a, b, k), [exp, n, a, b, k]);
  const opts = ms.map(m => [m, style(m).label]);
  return (
    <section className="ecard" id="compare" aria-labelledby="cmp-title">
      <div className="ecard-head"><span className="eid">A/B</span><h2 id="cmp-title">Compare any two methods</h2></div>
      <p>Pick two methods that ran in the same experiment on the same graphs. The page pairs them graph by graph and applies the statistics of the six confirmatory contrasts. These pairs were not declared before the runs, so read them as exploratory.</p>
      <div className="controls">
        <Select id="cmp-exp" label="Experiment" value={exp} onChange={setExp} options={Object.entries(EXP_NAMES)} />
        <Select id="cmp-n" label="Operations" value={String(n)} onChange={v => setN(Number(v))} options={sizes.map(x => [String(x), String(x)])} />
        <Select id="cmp-a" label="Method A" value={a} onChange={setA} options={opts} />
        <Select id="cmp-b" label="Method B" value={b} onChange={setB} options={opts.filter(o => o[0] !== a)} />
      </div>
      {r ? <div className="two">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><Verdict decision={r.decision} /><span className="mono note">{r.n_graphs} graphs × 10 seeds</span></div>
          <p className="idea-read"><b>{shortName(a)}</b> closes <b>{Math.abs(r.meanDiff).toFixed(3)}</b> {r.meanDiff >= 0 ? 'more' : 'less'} of the headroom than <b>{shortName(b)}</b> (95 % interval {sgn(r.lo, 3)} to {sgn(r.hi, 3)}).</p>
          <WinBar win={r.win} tie={r.tie} loss={r.loss} />
          <dl className="facts">
            <dt>Headroom closed</dt><dd>A {r.meanA.toFixed(3)}, B {r.meanB.toFixed(3)}</dd>
            <dt>Median gain (HL)</dt><dd>{sgn(r.hl, 3)}</dd>
            <dt>Wilcoxon p</dt><dd>{r.p < 0.001 ? '< 0.001' : r.p.toFixed(3)} (uncorrected)</dd>
            <dt>A beats B (A12)</dt><dd>{r.a12.toFixed(2)}, median over graphs</dd>
          </dl>
        </div>
        <StripChart pairs={r.pairs} xlabel="headroom closed, method A minus method B, one dot per graph" />
      </div> : <p className="missing">These two methods share no graphs with headroom at this budget.</p>}
    </section>
  );
}

// ---------------------------------------------------------------- how many graphs the main study needs (a sample-size calculator)
// Paired design over graphs: n = ((z(1 - a/2) + z(power)) * sd / delta)^2, divided by 0.955 for the Wilcoxon test's
// efficiency against the t test. sd = spread of the per-graph differences the pilot observed at this budget.
const ZA = { one: 1.959964, six: 2.638257 }, ZP = { 0.8: 0.841621, 0.9: 1.281552, 0.95: 1.644854 };
function Planner({ k }) {
  const [cid, setCid] = useState('C3'), [delta, setDelta] = useState(0.05), [power, setPower] = useState(0.8), [alpha, setAlpha] = useState('six');
  const C = CONTRASTS.find(x => x[0] === cid), r = useMemo(() => contrastAt(S, LAB, I, C[2], 50, C[3], C[4], k, 200, 7), [cid, k]);
  const ds = r ? r.pairs.map(p => p.d) : [], m = ds.length ? S.mean(ds) : 0, sd = ds.length > 1 ? Math.sqrt(ds.reduce((a, d) => a + (d - m) ** 2, 0) / (ds.length - 1)) : 0;
  const need = d => Math.max(2, Math.ceil(((ZA[alpha] + ZP[power]) * sd / d) ** 2 / 0.955)), n = sd > 0 ? need(delta) : null;
  const xs = Array.from({ length: 20 }, (_, i) => 0.01 + i * 0.01), top = sd > 0 ? Math.max(3, Math.ceil(Math.log10(need(0.01)))) : 3;
  const series = sd > 0 ? [{ key: 'need', label: 'graphs needed', colour: 's1', pts: xs.map(x => [x, Math.log10(need(x))]) }, { key: 'pilot', label: 'graphs in the pilot (' + ds.length + ')', colour: 'neutral', dash: true, pts: [[0.01, Math.log10(Math.max(1, ds.length))], [0.2, Math.log10(Math.max(1, ds.length))]] }] : [];
  return (
    <section className="ecard" id="plan" aria-labelledby="plan-t">
      <div className="ecard-head"><span className="eid">PLAN</span><h2 id="plan-t">How many graphs does the main study need?</h2></div>
      <p>The pilot generates hypotheses; the main study has to confirm them on fresh graphs. This calculator takes the spread of graph-by-graph differences the pilot saw for a contrast, at the budget chosen above, and returns how many graphs a paired test needs to detect a given gain.</p>
      <div className="planner">
        <div className="panel">
          <Select id="plan-c" label="Contrast" value={cid} onChange={setCid} options={CONTRASTS.map(x => [x[0], (x[0] === 'Full' ? 'Full method' : x[0]) + ': ' + x[1]])} />
          <label className="field" htmlFor="plan-d"><span className="lab">Smallest gain worth detecting <output htmlFor="plan-d">{delta.toFixed(2)}</output></span><input id="plan-d" type="range" min={0.01} max={0.2} step={0.01} value={delta} onChange={e => setDelta(Number(e.target.value))} /></label>
          <Segmented id="plan-p" label="Power" value={power} onChange={setPower} options={[[0.8, '80 %'], [0.9, '90 %'], [0.95, '95 %']]} />
          <Segmented id="plan-a" label="Significance" value={alpha} onChange={setAlpha} options={[['six', '5 % over six contrasts'], ['one', '5 % for this one']]} />
          <p className="note">Pilot spread of the differences: <b className="mono">{sd.toFixed(3)}</b> over {ds.length} graphs (mean {sgn(m, 3)}).</p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {n !== null ? <p className="bigline" aria-live="polite" data-testid="plan-n">{n.toLocaleString('en-US')} graphs<small>to detect a gain of {delta.toFixed(2)} with {Math.round(power * 100)} % power at {alpha === 'six' ? '5 % shared over the six contrasts (Bonferroni bound on Holm)' : 'a 5 % level'}, two-sided, Wilcoxon signed-rank. {n <= ds.length ? 'The pilot already had that many, so a null result there is informative.' : 'That is ' + (n / Math.max(1, ds.length)).toFixed(1) + ' times the ' + ds.length + ' graphs of the pilot.'}</small></p>
            : <p className="missing">The graphs do not differ at this budget (every pair ties, usually because both sides sit at the optimum). Slide the budget left to plan for a tighter budget, where the methods still differ.</p>}
          {series.length > 0 && <LinesChart series={series} xmin={0.01} xmax={0.2} ymin={0} ymax={top} yticks={[0, 1, 2, 3, 4, 5, 6].filter(v => v <= top)} yfmt={v => ['1', '10', '100', '1k', '10k', '100k', '1M'][Math.round(v)] || ''}
            xticks={[0.01, 0.05, 0.1, 0.15, 0.2]} xfmt={v => v.toFixed(2)} xunit="gain" height={240} xlabel="smallest gain in headroom closed worth detecting" ylabel="graphs needed (log scale)" />}
        </div>
      </div>
    </section>
  );
}

export default function Experiments() {
  const [n0, setN] = useState(50), [k, setK] = useState(FULL), [pop, setPop] = useState(32), [hover, setHover] = useState(null);
  const census = (D.census || []).filter(x => x.n === near([24, 50], n0)), fitName = { peak: 'peak only', lexi: 'leximax', peaksum: 'peak, then sum' };
  const cenRows = [];
  for (const state of ['random', 'local_opt']) for (const nb of ['swap', 'insert']) for (const fit of ['peak', 'lexi', 'peaksum']) {
    const r = census.find(x => x.state === state && x.nb === nb && x.fit === fit);
    if (r) cenRows.push({ label: `${state === 'random' ? 'random order' : 'good order'}, ${nb === 'swap' ? 'swap' : 'insertion'}, ${fitName[fit]}`, parts: r.parts, sep: fit === 'peak' && cenRows.length > 0 });
  }
  const pxCol = { layered: 's1', cells3: 's7', pumpkin: 's2', randwire: 's8', cells1: 's3' }, pxFams = [...new Set((D.px || []).map(r => r.family))];
  const pooled = (fm, src) => { const rs = D.px.filter(r => r.family === fm && r.source === src), w = rs.reduce((a, r) => a + r.instances, 0); return w ? 100 * rs.reduce((a, r) => a + r.gainShare * r.instances, 0) / w : 0; };
  const pxSeries = pxFams.map(fm => ({ key: fm, label: fm === 'cells1' ? 'cells, one joint (decomposable)' : famName(fm), colour: pxCol[fm] || 'neutral', dash: fm === 'cells1', pts: ['random', 'local_opt', 'ga_pop'].map((s, i) => [i, pooled(fm, s)]) }));
  const pxMax = Math.max(10, Math.ceil(Math.max(...pxSeries.flatMap(s => s.pts.map(p => p[1]))) / 10) * 10);
  const toyL = (D.linkage || []).find(l => l.id === 'toy'), mx = toyL ? Math.max(0.001, ...toyL.empirical.flat()) : 1;
  const nn = sizes => near(sizes, n0), ev = BUDGET[nn([50])] || 25000;
  return (
    <>
      <section className="view-head">
        <span className="eyebrow">Evidence · seven experiments, recomputed in your browser</span>
        <h1>How the recorded runs came out</h1>
        <p className="lede">Every chart below is recomputed in your browser from the recorded runs: 30,500 runs on the graphs of the three tiers, each stored as its best peak at 13 points of its budget. Change the graph size or how much of the budget was spent, and every chart and verdict follows. The bands behind each method chart are one rating scale for headroom closed.</p>
      </section>
      <div className="controls sticky">
        <Segmented id="ex-n" label="Operations" value={n0} onChange={setN} options={[[24, '24'], [50, '50'], [100, '100']]} />
        <BudgetSlider id="ex-budget" k={k} setK={setK} evals={BUDGET[n0] || 25000} />
        <Segmented id="ex-pop" label="Population (E5)" value={pop} onChange={setPop} options={[[16, '16'], [32, '32']]} />
        <div className="field"><span className="lab">Jump to</span><div className="row" style={{ gap: 6 }}>{['e1', 'e2', 'e3', 'e4', 'e6', 'e5', 'e7', 'compare', 'plan'].map(id => <button key={id} type="button" className="sm" onClick={() => document.getElementById(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}>{id === 'compare' ? 'A/B' : id === 'plan' ? 'Plan' : id.toUpperCase()}</button>)}</div></div>
      </div>
      <p className="note">Experiments not run at the chosen size show the nearest size, named in their charts.</p>
      <E1 />
      <Card id="e2" eid="E2" title="Does the score notice a nudge?"
        setup="Take an order, change it slightly (swap two neighbouring steps, or move one step elsewhere), and ask the score whether it got better. Peak is a maximum, so most nudges leave it unchanged. Leximax compares the whole sorted memory profile instead."
        readIt="Grey is the share of nudges the score cannot tell apart from the current order. Then check whether removing the grey helps a simple climber reach lower peaks. The honest competitor of leximax is accepting equal moves, the grey band."
        finding={findingE2()} rule={<RuleNote id="C1" text="C1 is kept only if leximax beats accept-equal on the true peak." />}>
        <Figure title={`Neighbouring orders at ${near([24, 50], n0)} operations`} table={() => <table><thead><tr><th>State, move, score</th><th className="num">Better</th><th className="num">Equal</th><th className="num">Worse</th></tr></thead><tbody>{cenRows.map(r => { const t = r.parts.reduce((a, b) => a + b, 0); return <tr key={r.label}><td>{r.label}</td>{r.parts.map((p, i) => <td className="num" key={i}>{(100 * p / t).toFixed(1)} %</td>)}</tr>; })}</tbody></table>}>
          <SharesChart rows={cenRows} names={['neighbour is better', 'equal: the score cannot tell', 'worse']} />
        </Figure>
        <MethodRows exp="e2" n={nn([24, 50])} k={k} methods={['ls_insert_lexi', 'ls_insert_equal', 'ls_insert_peaksum', 'ls_insert_strict', '|', 'ls_swap_lexi', 'ls_swap_equal', 'ls_swap_strict']} band="ls_insert_equal" bandLabel="control" labelWidth={260}
          title={`Local search under each rule, ${nn([24, 50])} operations`} caption="Judged on the true peak. Dot: median over graphs; line: middle half of the graphs." />
      </Card>
      <Card id="e3" eid="E3" title="Evolve priorities or evolve the order itself?"
        setup="All methods get the same budget and the same cost meter. BRKGA evolves one priority per step and a decoder builds the order: the encoding REGAL published in 2020, so it is the baseline. The GA rows share one skeleton and differ only in encoding and crossover."
        readIt="1 means the exact optimum, 0 means no better than the best heuristic. Beam search is the exact solver with a width limit; anything it beats cheaply is not a job for evolution."
        finding={findingE3()}>
        <MethodRows exp="e3" n={nn([24, 50, 100])} k={k} methods={['random_search', 'greedy_multistart', 'ls_insert_equal', 'beam_search', '|', 'brkga_p32', 'brkga_p128', 'brkga_p32_seeded', '|', 'ga_keys_p32', 'ga_keys_p128', '|', 'ga_ppx_p32', 'ga_ppx_p128', 'ga_ppx_p32_seeded']}
          title={`Baseline ladder, ${nn([24, 50, 100])} operations`} caption="Dot: median over graphs; line: middle half." />
        <Anytime exp="e3" n={nn([24, 50, 100])} methods={['random_search', 'ls_insert_equal', 'beam_search', 'brkga_p128', 'ga_keys_p128', 'ga_ppx_p128']} title={`Headroom closed against effort, ${nn([24, 50, 100])} operations`} />
      </Card>
      <Card id="e4" eid="E4" title="When does stitching two orders help?"
        setup="Take 16 orders, stitch every pair at the done sets they share, and count how often the child beats both parents. Parents come from three sources of rising quality. Then put the operator into the GA against PPX and two controls."
        readIt="A line that stays near zero means stitching only copies the better parent. The dashed family is decomposable by construction (every order passes the cell joints), so gains there are not a contribution."
        finding={findingE4()} rule={<RuleNote id="C2" text="Gate, written before the runs: PX-peak earns a place only if a non-decomposable family exceeds 5 % strict gain with local-optimum parents, and it must beat PPX inside the GA." />}>
        <Figure title="How often the stitched child beats both parents" table={() => <table><thead><tr><th>Family</th><th className="num">Random parents</th><th className="num">Local optima</th><th className="num">GA population</th></tr></thead><tbody>{pxSeries.map(s => <tr key={s.key}><td>{s.label}</td>{s.pts.map(p => <td className="num" key={p[0]}>{p[1].toFixed(1)} %</td>)}</tr>)}</tbody></table>}>
          <LinesChart series={pxSeries} xmin={0} xmax={2} ymin={0} ymax={pxMax} yticks={[0, 5, pxMax]} yfmt={v => v + '%'} xticks={[0, 1, 2]} xfmt={v => ['random orders', 'local optima', 'GA population'][v]} height={290}
            xlabel="where the two parents come from (quality rises to the right)" ylabel="parent pairs whose child beats both parents" />
        </Figure>
        <MethodRows exp="e4" n={nn([24, 50])} k={k} methods={['ga_px_p32', 'ga_px_p32_free', '|', 'ga_ppx_p32', 'ga_copybetter_p32', 'ga_randblock_p32']} band="ga_ppx_p32" bandLabel="PPX" title={`PX-peak inside the GA, ${nn([24, 50])} operations`} caption="Dot: median over graphs; line: middle half." />
      </Card>
      <Card id="e6" eid="E6" title="Does an exact re-solve around the peak pay off?"
        setup="Once per generation, freeze everything except k steps around the most crowded moment and solve that stretch exactly. The solver's work is charged in the same unit as evaluations. Control: the same window at a random place."
        readIt="Two comparisons. Window against no window: the coloured rows against the plain GA. Peak against random placement: the coloured rows against the grey band. The last two rows use no evolution at all: start from the best heuristic and repeat the window step."
        finding={findingE6()} rule={<RuleNote id="C3" text={'C3 as "aim at the peak" is kept only if the peak window beats the random window at equal cost. The window itself against no window was not a predeclared contrast; its effect is exploratory.'} />}>
        <MethodRows exp="e6" n={nn([50, 100])} k={k} methods={['ga_ppx_p32_lns6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_lns14', 'ga_ppx_p32_rndwin10', 'ga_ppx_p32', '|', 'lns_only_peak10', 'lns_only_rndwin10']} band="ga_ppx_p32_rndwin10" bandLabel="random window"
          title={`Exact window, ${nn([50, 100])} operations`} caption="Dot: median over graphs; line: middle half." />
        <Anytime exp="e6" n={nn([50, 100])} methods={['ga_ppx_p32', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'lns_only_peak10', 'lns_only_rndwin10']} title={`With and without the exact window, ${nn([50, 100])} operations`} />
      </Card>
      <Card id="e5" eid="E5" title="Do steps that belong together have to move together?"
        setup="Gene-pool optimal mixing moves whole groups of steps from one order into another. Groups come from the graph, from the population (learned), or are random groups of exactly the same sizes. Earlier work on other permutation problems found random groups often as good, so the random rows are the test."
        readIt="Each coloured row sits directly above its own control. Linkage helps only if the coloured interval lies to the right of its control's."
        finding={findingE5()} rule={<><RuleNote id="C4a" text="If the interval of the difference to the size-matched random control includes zero, the linkage claim is not supported." /> <RuleNote id="C4b" text="" /></>}>
        <MethodRows exp="e5" n={nn([24, 50, 100])} k={k} methods={[`gom_structural_p${pop}`, `gom_random_struct_p${pop}`, '|', `gom_learned_p${pop}`, `gom_random_learned_p${pop}`, '|', `gom_univariate_p${pop}`]} title={`Group mixing, population ${pop}, ${nn([24, 50, 100])} operations`} caption="Dot: median over graphs; line: middle half." />
        {toyL && <Figure title="Toy graph: measured linkage against what the graph says" caption="Left: measured linkage, the share of situations in which moving one step changes whether moving the other helps. Middle and right: what the graph already says. Darker is stronger. Point at a cell to highlight that pair in all three.">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <HeatChart m={toyL.empirical.map(r => r.map(v => v / mx))} labels={toyL.names} title="measured linkage" hover={hover} onHover={setHover} />
            <HeatChart m={toyL.edge} labels={toyL.names} title="producer feeds consumer" hover={hover} onHover={setHover} />
            <HeatChart m={toyL.comparable} labels={toyL.names} title="one must precede the other" hover={hover} onHover={setHover} />
          </div>
        </Figure>}
      </Card>
      <Card id="e7" eid="E7" title="What carries the result?"
        setup='Two skeletons (mixing and GA). For each: the full combination, the full combination minus one ingredient, and the plain version plus one ingredient. References: BRKGA, the peak window alone, beam search. The "full method" was named before the runs.'
        readIt="An ingredient matters if removing it moves the row left, or adding it moves the row right. Rows that do not move name parts to delete."
        finding={findingE7()} rule={<RuleNote id="Full" text="Confirmatory contrast: full method against BRKGA." />}>
        {nn([50, 100]) === 50 ? <MethodRows exp="e7" n={50} k={k} methods={['gom_full', 'gom_full_minus_lexi', 'gom_full_minus_px', 'gom_full_minus_lns', 'gom_full_minus_linkage', 'gom_full_random_linkage', '|', 'gom_base', 'gom_plus_lexi', 'gom_plus_px', 'gom_plus_lns', '|',
          'ga_full', 'ga_full_minus_lexi', 'ga_full_minus_px', 'ga_full_minus_lns', '|', 'ga_base', 'ga_plus_lexi', 'ga_plus_px', 'ga_plus_lns', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search']} strong={['gom_full', 'brkga_p32']} title="Ablation, 50 operations" caption="Dot: median over graphs; line: middle half." />
          : <MethodRows exp="e7" n={100} k={k} methods={['gom_full', 'gom_base', '|', 'ga_full', 'ga_base', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search']} strong={['gom_full', 'brkga_p32']} title="Core methods, 100 operations" caption="Dot: median over graphs; line: middle half." />}
      </Card>
      <Compare k={k} />
      <Planner k={k} />
      <div className="next"><span className="note">Next:</span><a className="btn" href="#notes">Limits, prior work and how to rebuild everything</a></div>
    </>
  );
}
