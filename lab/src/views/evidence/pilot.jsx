// The pilot's experiments as detail pages: E0 (toy check), E1 (headroom and the exact wall), then the six ideas
// (C1 leximax, E3 encodings, C2 stitching, C3 exact window, C4 linkage, the full method). Every number comes from the
// recorded runs (lab-data.json) through core/agg.js, the code test/port.test.mjs checks against the thesis tables.
import { useMemo, useState } from 'react';
import { RowsChart, LinesChart, SharesChart, HeatChart, DotHist, DivergingBars } from '../../charts.jsx';
import { Segmented, Select, Figure, Icon } from '../../ui.jsx';
import { Stage, Wall, WALL_FAMS, WALL_NS, webgl } from '../../scenes.jsx';
import { S, I, D, baseOf, famName, famLong, FAMILY_COLOUR, pct, sgn } from '../../data.js';
import { toy, profileOf, enumerateOrders } from '../../core/graph.js';
import { toyCheck } from '../../core/beyond.js';
import { E0_ORDERS, E0_LATTICE } from '../../beyond-data.js';
import { Section, SpecSheet, BudgetBar, useContrast, HowSure, MethodRows, Anytime, BUDGET, rich } from './pieces.jsx';
import { LeximaxTie, WindowSlide, StitchCube, KeysDecode, ProfileBars } from './mechanisms.jsx';
import { findingE1, findingE2, findingE3, findingE4, findingE5, findingE6, findingE7 } from '../text.jsx';

// recorded full-budget rows (lab-data.json, written by guide/build.mjs)
export const rowOf = (exp, n, m) => ((D.exps[exp] && D.exps[exp].rows[n]) || []).find(x => x.method === m) || null;
export const meanOf = (exp, n, m) => { const r = rowOf(exp, n, m); return r ? r.mean : null; };
const f3 = x => x === null ? 'n/a' : x.toFixed(3), f2 = x => x === null ? 'n/a' : x.toFixed(2);
const InWords = ({ text }) => <p className="finding"><b>In numbers, at the full budget.</b> {rich(text)}</p>;
const SizePick = ({ id, sizes, n, setN }) => sizes.length > 1 ? <Segmented id={id} label="Operations per graph" value={n} onChange={setN} options={sizes.map(x => [x, String(x)])} /> : null;
const Controls = ({ children }) => <div className="controls ev-controls">{children}</div>;

// ================================================================ E0: the toy, checked by brute force
const TOY = toy(), toyNames = o => o.map(v => TOY.name[v]).join(' ');
export const toyPeak = m => Number((D.toyBase.find(r => r.method === m) || {}).peak);
const HEUR_NAME = { stock: 'creation order', bfs: 'layer by layer', dfs_rpo: 'depth first', post_sinks: 'post-order from the outputs', greedy_delta: 'grow memory least', greedy_small: 'smallest output first', exact: 'exact solver', lower_bound: 'simple lower bound' };
export function toyFacts() {
  const peaks = E0_ORDERS.map(r => Number(r.peak)), lo = Math.min(...peaks), hi = Math.max(...peaks);
  return { orders: peaks.length, lo, hi, atLo: peaks.filter(p => p === lo).length, atHi: peaks.filter(p => p === hi).length };
}
export function E0Body() {
  const orders = useMemo(() => enumerateOrders(TOY), []), profs = useMemo(() => orders.map(o => profileOf(TOY, o)), [orders]);
  const peaks = profs.map(p => Math.max(...p)), best = peaks.indexOf(Math.min(...peaks)), [sel, setSel] = useState(best), F = toyFacts();
  const [check, setCheck] = useState(null), max = Math.max(...profs.flat());
  return (
    <>
      <Section id="picture" title={`All ${F.orders} possible orders, by their peak`} kicker="In one picture">
        <p className="lede-s">The toy graph has eight steps: an input, three branches of two steps each, and a step that mixes them. Steps can run in {F.orders} different legal orders. Each dot below is one of them, placed by the most memory it ever holds at once. Click a dot to see that order step by step.</p>
        <Figure title="Every legal order of the toy, by peak memory" caption={`${F.atLo} orders reach the minimum of ${F.lo}; ${F.atHi} of the ${F.orders} (${pct(F.atHi / F.orders)}) sit at the worst peak, ${F.hi}. A random order is the worst possible order almost half the time.`}
          table={() => <table><thead><tr><th className="num">Peak</th><th className="num">Orders</th></tr></thead><tbody>{[...new Set(peaks)].sort((a, b) => a - b).map(p => <tr key={p}><td className="num">{p}</td><td className="num">{peaks.filter(x => x === p).length}</td></tr>)}</tbody></table>}>
          <DotHist peaks={peaks} selected={sel} onPick={setSel} labelOf={i => toyNames(orders[i])} />
        </Figure>
        <div className="mech-h">Order <span className="mono">{toyNames(orders[sel])}</span>: memory at each step</div>
        <ProfileBars order={orders[sel]} prof={profs[sel]} max={max} height={150} label="memory at each step of the chosen order" />
      </Section>
      <Section id="did" title="What we did" kicker="Setup">
        <SpecSheet items={[['Graph', `toy kitchen: ${TOY.n} steps, tensor sizes ${TOY.size.join(', ')}`], ['Orders', `all ${F.orders} legal orders, enumerated`], ['Done sets', `${E0_LATTICE.length}, the states the exact solver walks through`], ['Checked', 'C++ simulator, exact solver and every production heuristic'], ['Recorded in', 'results/e0_toy_orders.csv, e0_baselines.csv, e0_lattice_nodes.csv']]} />
        <Figure title="What the usual orders get on the toy" table={() => <table><thead><tr><th>Order</th><th className="num">Peak</th></tr></thead><tbody>{D.toyBase.map(r => <tr key={r.method}><td>{HEUR_NAME[r.method] || r.method}</td><td className="num">{r.peak}</td></tr>)}</tbody></table>}
          caption={`Layer-by-layer scheduling, the natural choice for a framework, ${toyPeak('bfs') === F.hi ? 'hits the worst peak of all' : `peaks at ${toyPeak('bfs')}`}. The simple lower bound (${toyPeak('lower_bound')}) sits below the true optimum (${toyPeak('exact')}): it is a bound, not an answer.`}>
          <ul className="heurlist">{D.toyBase.map(r => <li key={r.method}><span>{HEUR_NAME[r.method] || r.method}</span><b className="mono">{r.peak}</b>{r.order !== '-' && <span className="mono muted">{r.order}</span>}</li>)}</ul>
        </Figure>
      </Section>
      <Section id="check" title="Check it in your browser" kicker="Live check">
        <p>The page enumerates all orders again with the browser port of the simulator and compares each one, step by step, with what the C++ run recorded.</p>
        <div className="row"><button type="button" className="primary" onClick={() => setCheck(toyCheck(TOY, E0_ORDERS))}><Icon name="play" />Check all {F.orders} orders</button>
          {check && <p className={'checkline ' + (check.same === check.recorded ? 'ok' : 'bad')} role="status"><Icon name={check.same === check.recorded ? 'check' : 'x'} />{check.same} of {check.recorded} recorded orders agree on every step's memory; peaks {check.minPeak} to {check.maxPeak}, minimum reached by {check.optCount} orders.{check.mismatches.length ? ` Differ: ${check.mismatches.slice(0, 3).join('; ')}` : ''}</p>}</div>
      </Section>
    </>
  );
}

// ================================================================ E1: headroom, and where the exact solver stops
// 3D towers (one per family and size) with a chart twin and a table; the scene shows where the optimum is unknown.
export function WallFigure({ focus, caption }) {
  // phones get the chart first (the towers need width to read); in 3D there the camera starts further back so all of it fits
  const narrow = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(max-width: 760px)').matches, far = narrow ? 2.6 : 1;
  const [three, setThree] = useState(webgl() && !narrow), [runKey, setRunKey] = useState(0), rows = D.e1;
  const cell = (f, n) => rows.find(x => x.family === f && x.n === n);
  const series = [...WALL_FAMS.map(f => ({ key: f, label: famName(f), colour: FAMILY_COLOUR[f], pts: WALL_NS.map(n => cell(f, n)).filter(Boolean).map(r => [r.n, Math.log10(Math.max(1, r.states))]) })),
    { key: 'cap', label: 'cap: 500,000 done sets', colour: 'bad', dash: true, pts: [[24, Math.log10(5e5)], [200, Math.log10(5e5)]] }];
  return (
    <Figure title="Work of the exact solver, by family and size" caption={`${three ? `Each tower is one family at one size, the median over its ${rows[0].total} test graphs; red towers hit the cap on some graphs.` : `Each line is one family across the sizes, the median over its ${rows[0].total} test graphs; the dashed line is the cap.`} ${caption}`}
      tools={webgl() ? <button type="button" aria-pressed={three} onClick={() => setThree(!three)}><Icon name={three ? 'budget' : 'cube'} />{three ? 'Show as chart' : 'Show in 3D'}</button> : null}
      table={() => <table><thead><tr><th>Family</th>{WALL_NS.map(n => <th className="num" key={n}>{n} ops</th>)}</tr></thead><tbody>{WALL_FAMS.map(f => <tr key={f}><td>{famName(f)}</td>{WALL_NS.map(n => { const r = cell(f, n); return <td className="num" key={n}>{r ? `${Math.round(r.states).toLocaleString('en-US')}${r.solved < r.total ? ` (${r.solved}/${r.total} solved)` : ''}` : '–'}</td>; })}</tr>)}</tbody></table>}>
      {three ? <Stage height={430} camera={{ position: [0.4 - 4 * far, 1.3 + 6.5 * far, 0.3 + 11.3 * far], fov: 36 }} target={[0.4, 1.3, 0.3]} label="Towers of exact-solver work for six graph families at four sizes, under a ceiling at the solver's cap"
        corner={<button type="button" onClick={() => setRunKey(x => x + 1)}><Icon name="restart" />Replay</button>}>
        <Wall cells={rows} famLabel={famName} focus={focus} runKey={runKey} />
      </Stage>
        : <LinesChart series={series} xlog xmin={24} xmax={200} ymin={1} ymax={6} yticks={[1, 2, 3, 4, 5, 6]} yfmt={v => ['', '10', '100', '1k', '10k', '100k', '1M'][Math.round(v)] || ''} xticks={WALL_NS} height={320}
          xlabel="operations in the graph (log scale)" ylabel="done sets the exact solver visits (median, log scale)" />}
    </Figure>
  );
}
export function e1Facts() {
  const solved = D.e1.filter(r => r.bestOf && r.family !== 'chain'), top = solved.slice().sort((a, b) => b.bestOf[0] - a.bestOf[0])[0];
  return { topWaste: top.bestOf[0] - 1, top, walls: D.e1.filter(r => r.solved < r.total), graphs: D.e1.reduce((a, r) => a + r.total, 0) };
}
const REFS = [['best_of', 'best production heuristic'], ['stock', 'creation order'], ['bfs', 'layer by layer'], ['dfs_rpo', 'depth first'], ['post_sinks', 'post-order from the outputs'], ['greedy_delta', 'grow memory least'], ['greedy_small', 'smallest output first'], ['random', 'a random order (median)']];
export function E1Body() {
  const [refKey, setRef] = useState('best_of'), [dist, setDist] = useState('all');
  const rows = useMemo(() => {
    const groups = {}, order = ['chain', 'cells1', 'cells3', 'pumpkin', 'layered', 'randwire'];
    for (const x of I) if (x.role === 'test' && (dist === 'all' || x.dist === dist)) (groups[x.family + '|' + x.n] ||= []).push(x);
    return Object.entries(groups).map(([k, xs]) => {
      const [family, n] = k.split('|'), ex = xs.filter(x => x.opt !== null), ratios = ex.map(x => baseOf(x)[refKey] / x.opt).filter(Number.isFinite);
      return { family, n: Number(n), total: xs.length, solved: ex.length, ratios };
    }).sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family) || a.n - b.n);
  }, [refKey, dist]);
  let last = '';
  const chartRows = rows.map(r => { const row = { key: r.family + r.n, label: `${famLong(r.family)}, ${r.n} ops`, colour: r.family === 'chain' ? 'neutral' : 's1', sep: r.family !== last && last !== '',
    v: r.ratios.length ? S.median(r.ratios) : null, lo: r.ratios.length ? S.quantile(r.ratios, 0.25) : null, hi: r.ratios.length ? S.quantile(r.ratios, 0.75) : null, note: `solved exactly: ${r.solved} of ${r.total} graphs` }; last = r.family; return row; });
  const wide = refKey === 'random' || refKey === 'bfs', F = e1Facts();
  return (
    <>
      <Section id="picture" title="The exact wall" kicker="In one picture">
        <p className="lede-s">The exact solver walks through the sets of finished steps ("done sets"). Narrow graphs have few of them, so it stays cheap even at 200 operations; wide, randomly wired graphs have astronomically many, and it gives up at 50. Where it gives up, the optimum is unknown, and only there does a search method have a job.</p>
        <WallFigure caption={`The solver reached its cap of 500,000 done sets on some graphs of ${F.walls.map(r => `${famName(r.family)} ${r.n} (${r.solved} of ${r.total} solved)`).join(', ')}. Difficulty follows the width of the graph, not its size.`} />
      </Section>
      <Section id="happened" title="How much memory the usual orders waste" kicker="What happened">
        <Controls>
          <Select id="e1-ref" label="Order to compare with the optimum" value={refKey} onChange={setRef} options={REFS} />
          <Segmented id="e1-dist" label="Tensor sizes" value={dist} onChange={setDist} options={[['all', 'all'], ['uniform', 'uniform'], ['skewed', 'skewed'], ['shapes', 'CNN-like']]} />
        </Controls>
        <Figure title="Memory used relative to the exact optimum (test graphs)" caption="Dot: median over graphs; line: middle half. No dot means the exact solver hit its cap, so the optimum is unknown there."
          table={() => <table><thead><tr><th>Family and size</th><th className="num">Median</th><th className="num">Middle half</th><th className="num">Solved exactly</th></tr></thead><tbody>{chartRows.map(r => <tr key={r.key}><td>{r.label}</td>{r.v === null ? <td className="num" colSpan={2}>no exact optimum</td> : <><td className="num">{r.v.toFixed(3)}</td><td className="num">{r.lo.toFixed(2)} to {r.hi.toFixed(2)}</td></>}<td className="num">{r.note.replace('solved exactly: ', '')}</td></tr>)}</tbody></table>}>
          <RowsChart rows={chartRows} xmin={1} xmax={wide ? 2.5 : 1.5} ticks={wide ? [1, 1.5, 2, 2.5] : [1, 1.1, 1.2, 1.3, 1.4, 1.5]} fmt={v => v === 1 ? 'optimum' : '+' + Math.round((v - 1) * 100) + '%'} labelWidth={290} valueLabel="median over graphs" missingText="no exact optimum" xlabel="memory used relative to the exact optimum" />
        </Figure>
        <InWords text={findingE1()} />
      </Section>
      <Section id="rule" title="What went forward to the search experiments" kicker="Rule fixed before any search ran">
        <p>A family and size goes forward only if every graph was solved exactly and the best heuristic is above the optimum on at least half of them. The rule picked nine cells, three per size:</p>
        <SpecSheet items={(D.tiers || []).map(t => [`${t.tier} · ${t.n} ops · #${t.rank}`, `${t.cell}: ${t.instances} graphs × ${t.runs_per_instance} seeds, ${Number(t.budget_evaluations).toLocaleString('en-US')} evaluations per run`])} />
      </Section>
    </>
  );
}

// ================================================================ C1: leximax
const FIT_NAME = { peak: 'peak only', lexi: 'leximax', peaksum: 'peak, then sum' };
export function C1Body({ k, setK }) {
  const [n, setN] = useState(50), r = useContrast('C1', k);
  const cenRows = useMemo(() => {
    const census = (D.census || []).filter(x => x.n === n), out = [];
    for (const state of ['random', 'local_opt']) for (const nb of ['swap', 'insert']) for (const fit of ['peak', 'lexi', 'peaksum']) {
      const x = census.find(y => y.state === state && y.nb === nb && y.fit === fit);
      if (x) out.push({ label: `${state === 'random' ? 'random order' : 'good order'}, ${nb === 'swap' ? 'swap' : 'insertion'}, ${FIT_NAME[fit]}`, parts: x.parts, sep: fit === 'peak' && out.length > 0 });
    }
    return out;
  }, [n]);
  return (
    <>
      <Section id="how" title="How the idea works" kicker="On the toy, computed live">
        <p className="lede-s">Peak memory is a maximum, so most small changes to an order leave it exactly where it was: the search sees a flat plateau. Leximax compares the whole memory profile, sorted from the largest step down, and so tells apart orders the peak calls equal.</p>
        <LeximaxTie />
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Controls><SizePick id="c1-n" sizes={[24, 50]} n={n} setN={setN} /><BudgetBar id="c1-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        <Figure title={`What the score sees around an order, ${n} operations`} caption="Grey is the share of single moves the score cannot tell apart from the current order."
          table={() => <table><thead><tr><th>State, move, score</th><th className="num">Better</th><th className="num">Equal</th><th className="num">Worse</th></tr></thead><tbody>{cenRows.map(x => { const t = x.parts.reduce((a, b) => a + b, 0); return <tr key={x.label}><td>{x.label}</td>{x.parts.map((p, i) => <td className="num" key={i}>{(100 * p / t).toFixed(1)} %</td>)}</tr>; })}</tbody></table>}>
          <SharesChart rows={cenRows} names={['neighbour is better', 'equal: the score cannot tell', 'worse']} />
        </Figure>
        <MethodRows exp="e2" n={n} k={k} methods={['ls_insert_lexi', 'ls_insert_equal', 'ls_insert_peaksum', 'ls_insert_strict', '|', 'ls_swap_lexi', 'ls_swap_equal', 'ls_swap_strict']} band="ls_insert_equal" bandLabel="control"
          focus={['ls_insert_lexi', 'ls_insert_equal']} labelWidth={260} title={`Local search under each score, ${n} operations`} caption="Judged on the true peak. Dot: median over graphs; line: middle half of the graphs." />
        <InWords text={findingE2()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Predeclared contrast C1, 50 operations">
        <HowSure r={r} k={k} idea="Leximax" control="accepting equal moves" rule="Leximax is kept only if it beats the accept-equal climber on the true peak: the 95 % interval of the difference must lie above zero, Holm-corrected over the six contrasts." />
      </Section>
    </>
  );
}

// ================================================================ E3: the encodings and baselines
export function E3Body({ k, setK }) {
  const [n, setN] = useState(50);
  return (
    <>
      <Section id="how" title="How the encoding works" kicker="On the toy, computed live">
        <p className="lede-s">BRKGA, the published baseline, does not evolve orders. It evolves one priority per step, and a decoder turns them into an order: always run the ready step with the highest priority. Every vector of priorities gives a legal order, but many vectors give the same one.</p>
        <KeysDecode />
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Controls><SizePick id="e3-n" sizes={[24, 50, 100]} n={n} setN={setN} /><BudgetBar id="e3-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        <MethodRows exp="e3" n={n} k={k} methods={['random_search', 'greedy_multistart', 'ls_insert_equal', 'beam_search', '|', 'brkga_p32', 'brkga_p128', 'brkga_p32_seeded', '|', 'ga_keys_p32', 'ga_keys_p128', '|', 'ga_ppx_p32', 'ga_ppx_p128', 'ga_ppx_p32_seeded']}
          title={`Baseline ladder, ${n} operations`} caption="All methods get the same budget and the same cost meter. Dot: median over graphs; line: middle half." />
        <Anytime exp="e3" n={n} methods={['random_search', 'ls_insert_equal', 'beam_search', 'brkga_p128', 'ga_keys_p128', 'ga_ppx_p128']} title={`Headroom closed against effort, ${n} operations`} />
        <InWords text={findingE3()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Exploratory">
        <p>E3 sets the baselines; no contrast was declared on it before the runs. Two readings hold at every size: beam search, the exact solver with a width limit, is hard to beat where it fits, and random keys beat orders with PPX inside the same GA. To test any pair graph by graph, use the <a href="#experiments/tools">comparison tool</a>.</p>
      </Section>
    </>
  );
}

// ================================================================ C2: PX-peak stitching
const PX_COL = { layered: 's1', cells3: 's7', pumpkin: 's2', randwire: 's8', cells1: 's3' };
export function C2Body({ k, setK }) {
  const [n, setN] = useState(50), r = useContrast('C2', k);
  const fams = [...new Set((D.px || []).map(x => x.family))];
  const pooled = (fm, src) => { const rs = D.px.filter(x => x.family === fm && x.source === src), w = rs.reduce((a, x) => a + x.instances, 0); return w ? 100 * rs.reduce((a, x) => a + x.gainShare * x.instances, 0) / w : 0; };
  const series = fams.map(fm => ({ key: fm, label: fm === 'cells1' ? 'cells, one joint (decomposable)' : famName(fm), colour: PX_COL[fm] || 'neutral', dash: fm === 'cells1', pts: ['random', 'local_opt', 'ga_pop'].map((s, i) => [i, pooled(fm, s)]) }));
  const top = Math.max(10, Math.ceil(Math.max(...series.flatMap(s => s.pts.map(p => p[1]))) / 10) * 10);
  return (
    <>
      <Section id="how" title="How the idea works" kicker="On the toy, computed live, in 3D">
        <p className="lede-s">An order is a path through the cube of done sets, from nothing finished to everything finished. Two parent orders that pass through the same done set can swap tails there. PX-peak cuts both parents at every shared done set and, stretch by stretch, keeps the one whose highest point is lower.</p>
        <StitchCube />
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Figure title="How often the stitched child beats both parents" caption="Parents from three sources of rising quality. The dashed family is decomposable by construction, so gains there are not a contribution."
          table={() => <table><thead><tr><th>Family</th><th className="num">Random parents</th><th className="num">Local optima</th><th className="num">GA population</th></tr></thead><tbody>{series.map(s => <tr key={s.key}><td>{s.label}</td>{s.pts.map(p => <td className="num" key={p[0]}>{p[1].toFixed(1)} %</td>)}</tr>)}</tbody></table>}>
          <LinesChart series={series} xmin={0} xmax={2} ymin={0} ymax={top} yticks={[0, 5, top]} yfmt={v => v + '%'} xticks={[0, 1, 2]} xfmt={v => ['random orders', 'local optima', 'GA population'][v]} height={290}
            xlabel="where the two parents come from (quality rises to the right)" ylabel="parent pairs whose child beats both parents" />
        </Figure>
        <Controls><SizePick id="c2-n" sizes={[24, 50]} n={n} setN={setN} /><BudgetBar id="c2-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        <MethodRows exp="e4" n={n} k={k} methods={['ga_px_p32', 'ga_px_p32_free', '|', 'ga_ppx_p32', 'ga_copybetter_p32', 'ga_randblock_p32']} band="ga_ppx_p32" bandLabel="PPX" focus={['ga_px_p32', 'ga_ppx_p32']}
          title={`PX-peak inside the GA, ${n} operations`} caption="Two controls: copy the better parent, and a random stretch at the same cuts. If they score like PX-peak, its gain is selection pressure, not stitching. Dot: median over graphs; line: middle half." />
        <InWords text={findingE4()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Predeclared contrast C2, 50 operations">
        <HowSure r={r} k={k} idea="PX-peak" control="PPX crossover" rule="PX-peak earns a place only if a non-decomposable family exceeds 5 % strict gain with local-optimum parents, and it must beat PPX inside the GA." />
      </Section>
    </>
  );
}

// ================================================================ C3: the exact window
export function C3Body({ k, setK }) {
  const [n, setN] = useState(50), r = useContrast('C3', k);
  const plain = meanOf('e6', 50, 'ga_ppx_p32'), peak = meanOf('e6', 50, 'ga_ppx_p32_lns10'), rnd = meanOf('e6', 50, 'ga_ppx_p32_rndwin10');
  return (
    <>
      <Section id="how" title="How the idea works" kicker="On the toy, computed live">
        <p className="lede-s">Freeze the order everywhere except a short stretch of consecutive steps, and solve that stretch exactly: the exact solver is fast on a few steps. The idea under test is where to put the stretch: on the most crowded moment (the peak), or anywhere.</p>
        <WindowSlide />
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Controls><SizePick id="c3-n" sizes={[50, 100]} n={n} setN={setN} /><BudgetBar id="c3-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        <MethodRows exp="e6" n={n} k={k} methods={['ga_ppx_p32_lns6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_lns14', 'ga_ppx_p32_rndwin10', 'ga_ppx_p32', '|', 'lns_only_peak10', 'lns_only_rndwin10']} band="ga_ppx_p32_rndwin10" bandLabel="random window"
          focus={['ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10']} title={`Exact window, ${n} operations`} caption="The solver's work is charged in the same unit as evaluations. The last two rows use no evolution: start from the best heuristic and repeat the window step." />
        <Anytime exp="e6" n={n} methods={['ga_ppx_p32', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'lns_only_peak10', 'lns_only_rndwin10']} focus={['ga_ppx_p32', 'ga_ppx_p32_rndwin10']} title={`With and without the exact window, ${n} operations`} />
        <InWords text={findingE6()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Predeclared contrast C3, 50 operations">
        <HowSure r={r} k={k} idea="The window on the peak" control="the same window at a random place" rule={'C3 as "aim at the peak" is kept only if the peak window beats the random window at equal cost.'} />
        <p className="rule"><Icon name="info" /><span><b>The window itself works; aiming it does not.</b> At 50 operations the GA closes {f3(plain)} of the headroom on average, {f3(peak)} with the window on the peak and {f3(rnd)} with the window at random. Window against no window was not a predeclared contrast, so that gain is exploratory; E8 carries it beyond the exact wall.</span></p>
      </Section>
    </>
  );
}

// ================================================================ C4: linkage
export function C4Body({ k, setK }) {
  const [n, setN] = useState(50), [pop, setPop] = useState(32), [hover, setHover] = useState(null), ra = useContrast('C4a', k), rb = useContrast('C4b', k);
  const toyL = (D.linkage || []).find(l => l.id === 'toy'), mx = toyL ? Math.max(0.001, ...toyL.empirical.flat()) : 1;
  return (
    <>
      <Section id="how" title="How the idea works" kicker="Measured on the toy">
        <p className="lede-s">Gene-pool optimal mixing copies whole groups of steps from a donor order into a receiver. The claim under test: groups taken from the graph (or learned from the population) beat random groups of the same sizes. Below, the pairs of steps that really interact on the toy, next to what the graph's edges say.</p>
        {toyL && <Figure title="Toy graph: measured linkage against what the graph says" caption="Left: how often moving one step changes whether moving the other helps. Middle and right: two readings of the graph. Darker is stronger. Point at a cell to highlight that pair in all three.">
          <div className="heat-trio">
            <HeatChart m={toyL.empirical.map(row => row.map(v => v / mx))} labels={toyL.names} title="measured linkage" hover={hover} onHover={setHover} />
            <HeatChart m={toyL.edge} labels={toyL.names} title="producer feeds consumer" hover={hover} onHover={setHover} />
            <HeatChart m={toyL.comparable} labels={toyL.names} title="one must precede the other" hover={hover} onHover={setHover} />
          </div>
        </Figure>}
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Controls><SizePick id="c4-n" sizes={[24, 50, 100]} n={n} setN={setN} /><Segmented id="c4-pop" label="Population" value={pop} onChange={setPop} options={[[16, '16'], [32, '32']]} /><BudgetBar id="c4-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        <MethodRows exp="e5" n={n} k={k} methods={[`gom_structural_p${pop}`, `gom_random_struct_p${pop}`, '|', `gom_learned_p${pop}`, `gom_random_learned_p${pop}`, '|', `gom_univariate_p${pop}`]}
          title={`Group mixing, population ${pop}, ${n} operations`} caption="Each coloured row sits directly above its own random control. Linkage helps only if the coloured interval lies to the right of its control's." />
        <InWords text={findingE5()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Predeclared contrasts C4a and C4b, 50 operations">
        <HowSure r={ra} k={k} idea="Groups from the graph" control="random groups of the same sizes" rule="If the interval of the difference to the size-matched random control includes zero, the linkage claim is not supported." />
        <HowSure r={rb} k={k} idea="Learned groups" control="random groups of the same sizes" />
      </Section>
    </>
  );
}

// ================================================================ Full method against the published baseline, and the ablation
const ABL = [
  ['Exact window', 'lns', 'gom_full_minus_lns', 'gom_plus_lns', 'ga_full_minus_lns', 'ga_plus_lns'],
  ['Leximax', 'lexi', 'gom_full_minus_lexi', 'gom_plus_lexi', 'ga_full_minus_lexi', 'ga_plus_lexi'],
  ['PX-peak', 'px', 'gom_full_minus_px', 'gom_plus_px', 'ga_full_minus_px', 'ga_plus_px'],
  ['Learned groups', 'link', 'gom_full_random_linkage', null, null, null],
];
export function ablationRows() {
  const m = id => meanOf('e7', 50, id), out = [];
  for (const [name, key, gomMinus, gomPlus, gaMinus, gaPlus] of ABL) {
    const parts = [];
    if (gomMinus) parts.push([key === 'link' ? `${name}: replaced by random groups in the full mixing method` : `${name}: taken out of the full mixing method`, m('gom_full') - m(gomMinus), `${f3(m('gom_full'))} with, ${f3(m(gomMinus))} without`]);
    if (gomPlus) parts.push([`${name}: added to plain mixing`, m(gomPlus) - m('gom_base'), `${f3(m(gomPlus))} with, ${f3(m('gom_base'))} without`]);
    if (gaMinus) parts.push([`${name}: taken out of the full GA`, m('ga_full') - m(gaMinus), `${f3(m('ga_full'))} with, ${f3(m(gaMinus))} without`]);
    if (gaPlus) parts.push([`${name}: added to the plain GA`, m(gaPlus) - m('ga_base'), `${f3(m(gaPlus))} with, ${f3(m('ga_base'))} without`]);
    parts.forEach(([label, v, note], i) => out.push({ key: key + i, label, v, note, sep: i === 0 && out.length > 0, strong: key === 'lns' }));
  }
  return out;
}
export function FullBody({ k, setK }) {
  const [n, setN] = useState(50), r = useContrast('Full', k), abl = useMemo(ablationRows, []);
  return (
    <>
      <Section id="picture" title="What each ingredient adds" kicker="In one picture: the ablation, 50 operations">
        <p className="lede-s">Each bar is one ingredient, removed from the full combination or added to the plain version of either skeleton. Right of the line, the ingredient helps; left, it hurts. Bars are differences in mean headroom closed over the graphs.</p>
        <Figure title="Effect of each ingredient on headroom closed (mean over graphs)" caption="The mixing rows ran fewer than 10 generations at this budget (flagged in the chart below), so read them as exploratory."
          table={() => <table><thead><tr><th>Change</th><th className="num">Effect</th><th>With / without</th></tr></thead><tbody>{abl.map(x => <tr key={x.key}><td>{x.label}</td><td className="num">{sgn(x.v, 3)}</td><td>{x.note}</td></tr>)}</tbody></table>}>
          <DivergingBars rows={abl} xlabel="difference in mean headroom closed, with the ingredient minus without" posLabel="helps" negLabel="hurts" labelWidth={360} />
        </Figure>
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs">
        <Controls><SizePick id="full-n" sizes={[50, 100]} n={n} setN={setN} /><BudgetBar id="full-budget" k={k} setK={setK} evals={BUDGET[n]} /></Controls>
        {n === 50 ? <MethodRows exp="e7" n={50} k={k} focus={['gom_full', 'brkga_p32']} methods={['gom_full', 'gom_full_minus_lexi', 'gom_full_minus_px', 'gom_full_minus_lns', 'gom_full_minus_linkage', 'gom_full_random_linkage', '|', 'gom_base', 'gom_plus_lexi', 'gom_plus_px', 'gom_plus_lns', '|',
          'ga_full', 'ga_full_minus_lexi', 'ga_full_minus_px', 'ga_full_minus_lns', '|', 'ga_base', 'ga_plus_lexi', 'ga_plus_px', 'ga_plus_lns', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search']} title="Ablation, 50 operations" caption="Dot: median over graphs; line: middle half." />
          : <MethodRows exp="e7" n={100} k={k} focus={['gom_full', 'brkga_p32']} methods={['gom_full', 'gom_base', '|', 'ga_full', 'ga_base', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search']} title="Core methods, 100 operations" caption="Dot: median over graphs; line: middle half." />}
        <InWords text={findingE7()} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Predeclared contrast: full method against BRKGA, 50 operations">
        <HowSure r={r} k={k} idea="The full method" control="BRKGA, the published baseline" rule="The full method was named before the runs; it must beat BRKGA with the interval above zero, Holm-corrected over the six contrasts." />
      </Section>
    </>
  );
}

export { f2, f3 };
