// Building blocks of the evidence pages: sections, the spec sheet, the certainty panel, budget control with playback,
// and the method charts and tools carried over from the first Evidence view (same numbers, same ids).
import { useEffect, useMemo, useRef, useState } from 'react';
import { RowsChart, LinesChart, StripChart, IntervalMini } from '../../charts.jsx';
import { Segmented, Select, Figure, Icon, Verdict, VERDICT_WORD, WinBar, Slider, useReducedMotion, c } from '../../ui.jsx';
import { rowAt, anytime, contrastAt, CONTRASTS } from '../../core/agg.js';
import { S, LAB, I, D, GRID, FULL, style, shortName, FAMILY_COLOUR, fmtEvals, pct, sgn, SIZES, EXP_NAMES, methodsOf } from '../../data.js';

export const BUDGET = { 24: 10000, 50: 25000, 100: 100000 };
export const near = (sizes, n) => sizes.includes(n) ? n : sizes.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
export const rich = s => String(s).split('**').map((part, i) => i % 2 ? <b key={i}>{part}</b> : part);
const pctOfBudget = k => `${GRID[k] >= 0.1 ? Math.round(GRID[k] * 100) : (GRID[k] * 100).toPrecision(2)} %`;
// One rating scale for headroom closed, behind every method chart (like a benchmark's poor-to-perfect bands).
const H_SCALE = [[-1, 0, 'worse than the heuristic'], [0, 0.5, 'less than half'], [0.5, 0.9, 'most of it'], [0.9, 1.0001, 'near or at the optimum']];

// ---------------------------------------------------------------- page structure
export const Section = ({ id, title, kicker, children }) => (
  <section className="ev-sec" id={id} aria-labelledby={id ? id + '-h' : undefined}>
    <div className="ev-sec-head">{kicker && <span className="eyebrow">{kicker}</span>}<h2 className="h3" id={id ? id + '-h' : undefined}>{title}</h2></div>
    {children}
  </section>
);
// What was run, as a sheet of facts: [[label, value], ...]
export const SpecSheet = ({ items }) => <dl className="spec">{items.filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
export const Caveats = ({ items }) => items.length ? <div className="caveats"><span className="caveats-h"><Icon name="info" />What could make this wrong</span><ul>{items.map((x, i) => <li key={i}>{rich(x)}</li>)}</ul></div> : null;
export const Takeaway = ({ children }) => <p className="takeaway">{children}</p>;

// ---------------------------------------------------------------- the budget: a slider that can play itself
// Playing walks the 13 recorded budget points; moving the slider by hand stops it (it stays the reader's).
export function BudgetBar({ k, setK, evals, id = 'budget' }) {
  const [playing, setPlaying] = useState(false), reduced = useReducedMotion(), timer = useRef(0);
  useEffect(() => {
    if (!playing) return;
    if (k >= FULL) { setPlaying(false); return; }
    timer.current = setTimeout(() => setK(x => Math.min(FULL, x + 1)), reduced ? 120 : 420);
    return () => clearTimeout(timer.current);
  }, [playing, k]);
  const play = () => { if (k >= FULL) setK(0); setPlaying(true); };
  return (
    <div className="budgetbar">
      <Slider id={id} label="Budget spent" min={0} max={FULL} value={k} onChange={v => { setPlaying(false); setK(v); }} format={v => `${pctOfBudget(v)} (${fmtEvals(GRID[v] * evals)} evaluations)`} />
      <button type="button" className="sm" onClick={() => playing ? setPlaying(false) : play()} aria-pressed={playing}><Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : k >= FULL ? 'Replay the budget' : 'Play the budget'}</button>
      {k !== FULL && <button type="button" className="sm ghost" onClick={() => { setPlaying(false); setK(FULL); }}>Full budget</button>}
    </div>
  );
}

// ---------------------------------------------------------------- how sure: one predeclared contrast, recomputed at budget point k
export function useContrast(id, k) {
  return useMemo(() => {
    const C = CONTRASTS.find(x => x[0] === id), r = contrastAt(S, LAB, I, C[2], 50, C[3], C[4], k);
    const rec = (D.contrasts || []).find(x => x.id === id);
    if (!r) return null;
    // at the full budget the verdict (with the generations rule) is the recorded one; earlier points are exploratory
    return { ...r, label: C[1], control: C[5], decision: k === FULL && rec ? rec.decision : r.decision, short: rec ? rec.short : [], pHolm: rec ? rec.pHolm : null };
  }, [id, k]);
}
export function HowSure({ r, k, idea, control, rule, minEffect = 0.05 }) {
  if (!r) return <p className="missing">Not run at this size.</p>;
  return (
    <div className="howsure">
      <div className="howsure-top">
        <Verdict decision={r.decision} />
        <p className="idea-read"><b>{idea}</b> closes <b>{Math.abs(r.meanDiff).toFixed(3)}</b> {r.meanDiff >= 0 ? 'more' : 'less'} of the headroom than <b>{control}</b>, averaged over {r.n_graphs} graphs; 95 % interval {sgn(r.lo, 3)} to {sgn(r.hi, 3)}{k !== FULL ? ` (at ${pctOfBudget(k)} of the budget: exploratory)` : ''}.</p>
      </div>
      <div className="howsure-marks">
        <figure className="mini-fig"><IntervalMini lo={r.lo} hi={r.hi} mid={r.meanDiff} width={220} m={Math.max(0.12, Math.abs(r.lo) * 1.2, Math.abs(r.hi) * 1.2)} /><figcaption>Gain and its 95 % interval; solid line 0, dashed line the minimum effect {minEffect}.</figcaption></figure>
        <figure className="mini-fig"><WinBar win={r.win} tie={r.tie} loss={r.loss} width={260} /><figcaption>Graphs where the idea did better, the same, or worse.</figcaption></figure>
        <dl className="facts">
          <dt>Median gain (Hodges–Lehmann)</dt><dd>{sgn(r.hl, 3)}</dd>
          <dt>Wilcoxon p</dt><dd>{r.p < 0.001 ? '< 0.001' : r.p.toFixed(3)}{r.pHolm !== null && r.pHolm !== undefined && k === FULL ? `, Holm over six: ${r.pHolm < 0.001 ? '< 0.001' : r.pHolm.toFixed(3)}` : ' (uncorrected)'}</dd>
          <dt>Idea beats control (A12)</dt><dd>{r.a12.toFixed(2)}, median over graphs</dd>
        </dl>
      </div>
      {rule && <p className="rule"><Icon name="flag" /><span><b>Rule fixed before the runs.</b> {rule}</span></p>}
      {r.short && r.short.length > 0 && <p className="rule warn"><Icon name="flag" /><span><b>Not scored.</b> {r.short.map(s => `${shortName(s.method)} completed ${s.gens.toFixed(1)} generations`).join('; ')} on average; the protocol scores no method with fewer than 10. The numbers stay as exploratory.</span></p>}
      <StripChart pairs={r.pairs} minEffect={minEffect} />
    </div>
  );
}

// ---------------------------------------------------------------- method rows at budget point k; "|" starts a new group
function useRows(exp, n, methods, k, focus) {
  return useMemo(() => {
    let sep = false;
    const out = [];
    for (const m of methods) {
      if (m === '|') { sep = true; continue; }
      const r = rowAt(S, LAB, I, exp, n, m, k), full = (D.exps[exp].rows[n] || []).find(x => x.method === m), st = style(m);
      out.push({ key: m, label: st.label, colour: st.colour, v: r ? r.v : null, lo: r ? r.lo : null, hi: r ? r.hi : null, mean: r ? r.mean : null, hit: r ? r.hit : null, n: r ? r.n : 0, sep,
        dim: focus ? !focus.includes(m) : false, strong: focus ? focus.includes(m) : false,
        flag: full && full.gens !== null && full.gens < 10, note: r ? `reaches the optimum in ${pct(r.hit)} of runs` + (full && full.gens !== null ? `, ${full.gens.toFixed(0)} generations at the full budget` : '') : '' });
      sep = false;
    }
    return out;
  }, [exp, n, methods.join(), k, (focus || []).join()]);
}
export function MethodRows({ exp, n, methods, k, band, bandLabel, labelWidth = 330, title, caption, focus }) {
  const rows = useRows(exp, n, methods, k, focus), [sel, setSel] = useState(null);
  const lo = Math.min(0, ...rows.filter(r => r.v !== null).map(r => r.lo)), xmin = Math.max(-1, Math.floor(lo * 4) / 4);
  const b = band ? rows.find(r => r.key === band) : null, picked = sel ? rowAt(S, LAB, I, exp, n, sel, k) : null;
  const flagged = rows.some(r => r.flag);
  return (
    <Figure title={title} caption={<>{caption} {focus && 'The two rows of the comparison are in colour; the rest are context. '}{flagged && '⚑ marks methods that completed fewer than 10 generations at the full budget: flagged, not scored. '}Click a row to see every graph.</>}
      table={() => <table><thead><tr><th>Method</th><th className="num">Median</th><th className="num">Middle half</th><th className="num">Mean</th><th className="num">Optimum reached</th><th className="num">Graphs</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.key}><td>{r.label}{r.flag ? ' ⚑' : ''}</td>{r.v === null ? <td className="num" colSpan={5}>no order yet</td> : <><td className="num">{r.v.toFixed(3)}</td><td className="num">{r.lo.toFixed(2)} to {r.hi.toFixed(2)}</td><td className="num">{r.mean.toFixed(3)}</td><td className="num">{pct(r.hit)}</td><td className="num">{r.n}</td></>}</tr>)}</tbody></table>}>
      <RowsChart scale={H_SCALE} rows={rows} xmin={xmin} xmax={1} ticks={xmin < 0 ? [xmin, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]} band={b && b.v !== null ? [b.lo, b.hi] : null} bandLabel={bandLabel}
        labelWidth={labelWidth} onSelect={m => setSel(sel === m ? null : m)} selected={sel} xlabel={`headroom closed at ${n} operations (0 = best heuristic, 1 = exact optimum)`} />
      {picked && <div className="panel">
        <div className="fig-title">{style(sel).label}: every graph</div>
        <RowsChart rows={picked.perGraph.slice().sort((a, b2) => b2.h - a.h).map(p => ({ key: p.inst.id, label: p.inst.id, colour: FAMILY_COLOUR[p.inst.family] || 'neutral', v: p.h, lo: p.h, hi: p.h }))}
          xmin={Math.min(0, Math.floor(Math.min(...picked.perGraph.map(p => p.h)) * 4) / 4)} xmax={1} labelWidth={240} valueLabel="mean over seeds" xlabel="headroom closed per graph, mean over seeds" />
      </div>}
    </Figure>
  );
}
export function Anytime({ exp, n, methods, title, focus }) {
  const series = useMemo(() => methods.map(m => { const st = style(m); return { key: m, label: shortName(m), colour: focus && !focus.includes(m) ? 'neutral' : st.colour, strong: focus && focus.includes(m), dash: /random|control/.test(st.label), pts: anytime(S, LAB, I, exp, n, m).map(p => [p[0], Math.max(-0.5, p[1])]) }; }).filter(s => s.pts.length), [exp, n, methods.join()]);
  if (!series.length) return null;
  const ys = series.flatMap(s => s.pts.map(p => p[1])), ymin = Math.max(-0.5, Math.min(0, ...ys)), budget = Math.max(...series.flatMap(s => s.pts.map(p => p[0])));
  return (
    <Figure title={title} caption="Median over graphs of the mean over seeds, at each recorded point of the budget. Early random orders are far worse than the heuristic; values below −0.5 are drawn at −0.5."
      table={() => <table><thead><tr><th>Method</th>{GRID.map(f => <th className="num" key={f}>{fmtEvals(f * budget)}</th>)}</tr></thead><tbody>{series.map(s => <tr key={s.key}><td>{s.label}</td>{s.pts.map(p => <td className="num" key={p[0]}>{p[1].toFixed(2)}</td>)}</tr>)}</tbody></table>}>
      <LinesChart series={series} xlog ymin={ymin} ymax={1} yticks={[-0.5, 0, 0.5, 1].filter(t => t >= ymin)} xticks={[10, 100, 1000, 10000, 100000].filter(t => t <= budget)} xfmt={fmtEvals}
        xlabel="search effort in full evaluations (log scale); exact-solver work is charged in the same unit" ylabel="headroom closed (median over graphs)" />
    </Figure>
  );
}

// ---------------------------------------------------------------- any two methods, paired graph by graph (exploratory)
export function Compare({ k }) {
  const [exp, setExp] = useState('e3'), sizes = SIZES[exp], [n0, setN] = useState(50), n = sizes.includes(n0) ? n0 : sizes[sizes.length - 1];
  const ms = methodsOf(exp, n), [a0, setA] = useState('brkga_p32'), [b0, setB] = useState('ga_ppx_p32');
  const a = ms.includes(a0) ? a0 : ms[0], b = ms.includes(b0) && b0 !== a ? b0 : ms.find(m => m !== a);
  const r = useMemo(() => contrastAt(S, LAB, I, exp, n, a, b, k), [exp, n, a, b, k]);
  const opts = ms.map(m => [m, style(m).label]);
  return (
    <section className="ecard" id="compare" aria-labelledby="cmp-title">
      <div className="ecard-head"><span className="eid">A/B</span><h2 id="cmp-title" className="h3">Compare any two methods</h2></div>
      <p>Pick two methods that ran in the same experiment on the same graphs. The page pairs them graph by graph and applies the statistics of the six confirmatory contrasts. These pairs were not declared before the runs, so read them as exploratory.</p>
      <div className="controls">
        <Select id="cmp-exp" label="Experiment" value={exp} onChange={setExp} options={Object.entries(EXP_NAMES)} />
        <Select id="cmp-n" label="Operations" value={String(n)} onChange={v => setN(Number(v))} options={sizes.map(x => [String(x), String(x)])} />
        <Select id="cmp-a" label="Method A" value={a} onChange={setA} options={opts} />
        <Select id="cmp-b" label="Method B" value={b} onChange={setB} options={opts.filter(o => o[0] !== a)} />
      </div>
      {r ? <div className="two">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><Verdict decision="exploratory" /><span className="mono note">{r.n_graphs} graphs × {(D.tiers.find(t => Number(t.n) === n) || {}).runs_per_instance} seeds</span></div>
          <p className="note">Not declared before the runs. Read by the contrasts' rule, this pair would be: <b>{VERDICT_WORD[r.decision]}</b>.</p>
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
export function Planner({ k }) {
  const [cid, setCid] = useState('C3'), [delta, setDelta] = useState(0.05), [power, setPower] = useState(0.8), [alpha, setAlpha] = useState('six');
  const C = CONTRASTS.find(x => x[0] === cid), r = useMemo(() => contrastAt(S, LAB, I, C[2], 50, C[3], C[4], k, 200, 7), [cid, k]);
  const ds = r ? r.pairs.map(p => p.d) : [], m = ds.length ? S.mean(ds) : 0, sd = ds.length > 1 ? Math.sqrt(ds.reduce((a, d) => a + (d - m) ** 2, 0) / (ds.length - 1)) : 0;
  const need = d => Math.max(2, Math.ceil(((ZA[alpha] + ZP[power]) * sd / d) ** 2 / 0.955)), n = sd > 0 ? need(delta) : null;
  const xs = Array.from({ length: 20 }, (_, i) => 0.01 + i * 0.01), top = sd > 0 ? Math.max(3, Math.ceil(Math.log10(need(0.01)))) : 3;
  const series = sd > 0 ? [{ key: 'need', label: 'graphs needed', colour: 's1', pts: xs.map(x => [x, Math.log10(need(x))]) }, { key: 'pilot', label: 'graphs in the pilot (' + ds.length + ')', colour: 'neutral', dash: true, pts: [[0.01, Math.log10(Math.max(1, ds.length))], [0.2, Math.log10(Math.max(1, ds.length))]] }] : [];
  return (
    <section className="ecard" id="plan" aria-labelledby="plan-t">
      <div className="ecard-head"><span className="eid">PLAN</span><h2 id="plan-t" className="h3">How many graphs does the main study need?</h2></div>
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
