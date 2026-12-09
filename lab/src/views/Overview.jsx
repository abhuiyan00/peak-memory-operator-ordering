// Brief: the answer first. The thesis in one sentence and one picture, then the six ideas as an evidence board
// (each idea tested against its own control, graph by graph, like a pattern backed by A/B tests), then plain words.
import { useMemo, useState } from 'react';
import { Stage, Cube } from '../scenes.jsx';
import { StripChart, IntervalMini } from '../charts.jsx';
import { Slider, c, Icon, Verdict, WinBar } from '../ui.jsx';
import { toy, simulate } from '../core/graph.js';
import { lattice, pathOf } from '../core/exact.js';
import { verdicts } from '../core/agg.js';
import { PRESETS } from '../core/search.js';
import { S, LAB, I, GRID, FULL, fmtEvals, sgn, pct } from '../data.js';
import { rich, plainWords } from './text.jsx';

const ids = (g, s) => s.split(' ').map(n => g.name.indexOf(n));
const RUNS = Object.values(LAB.runs).reduce((a, byN) => a + Object.values(byN).reduce((b, byM) => b + Object.values(byM).reduce((x, m) => x + m.gaps.reduce((y, gs) => y + gs.length, 0), 0), 0), 0);
const EXP_OF = { C1: 'E2', C2: 'E4', C3: 'E6', C4a: 'E5', C4b: 'E5', Full: 'E7' };

export function BudgetSlider({ id, k, setK, evals }) {
  return <Slider id={id} label="Budget spent" min={0} max={FULL} value={k} onChange={setK}
    format={v => `${GRID[v] >= 0.1 ? Math.round(GRID[v] * 100) : (GRID[v] * 100).toPrecision(2)} % (${fmtEvals(GRID[v] * evals)} evaluations)`} />;
}

function Hero() {
  const g = useMemo(() => toy(), []), L = useMemo(() => lattice(g), [g]);
  const best = ids(g, 'In A1 A2 B1 B2 C1 C2 Mix'), layer = ids(g, 'In A1 B1 C1 A2 B2 C2 Mix');
  const pb = pathOf(L, g, best), pl = pathOf(L, g, layer), [runKey, setRunKey] = useState(0);
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="view-head">
        <span className="eyebrow">Master thesis pilot · operator ordering for peak memory</span>
        <h1 id="hero-title">Same recipe, different order, <em>less memory</em></h1>
        <p className="lede">A neural network can run its operations in any order that respects the data flow, and every such order gives the same result. The order decides how much memory is in use at the most crowded moment. This lab takes orders apart, races the pilot's searches live in your browser, and re-cuts the recorded results.</p>
        <div className="hero-actions">
          <a className="btn primary" href="#kitchen"><Icon name="right" />Learn the idea in 9 steps</a>
          <a className="btn" href="#lab"><Icon name="play" />Race the searches live</a>
          <a className="btn" href="#experiments">Inspect the evidence</a>
        </div>
        <div className="factline readouts" aria-label="The pilot in numbers">
          <div className="readout"><span className="k">Graphs</span><span className="v">{I.length}</span></div>
          <div className="readout"><span className="k">Recorded runs</span><span className="v">{RUNS.toLocaleString('en-US')}</span></div>
          <div className="readout"><span className="k">Ideas tested</span><span className="v">6</span></div>
          <div className="readout"><span className="k">Methods you can run</span><span className="v">{PRESETS.length}</span></div>
        </div>
      </div>
      <figure>
        <Stage height={440} camera={{ position: [5.6, 3.4, 7.4], fov: 38 }} label="The toy graph's 29 done sets as a 3 by 3 by 3 cube with two orders drawn as paths"
          corner={<button type="button" onClick={() => setRunKey(k => k + 1)}><Icon name="restart" />Replay</button>}>
          <Cube g={g} L={L} paths={[{ nodes: pb, colour: 's1' }, { nodes: pl, colour: 's2' }]} token={{ nodes: pb, colour: 's4', runKey }} />
        </Stage>
        <div className="pathkeys">
          <span><span className="key" style={{ background: c('s1') }} />branch by branch: peak <b className="mono">{simulate(g, best)}</b></span>
          <span><span className="key" style={{ background: c('s2') }} />layer by layer: peak <b className="mono">{simulate(g, layer)}</b></span>
        </div>
        <figcaption>Each dot is a set of finished steps; each road is one step, thicker and darker where that step needs more memory. An order is a path from the empty kitchen to the finished dish, and its peak is its most expensive road. The numbers on the blue path are its roads.</figcaption>
      </figure>
    </section>
  );
}

// What one idea's numbers mean, in a sentence a reader can act on.
function reading(r) {
  if (!r.n_graphs) return 'Not run at this size.';
  const tally = `Better on ${r.win} of ${r.n_graphs} graphs, worse on ${r.loss}.`;
  if (r.decision === 'not scored') return `${tally} Not scored: ${r.short.map(s => `${s.method} completed only ${s.gens.toFixed(1)} generations`).join(', ')} on average, and the rule fixed before the runs scores no method with fewer than 10. The numbers are exploratory.`;
  if (r.decision === 'keep') return `${tally} The whole 95 % interval of the gain is above zero: the idea earns its place.`;
  if (r.decision === 'drop') return `${tally} The interval stays below the minimum effect of +0.05${r.meanA > 0.97 && r.meanB > 0.97 ? '; both sides end above 0.97, too close to the ceiling to separate at this budget' : ''}.`;
  return `${tally} The interval spans zero and +0.05, so the pilot cannot decide; the main study needs more graphs or a tighter budget.`;
}

function IdeaCard({ r, open, onToggle }) {
  return (
    <div className="idea" data-open={open} data-idea={r.id} onClick={onToggle}>
      <div className="idea-top">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <span className="idea-id">{r.id === 'Full' ? 'FULL METHOD' : r.id} · {EXP_OF[r.id]}</span>
          <span className="idea-name">{r.id === 'Full' ? 'The full combination' : r.label[0].toUpperCase() + r.label.slice(1)}</span>
          <span className="idea-vs">against {r.control}</span>
        </div>
        <Verdict decision={r.decision} />
      </div>
      {r.n_graphs ? <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <IntervalMini lo={r.lo} hi={r.hi} mid={r.meanDiff} width={150} />
          <span className="mono" style={{ fontSize: 13 }}>gain <b>{sgn(r.meanDiff, 3)}</b> <span className="muted">({sgn(r.lo, 3)} to {sgn(r.hi, 3)})</span></span>
        </div>
        <WinBar win={r.win} tie={r.tie} loss={r.loss} width={300} />
        <p className="idea-read">{reading(r)}</p>
        <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
          <span className="mono muted" style={{ fontSize: 12 }}>p (Holm) {r.pHolm < 0.001 ? '< 0.001' : r.pHolm.toFixed(3)} · {r.n_graphs} graphs × 10 seeds</span>
          <button type="button" className="sm" aria-expanded={open} onClick={e => { e.stopPropagation(); onToggle(); }}>{open ? 'Hide graphs' : 'Show graphs'}</button>
        </div>
      </> : <p className="idea-read">Not run.</p>}
    </div>
  );
}

export default function Overview() {
  const [k, setK] = useState(FULL), rows = useMemo(() => verdicts(S, LAB, I, k), [k]), [open, setOpen] = useState(null);
  const done = rows.filter(r => r.n_graphs), sel = rows.find(r => r.id === open && r.n_graphs);
  const tally = ['keep', 'drop', 'inconclusive', 'not scored'].map(d => done.filter(r => r.decision === d).length);
  return (
    <>
      <Hero />
      <section aria-labelledby="verdict-title">
        <div className="sec-head">
          <span className="eyebrow">Evidence board · each idea against its own control</span>
          <h2 id="verdict-title">What survived its own experiment</h2>
          <p>Each idea ran against a named control inside the same algorithm, on the {done.length ? done[0].n_graphs : ''} graphs of 50 operations that have headroom (on the rest of the 30, the best heuristic is already optimal). One graph is one test. The rule was fixed before the runs: keep an idea if the whole 95 % interval of its gain is above zero, drop it if the interval lies below +0.05, otherwise leave it open; a method that completed fewer than 10 generations is not scored.</p>
        </div>
        <div className="controls">
          <BudgetSlider id="verdict-budget" k={k} setK={setK} evals={25000} />
          <div className="readouts" aria-label="Verdicts at this budget">
            <div className="readout"><span className="k">Kept</span><span className="v" style={{ color: c('good') }}>{tally[0]}</span></div>
            <div className="readout"><span className="k">Dropped</span><span className="v" style={{ color: c('bad') }}>{tally[1]}</span></div>
            <div className="readout"><span className="k">Open</span><span className="v" style={{ color: c('warn') }}>{tally[2]}</span></div>
            <div className="readout"><span className="k">Not scored</span><span className="v" style={{ color: c('muted') }}>{tally[3]}</span></div>
          </div>
          <p className="note" style={{ maxWidth: '46ch' }}>{k === FULL ? 'At the full budget the board reproduces the thesis numbers exactly (checked by the test suite).' : `At ${pct(GRID[k])} of the budget the board is exploratory: the rule was declared for the full budget. Slide to watch the verdicts form.`}</p>
        </div>
        <div className="board">{rows.map(r => <IdeaCard key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />)}</div>
        {sel && <div className="drill" aria-live="polite">
          <div className="fig-head"><div className="fig-title">{sel.id === 'Full' ? 'Full method' : sel.id}, graph by graph</div><button type="button" className="sm ghost" onClick={() => setOpen(null)}><Icon name="x" />Close</button></div>
          <p className="note">One dot per graph: the idea's headroom closed minus the control's, each averaged over 10 seeds, at {k === FULL ? 'the full budget' : `${pct(GRID[k])} of the budget`}. Dots right of zero are graphs where the idea did better; the dashed line is the minimum effect of +0.05. The whole experiment is under <a href={`#experiments/${sel.id.toLowerCase().replace(/[ab]$/, '')}`}>Evidence, {EXP_OF[sel.id]}</a>.</p>
          <StripChart pairs={sel.pairs} />
        </div>}
        <p className="note">Headroom closed: 0 means no better than the best production heuristic, 1 means the exact optimum. Gains are means over graphs of the difference to the control; intervals come from a two-level bootstrap (graphs, then seeds); p values are Wilcoxon signed-rank, Holm-corrected over the six.</p>
      </section>
      <section aria-labelledby="plain-t">
        <div className="sec-head"><span className="eyebrow">In plain words</span><h2 id="plain-t">What the pilot found</h2></div>
        <ul className="finding" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{plainWords().map((s, i) => <li key={i}>{rich(s)}</li>)}</ul>
      </section>
      <div className="next"><span className="note">Next:</span><a className="btn" href="#kitchen"><Icon name="right" />Learn the idea</a><a className="btn" href="#lab">Run the searches</a><a className="btn" href="#experiments">All experiments and studies</a></div>
    </>
  );
}
