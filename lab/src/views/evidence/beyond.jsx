// Beyond the pilot: E8 (the exact wall) and the five studies of 2026-12 (combinations, leximax confirmation, CP-SAT,
// memory techniques, fusion search, arena size). Numbers come from the study files themselves, summarized by
// core/beyond.js, which test/beyond.test.mjs checks against what each study wrote down.
import { useMemo, useState } from 'react';
import { RowsChart, DumbbellRows, IntervalMini } from '../../charts.jsx';
import { Segmented, Figure, Icon, Verdict, WinBar } from '../../ui.jsx';
import { S, sgn, pct } from '../../data.js';
import { pairStats } from '../../core/agg.js';
import { e8Pairs } from '../../core/beyond.js';
import { E8, LEXI, ARENA, FUSION, CPSAT, COMBOS, COMBO_GRAPHS, COMBO_SEEDS, COMBO_REPRO, MEM } from '../../beyond-data.js';
import { Section, SpecSheet } from './pieces.jsx';
import { WallFigure } from './pilot.jsx';

const f3 = x => x === null || x === undefined ? 'n/a' : x.toFixed(3), p1 = x => x === null || x === undefined ? 'n/a' : x.toFixed(1) + ' %';

// ================================================================ E8: beyond the exact wall
export const E8_LABEL = { ga_keys_p32_rndwin10: 'GA, keys + random window', lns_only_rndwin10: 'random window alone', brkga_p32: 'BRKGA (prior art)', gom_full: 'full method (mixing)', beam_search: 'beam search' };
const E8_ORDER = ['ga_keys_p32_rndwin10', 'lns_only_rndwin10', 'brkga_p32', 'gom_full', 'beam_search'];
export const E8_GROUPS = [['randwire-n100', 'random wiring, 100 ops'], ['randwire-n200', 'random wiring, 200 ops'], ['pumpkin-n200', 'pumpkin, 200 ops'], ['nets', 'real networks']];
const NETS = ['googlenet', 'darts_imagenet', 'randwire_ws_small'], NET_NAME = { googlenet: 'GoogLeNet', darts_imagenet: 'DARTS (ImageNet)', randwire_ws_small: 'RandWire-WS, small' };
export const e8Row = (group, m) => E8.rows.find(r => r.group === group && r.method === m);
export function e8Facts() {
  const h = m => e8Row('randwire-n100', m).h[0], ws = E8.graphs.find(g => g.group === 'randwire_ws_small');
  const flat = NETS.filter(g => { const x = E8.graphs.find(y => y.group === g); return x && x.ref <= x.bound; }).map(g => NET_NAME[g]);
  return { win: h('ga_keys_p32_rndwin10'), brkga: h('brkga_p32'), beam: h('beam_search'), lns: h('lns_only_rndwin10'), gom: h('gom_full'), flat, wsOver: (ws.ref - ws.bound) / ws.bound, synth: E8.graphs.filter(g => !NETS.includes(g.group)).length };
}
export function E8Body() {
  const [group, setGroup] = useState('randwire-n100'), F = e8Facts();
  const rows = group === 'nets' ? [] : E8_ORDER.map(m => { const r = e8Row(group, m); return { key: m, label: E8_LABEL[m], colour: m === 'ga_keys_p32_rndwin10' ? 's1' : m === 'brkga_p32' ? 's2' : 'neutral', dim: !['ga_keys_p32_rndwin10', 'brkga_p32'].includes(m), strong: m === 'ga_keys_p32_rndwin10',
    v: r && r.h ? r.h[0] : null, lo: r && r.h ? r.h[1] : null, hi: r && r.h ? r.h[2] : null, note: r ? `certified optimal in ${pct(r.certified)} of runs; median gap to the bound ${p1(100 * r.gap)}` : '' }; });
  const pairs = useMemo(() => e8Pairs(E8.graphs, E8.runs, 'ga_keys_p32_rndwin10', 'brkga_p32', 'randwire-n100'), []), st = useMemo(() => pairStats(S, pairs, 2000, 7), [pairs]);
  const n = E8.graphs.filter(g => g.group === group).length;
  return (
    <>
      <Section id="picture" title="Where E8 runs: past the ceiling" kicker="In one picture">
        <p className="lede-s">The pilot graphs were all small enough for the exact solver, so every method was judged against the true optimum. E8 goes where the solver gives up (the red towers) and adds three real networks. There the yardstick is a certified lower bound (the trap bound): no order can go below it, so "headroom closed" measured against it can only understate how good an order is.</p>
        <WallFigure focus={new Set(['randwire|100', 'randwire|200', 'pumpkin|200'])} caption={`E8 takes ${F.synth} fresh test graphs from the three cells beyond the wall, plus GoogLeNet, DARTS and RandWire-WS. ${E8.methods} methods, ${E8.seeds} seeds each, 1,000 evaluations per operation.`} />
      </Section>
      <Section id="happened" title="What happened" kicker="Recorded runs (results/e8_runs.csv)">
        <div className="controls ev-controls"><Segmented id="e8-group" label="Graphs" value={group} onChange={setGroup} options={E8_GROUPS.map(([g, l]) => [g, `${l} (${E8.graphs.filter(x => g === 'nets' ? NETS.includes(x.group) : x.group === g).length})`])} /></div>
        {group !== 'nets' ? <Figure title={`Headroom closed against the certified bound, ${E8_GROUPS.find(x => x[0] === group)[1]}`} caption={`Dot: median over the ${n} graphs of the mean over ${E8.seeds} seeds; line: middle half. 1 would mean the bound itself is reached.`}
          table={() => <table><thead><tr><th>Method</th><th className="num">Median</th><th className="num">Middle half</th><th className="num">Certified optimal</th><th className="num">Median gap to bound</th></tr></thead><tbody>{E8_ORDER.map(m => { const r = e8Row(group, m); return <tr key={m}><td>{E8_LABEL[m]}</td>{r && r.h ? <><td className="num">{f3(r.h[0])}</td><td className="num">{r.h[1].toFixed(2)} to {r.h[2].toFixed(2)}</td></> : <td className="num" colSpan={2}>no headroom</td>}<td className="num">{r ? pct(r.certified) : 'n/a'}</td><td className="num">{r ? p1(100 * r.gap) : 'n/a'}</td></tr>; })}</tbody></table>}>
          <RowsChart rows={rows} xmin={0} xmax={1} ticks={[0, 0.25, 0.5, 0.75, 1]} labelWidth={240} valueLabel="median over graphs" xlabel="headroom closed against the certified lower bound (0 = best heuristic, 1 = the bound)" />
        </Figure>
          : <Figure title="Real networks: how much the best production order wastes" caption="On two of the three networks the best production heuristic is already optimal: there is nothing to win by reordering. Every method finds the optimum on all three.">
            <table className="cmp"><thead><tr><th>Network</th><th className="num">Operations</th><th className="num">Best heuristic</th><th className="num">Optimum</th><th className="num">Waste</th></tr></thead>
              <tbody>{NETS.map(g => { const x = E8.graphs.find(y => y.group === g); return <tr key={g}><td>{NET_NAME[g]}</td><td className="num">{x.n}</td><td className="num">{x.ref.toLocaleString('en-US')}</td><td className="num">{x.bound.toLocaleString('en-US')}{x.exact ? '' : ' (bound)'}</td><td className="num">{x.ref > x.bound ? '+' + Math.round(100 * (x.ref - x.bound) / x.bound) + ' %' : 'none'}</td></tr>; })}</tbody></table>
          </Figure>}
      </Section>
      <Section id="sure" title="How sure we are" kicker="Exploratory: not a predeclared contrast">
        <div className="howsure">
          <div className="howsure-top"><Verdict decision="exploratory" />
            <p className="idea-read">On the {pairs.length} graphs of 100 operations, the GA with keys and a random window closes <b>{Math.abs(st.meanDiff).toFixed(3)}</b> {st.meanDiff >= 0 ? 'more' : 'less'} of the headroom than BRKGA on average (95 % interval {sgn(st.lo, 3)} to {sgn(st.hi, 3)}), better on {st.win}, equal on {st.tie} and worse on {st.loss} graphs.</p></div>
          <WinBar win={st.win} tie={st.tie} loss={st.loss} />
          <p className="rule"><Icon name="flag" /><span>E8 compared {E8.methods} methods after the pilot had already shown which ingredients matter, so its ranking is exploratory. The one claim taken further, leximax at a tight budget, was then tested on fresh graphs with a pre-registered rule: see <a href="#experiments/lexi">the confirmation</a>.</span></p>
        </div>
        <Figure title="Graph by graph, 100 operations" caption={`Each row is one graph: the mean over ${E8.seeds} seeds of each method.`}>
          <DumbbellRows xmin={0.3} xmax={1} ticks={[0.4, 0.6, 0.8, 1]} labelWidth={230} xlabel="headroom closed against the certified bound"
            series={[{ k: 'a', label: E8_LABEL.ga_keys_p32_rndwin10, colour: 's1', shape: 'circle' }, { k: 'b', label: E8_LABEL.brkga_p32, colour: 's2', shape: 'square' }]}
            rows={pairs.slice().sort((x, y) => (S.mean(y.a) - S.mean(y.b)) - (S.mean(x.a) - S.mean(x.b))).map(p => ({ key: p.inst.id, label: p.inst.id.replace('randwire-n100-', ''), pts: { a: S.mean(p.a), b: S.mean(p.b) } }))} />
        </Figure>
      </Section>
    </>
  );
}

// ================================================================ combos: combinations beyond the wall (exploration 2026-12-05)
export const COMBO_LABEL = { ga_keys_p32_rndwin10: 'GA keys + random window (E8 winner)', ga_keys_rndwin10_lexi: '… + leximax', ga_keys_rndwin10_seedheur: '… seeded with the best heuristic', ga_keys_rndwin10_seedbeam25: '… seeded with beam search', ga_keys_rndwin6: '… window of 6 steps',
  ga_keys_rndwin14: '… window of 14 steps', ga_keys_rndwin18: '… window of 18 steps', brkga_p32_rndwin10: 'BRKGA + random window', brkga_p32: 'BRKGA', lns_only_rndwin10: 'random window alone', lns_only_rndwin10_lexi: 'random window alone + leximax', beam_search: 'beam search',
  beam25_then_lns10: 'beam search (25), then window', beam50_then_lns10: 'beam search (50), then window' };
const combo = (cfg, b) => COMBOS.find(r => r.config === cfg && r.budget === b);
export function comboFacts() {
  const base100 = combo('ga_keys_p32_rndwin10', 100), lexi100 = combo('ga_keys_rndwin10_lexi', 100), at1000 = COMBOS.filter(r => r.budget === 1000);
  const beats = at1000.filter(r => r.config !== 'ga_keys_p32_rndwin10').map(r => { const [w, , l] = r.wtl.split('/').map(Number); return { r, w, l }; });
  const groups = new Map(); for (const id of COMBO_GRAPHS) { const [fam, size] = id.split('-'), k = `${fam === 'randwire' ? 'random wiring' : fam} at ${size.slice(1)} operations`; groups.set(k, (groups.get(k) || 0) + 1); }
  const ws = keep => COMBOS.filter(r => keep(r.config)).map(r => r.peak_ws_mb), beam = ws(c => c === 'beam_search');
  return { base100, lexi100, best1000: beats.slice().sort((x, y) => (y.w - y.l) - (x.w - x.l))[0], sigBetter: beats.filter(x => x.r.sign_p < 0.05 && x.w > x.l).length, sigWorse: beats.filter(x => x.r.sign_p < 0.05 && x.w < x.l).length, configs: new Set(COMBOS.map(r => r.config)).size,
    graphs: COMBO_GRAPHS.length, seeds: COMBO_SEEDS, lexiSmallest: COMBOS.filter(r => r.budget === 100).every(r => r.gap_n100 >= lexi100.gap_n100), groupText: [...groups].map(([k, v]) => `${k} (${v})`).join(', '),
    ramSmall: Math.max(...ws(c => !c.includes('beam') && c !== 'ga_keys_rndwin18')), ramWin18: Math.max(...ws(c => c === 'ga_keys_rndwin18')), ramBeam: [Math.min(...beam), Math.max(...beam)] };
}
export function CombosBody() {
  const cfgs = [...new Set(COMBOS.map(r => r.config))].sort((a, b) => combo(b, 100).closed_all - combo(a, 100).closed_all), F = comboFacts();
  return (
    <>
      <Section id="picture" title={`${F.configs} configurations, two budgets`} kicker="In one picture">
        <p className="lede-s">After E8, the study tried the ideas in other combinations on {F.graphs} graphs beyond the wall: seeding, wider windows, leximax, beam-search pipelines. Each was compared with the E8 winner on the same graphs and seeds, at E8's budget and at a tenth of it.</p>
        <Figure title={`Median headroom closed against the certified bound, all ${F.graphs} graphs`} caption="Sorted by the tight budget. The winner of E8 is the reference; '…' continues its name."
          table={() => <table><thead><tr><th>Combination</th><th className="num">100 / op</th><th className="num">vs winner</th><th className="num">sign test p</th><th className="num">1000 / op</th><th className="num">vs winner</th><th className="num">RAM, MB</th></tr></thead>
            <tbody>{cfgs.map(cf => { const a = combo(cf, 100), b = combo(cf, 1000); return <tr key={cf}><td>{COMBO_LABEL[cf] || cf}</td><td className="num">{f3(a.closed_all)}</td><td className="num">{cf === 'ga_keys_p32_rndwin10' ? 'reference' : a.wtl}</td><td className="num">{cf === 'ga_keys_p32_rndwin10' ? '' : a.sign_p.toFixed(2)}</td><td className="num">{f3(b.closed_all)}</td><td className="num">{cf === 'ga_keys_p32_rndwin10' ? 'reference' : b.wtl}</td><td className="num">{b.peak_ws_mb.toFixed(0)}</td></tr>; })}</tbody></table>}>
          <DumbbellRows xmin={0.3} xmax={1} ticks={[0.4, 0.6, 0.8, 1]} labelWidth={260} xlabel="median headroom closed against the certified bound"
            series={[{ k: 'b100', label: '100 evaluations per operation', colour: 's1', shape: 'circle' }, { k: 'b1000', label: '1,000 per operation (E8 budget)', colour: 'neutral', shape: 'square' }]}
            rows={cfgs.map(cf => ({ key: cf, label: COMBO_LABEL[cf] || cf, pts: { b100: combo(cf, 100).closed_all, b1000: combo(cf, 1000).closed_all }, note: combo(cf, 100).closed_all === combo(cf, 1000).closed_all ? 'the same at both budgets' : cf === 'ga_keys_p32_rndwin10' ? 'the reference' : `against the winner over graphs (better/same/worse): ${combo(cf, 100).wtl} at 100 / op, ${combo(cf, 1000).wtl} at 1000 / op` }))} />
        </Figure>
      </Section>
      <Section id="did" title="What we did" kicker="Setup">
        <SpecSheet items={[['Graphs', `${F.graphs} E8 graphs beyond the wall: ${F.groupText}`], ['Seeds', `${F.seeds} per graph for every configuration (the study's README also cites an 8-seed rerun of the closest contenders; those rows are not in these files)`], ['Budgets', '100 and 1,000 full evaluations per operation'], ['Score', 'gap to the certified bound lb_trap; win/tie/loss against the E8 winner'], ['Check', `the four E8 methods rerun here reproduce results/e8_runs.csv: ${COMBO_REPRO.same} of ${COMBO_REPRO.rows} runs give the same best peak (checked in your browser)`], ['Files', 'studies/exploration-2026-12-05/combos/res/summary.csv, and the per-run files of the four E8 methods']]} />
      </Section>
      <Section id="sure" title="How sure we are" kicker="Exploratory">
        <p>{F.seeds} seeds per graph on {F.graphs} graphs only show where to look. At 1,000 evaluations per operation, {F.sigBetter === 0 ? 'no combination beat the winner with a sign test below 0.05' : `${F.sigBetter} combinations beat the winner with a sign test below 0.05`}{F.sigWorse ? `; ${F.sigWorse} were worse by that test` : ''}. At 100 per operation, adding leximax had {F.lexiSmallest ? 'the smallest' : 'a small'} gap to the bound on the 100-operation graphs ({F.lexi100.gap_n100.toFixed(1)} % against {F.base100.gap_n100.toFixed(1)} %), better on {F.lexi100.wtl.split('/')[0]}, equal on {F.lexi100.wtl.split('/')[1]} and worse on {F.lexi100.wtl.split('/')[2]} of {F.graphs} graphs. That lead was taken to a pre-registered test on fresh graphs: <a href="#experiments/lexi">the confirmation</a>.</p>
        <p className="note">Memory of the solvers themselves, measured as peak working set: the GA, BRKGA and windows of up to 14 steps stay at or under {F.ramSmall.toFixed(1)} MB; an 18-step window takes {F.ramWin18.toFixed(0)} MB; beam search takes {F.ramBeam[0].toFixed(0)} to {F.ramBeam[1].toFixed(0)} MB.</p>
      </Section>
    </>
  );
}

// ================================================================ lexi: the pre-registered confirmation
export function LexiBody() {
  const d = LEXI.doc, recomputed = useMemo(() => pairStats(S, LEXI.pairs, 2000, 7), []), N = LEXI.pairs.length, seeds = LEXI.pairs[0].a.length;
  const perCell = new Map(); for (const g of LEXI.fresh) { const k = g.id.replace(/-c\d+$/, ''); perCell.set(k, (perCell.get(k) || 0) + 1); }
  const cellSize = [...new Set(perCell.values())];
  const freshText = `${LEXI.fresh.length} fresh random-wiring graphs: ${[...new Set(LEXI.fresh.map(g => g.n))].sort((a, b) => a - b).join(' and ')} operations, ${[...new Set(LEXI.fresh.map(g => g.id.split('-')[2]))].join(' and ')} sizes, ${cellSize.length === 1 ? `${cellSize[0]} per cell` : 'unequal cells'}, none in any earlier run (hash-checked)`;
  const rows = LEXI.pairs.map(p => ({ key: p.inst.id, label: p.inst.id.replace('randwire-', ''), pts: { a: S.mean(p.a), b: S.mean(p.b) }, d: S.mean(p.a) - S.mean(p.b) })).sort((x, y) => y.d - x.d);
  const lo = Math.floor(Math.min(...rows.flatMap(r => [r.pts.a, r.pts.b])) * 10) / 10;
  const blocks = [['Primary: 100 evaluations per operation', d.primary, 'confirmatory'], ['S1: 1,000 per operation', d.s1, 'exploratory'], ['S2: control given the same wall-clock time', d.s2, 'exploratory']];
  return (
    <>
      <Section id="picture" title={`${N} fresh graphs, one predeclared test`} kicker="In one picture">
        <p className="lede-s">The exploration suggested that leximax helps the E8 winner when the budget is tight. A suggestion from a search over many combinations is easy to over-read, so it was written down first (rule, graphs, seeds, analysis), committed, and only then run on {N} graphs no earlier run had seen.</p>
        <Figure title="Headroom closed against the certified bound, per fresh graph" caption={`Mean over ${seeds} seeds per graph, sorted by the difference. Leximax is better on ${d.primary.win}, equal on ${d.primary.tie} and worse on ${d.primary.loss} of the ${N} graphs.`}
          table={() => <table><thead><tr><th>Graph</th><th className="num">With leximax</th><th className="num">Without</th><th className="num">Difference</th></tr></thead><tbody>{rows.map(r => <tr key={r.key}><td>{r.key}</td><td className="num">{f3(r.pts.a)}</td><td className="num">{f3(r.pts.b)}</td><td className="num">{sgn(r.d, 3)}</td></tr>)}</tbody></table>}>
          <DumbbellRows xmin={lo} xmax={1} ticks={[lo, (lo + 1) / 2, 1].map(x => Math.round(x * 100) / 100)} labelWidth={200} xlabel={`headroom closed against the certified bound, mean over ${seeds} seeds`}
            series={[{ k: 'a', label: 'GA keys + random window + leximax', colour: 's1', shape: 'circle' }, { k: 'b', label: 'the same without leximax (control)', colour: 'neutral', shape: 'square' }]} rows={rows} />
        </Figure>
      </Section>
      <Section id="sure" title="How sure we are" kicker="Pre-registered, confirmatory">
        <div className="howsure">
          <div className="howsure-top"><Verdict decision="confirmed" />
            <p className="idea-read">Leximax closes <b>{d.primary.meanDiff.toFixed(3)}</b> more of the headroom (95 % interval {sgn(d.primary.lo, 3)} to {sgn(d.primary.hi, 3)}), exact one-sided Wilcoxon p = {d.primary.p.toExponential(1)}. The rule, fixed in advance: keep if the interval lies above zero and p is below 0.05. Both hold.</p></div>
          <table className="cmp"><thead><tr><th>Test</th><th></th><th className="num">Difference</th><th>95 % interval</th><th className="num">better/same/worse</th></tr></thead>
            <tbody>{blocks.map(([name, b, kind]) => <tr key={name}><td>{name}</td><td className="muted">{kind}</td><td className="num">{sgn(b.meanDiff, 3)}</td><td><IntervalMini lo={b.lo} hi={b.hi} mid={b.meanDiff} width={150} m={0.08} /></td><td className="num">{b.win}/{b.tie}/{b.loss}</td></tr>)}</tbody></table>
          <p className="note">Recomputed here from the raw run files: {sgn(recomputed.meanDiff, 3)}, {recomputed.win}/{recomputed.tie}/{recomputed.loss} (the interval is the page's own bootstrap: {sgn(recomputed.lo, 3)} to {sgn(recomputed.hi, 3)}). The point estimate is below the minimum effect of interest, 0.05, which the interval still contains: the gain is reliable but modest.</p>
        </div>
      </Section>
      <Section id="did" title="What we did" kicker="Setup">
        <SpecSheet items={[['Graphs', freshText], ['Methods', 'GA with random keys and a random 10-step exact window, with and without leximax acceptance'], ['Runs', `2 methods × ${N} graphs × ${seeds} seeds at 100 evaluations per operation; S1 at 1,000; S2 wall-clock matched`], ['Generations', `at least ${d.minGens} per run (the rule asks for 10)`], ['Decision rule', 'keep if the 95 % interval lies above zero and the exact one-sided Wilcoxon p < 0.05'], ['Files', 'studies/leximax-confirm: PREREGISTRATION.md, RESULTS.md, res/']]} />
      </Section>
    </>
  );
}

// ================================================================ CP-SAT: an exact solver of another kind, beyond the wall
export function cpsatFacts() {
  const opt = CPSAT.rows.filter(r => r.status === 'OPTIMAL');
  const gaps = n => CPSAT.rows.filter(r => r.id.startsWith('randwire') && r.n === n).map(r => r.gapE8), V = CPSAT.validation;
  return { ...CPSAT, optAtBound: opt.every(r => r.e8Best === r.lb), better: CPSAT.rows.filter(r => r.newBest), m100: S.median(gaps(100)), m200: S.median(gaps(200)), maxGap: Math.max(...CPSAT.rows.map(r => r.gapE8)),
    valN: V.length, valSame: V.filter(r => r.same_opt === 'True').length, valProved: V.filter(r => r.status === 'OPTIMAL').length };
}
export function CpsatBody() {
  const F = cpsatFacts(), rows = CPSAT.rows.slice().sort((a, b) => a.id < b.id ? -1 : 1);
  const top = Math.ceil(Math.max(...rows.flatMap(r => [r.gapE8, r.gapCpsat])) / 5) * 5;
  return (
    <>
      <Section id="picture" title="Is the bound weak, or the search?" kicker="In one picture">
        <p className="lede-s">On random wiring, the best order any E8 run found sits a median {F.m100.toFixed(1)} % (100 operations) and {F.m200.toFixed(1)} % (200 operations) above the certified bound, up to {F.maxGap.toFixed(1)} %; a typical single run sits further above. Either the orders are poor or the bound is loose. A constraint solver (CP-SAT, a "cumulative" scheduling model) can do both jobs: search for a better order and prove a higher bound. It started from the best E8 order and the bound, with 120 s per graph.</p>
        <Figure title="Gap to the certified bound, per graph" caption={`u, s, c: uniform, skewed and CNN-like tensor sizes; ✓: proved optimal. Two marks stacked on one spot: both are equal. CP-SAT proved ${F.optimal} of ${F.graphs} optimal, found a better order on ${F.newBest} and raised no lower bound.`}
          table={() => <table><thead><tr><th>Graph</th><th className="num">Bound</th><th className="num">Best E8</th><th className="num">CP-SAT</th><th>Status</th><th className="num">Time, s</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td>{r.id}</td><td className="num">{r.lb}</td><td className="num">{r.e8Best}</td><td className="num">{r.peak}{r.newBest ? ' (new best)' : ''}</td><td>{r.status === 'OPTIMAL' ? 'proved optimal' : 'feasible'}</td><td className="num">{r.time.toFixed(0)}</td></tr>)}</tbody></table>}>
          <DumbbellRows xmin={0} xmax={top} ticks={Array.from({ length: top / 5 + 1 }, (_, i) => i * 5)} fmt={v => v.toFixed(0) + ' %'} labelWidth={230} xlabel="peak above the certified lower bound"
            series={[{ k: 'e8', label: 'best order from E8', colour: 'neutral', shape: 'square' }, { k: 'cp', label: 'CP-SAT, 120 s', colour: 's1', shape: 'circle' }]}
            rows={rows.map(r => ({ key: r.id, label: r.id.replace('-uniform', '-u').replace('-skewed', '-s').replace('-shapes', '-c') + (r.status === 'OPTIMAL' ? ' ✓' : ''), pts: { e8: r.gapE8, cp: r.gapCpsat }, note: r.status === 'OPTIMAL' ? 'proved optimal' : r.newBest ? `better order: ${r.e8Best} → ${r.peak}` : '' }))} />
        </Figure>
      </Section>
      <Section id="sure" title="What it tells us" kicker="Exploratory">
        <p>{F.optAtBound ? `All ${F.optimal} proofs came on graphs where the E8 order already matched the bound, so CP-SAT only confirmed what the bound already certified.` : `${F.optimal} proofs.`} It never moved a bound, so those gaps stay open: this model cannot say whether the orders or the bound are weak there. The two better orders ({F.better.map(r => `${r.e8Best} → ${r.peak}`).join(', ')}) show the GA's orders are close but not always optimal.</p>
        {CPSAT.long.length > 0 && <p className="note">Longer runs, 600 s on {CPSAT.long.length} graphs: {CPSAT.long.filter(r => r.status === 'OPTIMAL').length} proved optimal, {CPSAT.long.filter(r => r.boundGain > 0).length} raised the bound.</p>}
      </Section>
      <Section id="did" title="What we did" kicker="Setup">
        <SpecSheet items={[['Model', 'one position per step, all different, edges respected; each tensor an interval from its producer to its last consumer; cumulative ≤ peak; minimise the peak'], ['Start', 'hinted with the best E8 order; floor at the certified bound'], ['Budget', '120 s per graph, 3 workers (600 s for the long runs)'], ['Checked', `every returned order re-simulated by the lab’s own simulator; first, ${F.valN} graphs with a known optimum: CP-SAT found it on ${F.valSame} and proved it on ${F.valProved}`], ['Files', 'studies/cpsat: e8_cpsat.csv, e8_cpsat_long.csv, validation.csv']]} />
      </Section>
    </>
  );
}

// ================================================================ memory techniques combined with ordering
const MEM_NAME = { googlenet: 'GoogLeNet', darts_imagenet: 'DARTS (ImageNet)', randwire_ws_small: 'RandWire-WS, small' };
export function memFacts() {
  const real = ['googlenet', 'darts_imagenet'], syn = MEM.filter(r => !real.includes(r.group)), save = syn.map(r => 100 - r.A_best), g = MEM.find(r => r.group === 'googlenet');
  const inplace = Math.max(...MEM.map(r => Math.abs(r.B_best - r.A_best))), zero = Math.max(...MEM.filter(r => r.C_best !== null).map(r => Math.abs(r.C_best - r.A_best)));
  return { saveLo: Math.min(...save), saveHi: Math.max(...save), realSave: real.map(x => 100 - MEM.find(r => r.group === x).A_best), googFusion: 100 - g.D_best, inplace, zero };
}
export function MemBody() {
  const F = memFacts();
  return (
    <>
      <Section id="picture" title="Reordering against the other memory tricks" kicker="In one picture">
        <p className="lede-s">Compilers have other ways to save memory: run an operation in place, write concatenations straight into their output (zero copy), or fuse a chain of operations so the tensors between them never exist. This study put each next to reordering, alone and combined, on the same graphs.</p>
        <Figure title="Peak memory as a share of the creation-order peak" caption="Each row: one real network, or the median of a group of synthetic graphs. Lower is better; the dashed line is the order the graph was written in."
          table={() => <table><thead><tr><th>Graph or group</th><th className="num">Reorder only</th><th className="num">In place + zero copy, reordered</th><th className="num">Fusion only</th><th className="num">Everything, reordered</th><th>Solver</th></tr></thead><tbody>{MEM.map(r => <tr key={r.group}><td>{MEM_NAME[r.group] || r.group}</td><td className="num">{p1(r.A_best)}</td><td className="num">{p1(r.BC_best)}</td><td className="num">{p1(r.D_stock)}</td><td className="num">{p1(r.BCD_best)}</td><td>{r.how === 'dp-exact' ? 'exact' : 'local search'}</td></tr>)}</tbody></table>}>
          <DumbbellRows xmin={40} xmax={105} ticks={[40, 60, 80, 100]} fmt={v => v.toFixed(0) + ' %'} refLine={{ v: 100, label: 'creation order' }} labelWidth={220} xlabel="peak memory, % of the peak in creation order"
            series={[{ k: 'A', label: 'reorder only', colour: 's1', shape: 'circle' }, { k: 'D', label: 'fusion only', colour: 's2', shape: 'square' }, { k: 'BCD', label: 'all techniques, then reorder', colour: 's3', shape: 'diamond' }]}
            rows={MEM.map((r, i) => ({ key: r.group, label: MEM_NAME[r.group] || r.group, sep: i === 3, pts: { A: r.A_best, D: r.D_stock, BCD: r.BCD_best }, note: `${r.k} graph${r.k > 1 ? 's' : ''}, ${r.how === 'dp-exact' ? 'exact solver' : 'local search'}` }))} />
        </Figure>
      </Section>
      <Section id="sure" title="What it tells us" kicker="Exploratory">
        <p>Reordering alone saves {F.saveLo.toFixed(0)} to {F.saveHi.toFixed(0)} % on the synthetic graphs and RandWire-WS, and {F.realSave.every(x => x === 0) ? 'nothing' : F.realSave.map(x => x.toFixed(0) + ' %').join(' and ')} on GoogLeNet and DARTS, whose peak sits in the stem, before any branching. In-place operations and zero-copy concatenation change the live peak by at most {Math.max(F.inplace, F.zero).toFixed(1)} percentage points. Fusion is the only technique here that moves a stem peak: {F.googFusion.toFixed(1)} % off GoogLeNet. Which chains to fuse is the follow-up: <a href="#experiments/fusion">fusion search</a>.</p>
        <p className="note">Assumptions: which operations may run in place is a naming rule on the real graphs and 30 % of single-input operations on synthetic ones; a fused chain needs no working memory, so the fusion gains are upper bounds.</p>
      </Section>
    </>
  );
}

// ================================================================ fusion search: which chains to fuse, chosen with the order
export function fusionFacts(alpha = 0) {
  const rows = FUSION.at(alpha), g = rows.find(r => r.group === 'googlenet');
  return { rows, goog: g, joint: g.joint / g.stock, all: g.all / g.stock, none: g.none / g.stock, helped: rows.filter(r => r.joint < r.none).length, worseAll: rows.filter(r => r.all > r.none).length };
}
export function FusionBody() {
  const [alpha, setAlpha] = useState(0), F = fusionFacts(alpha);
  const rows = F.rows.map(r => ({ key: r.graph, label: MEM_NAME[r.group] || `${r.group} ${r.graph.slice(-3)}`, pts: { none: 100 * r.none / r.stock, all: 100 * r.all / r.stock, joint: 100 * r.joint / r.stock }, note: `${r.k} of ${r.edges} fusible edges fused in the best choice; peak at ${r.peakOp}` }));
  return (
    <>
      <Section id="picture" title="Fuse what, in which order?" kicker="In one picture">
        <p className="lede-s">Fusing every chain is not always good: a fused chain can keep a large tensor alive longer. Here a search chooses which edges to fuse and the order together, and fused convolution chains pay for their working memory (α times the largest tensor they remove).</p>
        <div className="controls ev-controls"><Segmented id="fu-alpha" label="Working memory of a fused conv chain (α)" value={alpha} onChange={setAlpha} options={FUSION.alphas.map(a => [a, String(a)])} /></div>
        <Figure title="Peak memory as a share of the unfused graph in creation order" caption={`On GoogLeNet the joint choice keeps ${pct(F.joint)} of the stock peak, fusing everything ${pct(F.all)}, reordering alone ${pct(F.none)}.`}
          table={() => <table><thead><tr><th>Graph</th><th className="num">Reorder only</th><th className="num">Fuse everything</th><th className="num">Joint choice</th><th className="num">Edges fused</th></tr></thead><tbody>{F.rows.map(r => <tr key={r.graph}><td>{r.graph.replace('file:', '')}</td><td className="num">{p1(100 * r.none / r.stock)}</td><td className="num">{p1(100 * r.all / r.stock)}</td><td className="num">{p1(100 * r.joint / r.stock)}</td><td className="num">{r.k} of {r.edges}</td></tr>)}</tbody></table>}>
          <DumbbellRows xmin={40} xmax={105} ticks={[40, 60, 80, 100]} fmt={v => v.toFixed(0) + ' %'} refLine={{ v: 100, label: 'stock' }} labelWidth={200} xlabel="peak memory, % of the unfused graph in creation order"
            series={[{ k: 'none', label: 'reorder only', colour: 'neutral', shape: 'square' }, { k: 'all', label: 'fuse every chain', colour: 's2', shape: 'diamond' }, { k: 'joint', label: 'joint: chosen fusion + order', colour: 's1', shape: 'circle' }]} rows={rows} />
        </Figure>
      </Section>
      <Section id="sure" title="What it tells us" kicker="Exploratory">
        <p>Choosing the fusion beats reordering alone on {F.helped} of {F.rows.length} graphs at α = {alpha}; fusing every chain is worse than not fusing on {F.worseAll}. Where nothing worth fusing exists, the joint search says so and leaves the graph unfused. On GoogLeNet three edges are enough.</p>
      </Section>
    </>
  );
}

// ================================================================ arena: the memory a real allocator needs
export function ArenaBody() {
  const rows = ARENA.groups.map((g, i) => ({ key: g.group, label: `${g.group === 'net' ? 'real networks' : g.group} (${g.graphs})`, sep: i > 0 && g.tier !== ARENA.groups[i - 1].tier, pts: { heur: g.heur[0], best: g.best[0], polish: g.polish[0] }, note: `tier ${g.tier}; worst graph: heuristic ${g.heur[1].toFixed(3)}, optimal ${g.best[1].toFixed(3)}, polished ${g.polish[1].toFixed(3)}` }));
  return (
    <>
      <Section id="picture" title="Live peak against the arena a planner needs" kicker="In one picture">
        <p className="lede-s">The thesis scores an order by its live peak, the most memory alive at one step. A static allocator gives every tensor one fixed place, so it needs an arena at least that large, often more (fragmentation). Optimal orders squeeze many tensors together, which can fragment more.</p>
        <Figure title="Arena size relative to the live peak of the same order (median per group)" caption={`Over all ${ARENA.graphs} graphs: optimal orders need ${pct(ARENA.bestMedian - 1)} more arena than their live peak at the median (worst ${pct(ARENA.bestMax - 1)}); after the polish ${pct(ARENA.polishMedian - 1)} (worst ${pct(ARENA.polishMax - 1)}).`}
          table={() => <table><thead><tr><th>Group</th><th>Tier</th><th className="num">Graphs</th><th className="num">Heuristic</th><th className="num">Optimal</th><th className="num">Polished</th></tr></thead><tbody>{ARENA.groups.map(g => <tr key={g.group}><td>{g.group}</td><td>{g.tier}</td><td className="num">{g.graphs}</td><td className="num">{g.heur[0].toFixed(3)}</td><td className="num">{g.best[0].toFixed(3)}</td><td className="num">{g.polish[0].toFixed(3)}</td></tr>)}</tbody></table>}>
          <DumbbellRows xmin={0.98} xmax={1.22} ticks={[1, 1.05, 1.1, 1.15, 1.2]} fmt={v => '+' + Math.round((v - 1) * 100) + '%'} refLine={{ v: 1, label: 'arena = live peak' }} labelWidth={230} xlabel="arena / live peak of the same order"
            series={[{ k: 'heur', label: 'best heuristic order', colour: 'neutral', shape: 'square' }, { k: 'best', label: 'optimal order', colour: 's2', shape: 'diamond' }, { k: 'polish', label: 'optimal, then arena polish', colour: 's1', shape: 'circle' }]} rows={rows} />
        </Figure>
      </Section>
      <Section id="sure" title="What it tells us" kicker="Exploratory">
        <p>The live peak is a fair proxy: the arena of an optimal order sits {pct(ARENA.bestMedian - 1)} above it at the median. A cheap polish (random moves kept only if the live peak stays and the arena shrinks) halves that, and the polished order needs no more arena than the heuristic order on {ARENA.notWorse} of {ARENA.graphs} graphs, while its live peak stays optimal.</p>
      </Section>
      <Section id="did" title="What we did" kicker="Setup">
        <SpecSheet items={[['Planner', 'greedy by size, first fit (the TensorFlow Lite Micro planner): largest tensor first, each at the lowest free offset'], ['Orders', 'best heuristic; optimal (exact, or the random window beyond the wall); optimal, then 4,000 random moves kept only if the arena falls and the peak does not rise'], ['Graphs', `${ARENA.rows.filter(x => x.tier !== 'E8').length} tier test graphs and the ${ARENA.rows.filter(x => x.tier === 'E8').length} E8 graphs`], ['Deterministic', 'seeds from instance ids; a second run gave byte-identical files'], ['Files', 'studies/arena: arena.csv, arena_summary.csv']]} />
      </Section>
    </>
  );
}
