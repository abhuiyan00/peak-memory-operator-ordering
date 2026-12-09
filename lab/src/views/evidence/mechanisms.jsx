// How each idea works, shown on the 8-step toy graph and computed live (no drawn-in numbers): the leximax tie-break,
// the exact window, PX-peak stitching on the map of done sets, and decoding random keys. Every animation is started
// by the reader, and under reduced motion it jumps straight to its end state.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Cube } from '../../scenes.jsx';
import { c, Icon, useReducedMotion, useWidth, Segmented } from '../../ui.jsx';
import { toy, simulate, profileOf, enumerateOrders, decodeKeys, fastRng } from '../../core/graph.js';
import { lattice, pathOf, solveWindow } from '../../core/exact.js';
import { px2 } from '../../core/search.js';
import { D, pct } from '../../data.js';

const G = toy(), ids = s => s.split(' ').map(n => G.name.indexOf(n)), names = o => o.map(v => G.name[v]).join(' ');
const sortDesc = p => p.slice().sort((a, b) => b - a);

// ---------------------------------------------------------------- memory per step as bars, with a peak line and an optional window band
export function ProfileBars({ order, prof, max, band, mark, height = 150, label, peakLabel = 'peak' }) {
  const [ref, W] = useWidth(360), n = prof.length, L = 30, R = 8, T = 18, B = 22, bw = (W - L - R) / n, y = v => T + (height - T - B) * (1 - v / max), peak = Math.max(...prof);
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={`${label || 'memory per step'}: ${prof.join(', ')}; peak ${peak}`}>
        {[0, max].map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} style={{ stroke: c('grid') }} /><text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} style={{ fill: c('muted') }}>{t}</text></g>)}
        {band && <rect className="mv" x={0} y={T - 10} width={1} height={height - T - B + 12} rx={0} style={{ fill: c('s1'), opacity: 0.12, transform: `translateX(${L + band[0] * bw}px) scaleX(${(band[1] - band[0]) * bw})` }} />}
        {prof.map((v, t) => (
          <g key={t} transform={`translate(${L + t * bw + 2}, ${y(0)})`}>
            <rect className="mv" x={0} y={-1} width={Math.max(1, bw - 4)} height={1} style={{ fill: c(v === peak ? 'peak' : mark && mark[t] ? 's1' : 'q3'), transform: `scaleY(${y(0) - y(v)})` }} />
            <text x={(bw - 4) / 2} y={14} textAnchor="middle" fontSize={11} style={{ fill: c('ink2') }}>{order ? G.name[order[t]] : t + 1}</text>
          </g>
        ))}
        <g className="mv" style={{ transform: `translateY(${y(peak)}px)` }}>
          <line x1={L} x2={W - R} y1={0} y2={0} strokeDasharray="6 4" style={{ stroke: c('peak') }} strokeWidth={1.6} />
          <text x={W - R} y={-5} textAnchor="end" fontSize={11.5} fontWeight={700} style={{ fill: c('ink') }}>{peakLabel} {peak}</text>
        </g>
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- C1: two orders tie on the peak; leximax still tells them apart
function tiePair() {
  const os = enumerateOrders(G), ps = os.map(o => profileOf(G, o));
  let best = null;
  for (let i = 0; i < os.length; i++) for (let j = i + 1; j < os.length; j++) {
    const a = sortDesc(ps[i]), b = sortDesc(ps[j]);
    if (a[0] !== b[0]) continue;
    const d = a.findIndex((x, t) => x !== b[t]);
    if (d > 0 && (!best || d < best.d || (d === best.d && a[0] < best.peak))) best = { d, peak: a[0], A: os[i], B: os[j] };
  }
  const [A, B] = sortDesc(profileOf(G, best.A))[best.d] > sortDesc(profileOf(G, best.B))[best.d] ? [best.A, best.B] : [best.B, best.A];
  return { A, B, d: best.d, peak: best.peak };
}
export function LeximaxTie() {
  const P = useMemo(tiePair, []), reduced = useReducedMotion(), [step, setStep] = useState(-1), timer = useRef(0);
  const pa = profileOf(G, P.A), pb = profileOf(G, P.B), sa = sortDesc(pa), sb = sortDesc(pb), max = Math.max(...pa, ...pb);
  useEffect(() => () => clearTimeout(timer.current), []);
  const run = () => {
    clearTimeout(timer.current);
    if (reduced) { setStep(P.d); return; }
    setStep(0);
    const tick = s => { if (s >= P.d) return; timer.current = setTimeout(() => { setStep(s + 1); tick(s + 1); }, 650); };
    tick(0);
  };
  const Chips = ({ s, other, who }) => <div className="chips" aria-label={`order ${who}, memory per step sorted from the largest: ${s.join(', ')}`}>{s.map((v, t) => <span key={t} className={'chip' + (step >= t ? (t === P.d && step >= P.d ? (v < other[t] ? ' win' : ' lose') : ' same') : '') + (t === step ? ' now' : '')}>{v}</span>)}</div>;
  return (
    <div className="mech">
      <div className="mech-grid">
        <div><div className="mech-h">Order A <span className="mono muted">{names(P.A)}</span></div><ProfileBars order={P.A} prof={pa} max={max} height={130} label="order A, memory per step" /></div>
        <div><div className="mech-h">Order B <span className="mono muted">{names(P.B)}</span></div><ProfileBars order={P.B} prof={pb} max={max} height={130} label="order B, memory per step" /></div>
      </div>
      <div className="mech-sorted">
        <div className="row" style={{ gap: 10 }}><span className="mech-h" style={{ minWidth: 70 }}>A sorted</span><Chips s={sa} other={sb} who="A" /></div>
        <div className="row" style={{ gap: 10 }}><span className="mech-h" style={{ minWidth: 70 }}>B sorted</span><Chips s={sb} other={sa} who="B" /></div>
      </div>
      <div className="row"><button type="button" className="sm primary" onClick={run}><Icon name={step < 0 ? 'play' : 'restart'} />{step < 0 ? 'Compare the two orders' : 'Compare again'}</button>
        <p className="mech-msg" aria-live="polite">{step < 0 ? <>Peak only: a <b>tie</b>, both peak at <b>{P.peak}</b>, so a search that scores the peak alone cannot tell which is better.</>
          : step < P.d ? <>Largest steps match ({sa.slice(0, step + 1).join(', ')})…</>
            : <>Leximax compares the sorted profiles and stops at the first difference: <b>B</b> wins with <b>{sb[P.d]}</b> against {sa[P.d]} at its {P.d + 1}{['st', 'nd', 'rd'][P.d] || 'th'}-largest step. A climber now sees progress where the peak alone shows a plateau.</>}</p></div>
    </div>
  );
}

// ---------------------------------------------------------------- C3: re-solve k consecutive steps exactly, aimed at the peak or placed at random
export function WindowSlide({ k = 4 }) {
  const base = useMemo(() => ids('In A1 B1 C1 A2 B2 C2 Mix'), []), p0 = profileOf(G, base), n = base.length, peakAt = p0.indexOf(Math.max(...p0));
  const aim = Math.min(Math.max(peakAt - (k >> 1), 0), n - k), spots = Array.from({ length: n - k + 1 }, (_, i) => i).filter(i => i !== aim);
  const [mode, setMode] = useState('peak'), [ri, setRi] = useState(0), [solved, setSolved] = useState(false), [ran, setRan] = useState(false), reduced = useReducedMotion(), timer = useRef(0);
  const lo = mode === 'peak' ? aim : spots[ri % spots.length], out = useMemo(() => solveWindow(G, base, lo, lo + k).order, [lo]), p1 = profileOf(G, out);
  useEffect(() => () => clearTimeout(timer.current), []);
  const go = m => { clearTimeout(timer.current); if (m === 'random') setRi(i => i + 1); setMode(m); setSolved(false); setRan(true); timer.current = setTimeout(() => setSolved(true), reduced ? 0 : 700); };
  const prof = solved ? p1 : p0, before = Math.max(...p0), after = Math.max(...p1);
  return (
    <div className="mech">
      <div className="row">
        <Segmented id="win-mode" label="Where the window goes" value={mode} onChange={go} options={[['peak', 'Aim at the peak'], ['random', 'Random place']]} />
        <button type="button" className="sm" onClick={() => go(mode)}><Icon name={ran ? 'restart' : 'play'} />{!ran ? 'Solve the window' : mode === 'random' ? 'Another random place' : 'Replay'}</button>
      </div>
      <ProfileBars order={solved ? out : base} prof={prof} max={Math.max(...p0)} band={[lo, lo + k]} height={170} label="memory per step of the toy order" />
      <p className="mech-msg" aria-live="polite">The window covers steps {lo + 1} to {lo + k}. Everything outside it stays fixed; inside, the exact solver tries every legal arrangement of those {k} steps. {solved ? (after < before ? <>Peak <b>{before} → {after}</b>.</> : <>Peak stays <b>{before}</b>: this stretch was already arranged as well as it can be.</>) : ran ? 'Solving…' : 'Press “Solve the window” to run it.'}</p>
    </div>
  );
}

// ---------------------------------------------------------------- C2: two parents meet at shared done sets; the child takes the lower stretch between them
export function StitchCube() {
  const L = useMemo(() => lattice(G), []), a = useMemo(() => ids('In A1 B1 A2 B2 C1 C2 Mix'), []), b = useMemo(() => ids('In A1 A2 B1 C1 B2 C2 Mix'), []);
  const r = useMemo(() => px2(G, a, profileOf(G, a), b, profileOf(G, b)), []), A = pathOf(L, G, a), B = pathOf(L, G, b), C = pathOf(L, G, r.child);
  const shared = useMemo(() => new Set(r.cuts.slice(1, -1).map(t => A[t])), []), [runKey, setRunKey] = useState(0), pa = simulate(G, a), pb = simulate(G, b), pc = simulate(G, r.child);
  return (
    <div className="mech">
      <Stage height={380} camera={{ position: [4.6, 2.8, 6.1], fov: 38 }} label="The toy's done sets as a cube; two parent orders and their stitched child drawn as paths" corner={<button type="button" onClick={() => setRunKey(x => x + 1)}><Icon name="restart" />Replay</button>}>
        <Cube g={G} L={L} paths={[{ nodes: C, colour: 's3' }, { nodes: A, colour: 's1' }, { nodes: B, colour: 's2' }]} shared={shared} token={{ nodes: C, colour: 's3', runKey }} showMem={false} />
      </Stage>
      <div className="pathkeys">
        <span><span className="key" style={{ background: c('s1') }} />parent A: peak <b className="mono">{pa}</b></span>
        <span><span className="key" style={{ background: c('s2') }} />parent B: peak <b className="mono">{pb}</b></span>
        <span><span className="key" style={{ background: c('s3') }} />child: peak <b className="mono">{pc}</b></span>
        <span><span className="key" style={{ background: c('s4'), height: 8, width: 8, borderRadius: 4 }} />{shared.size} shared done set{shared.size === 1 ? '' : 's'}</span>
      </div>
      <p className="mech-msg">Each dot is a set of finished steps; an order is a path from nothing done to everything done. Where both parents pass the same dot, the child may switch parents, and between two such dots it takes the stretch whose highest road is lower. The child is never worse than the better parent; it is better only when the parents' good stretches sit in different places. {pc < Math.min(pa, pb) ? 'Here it beats both.' : 'Here it ties the better parent, which is the usual case with good parents.'}</p>
    </div>
  );
}

// ---------------------------------------------------------------- E3: a vector of priorities always decodes to a legal order; small changes often decode to the same one
export function KeysDecode() {
  const rng = useRef(fastRng(20261208)), [keys, setKeys] = useState(() => Array.from({ length: G.n }, () => rng.current.real())), [last, setLast] = useState(null), [tally, setTally] = useState({ same: 0, changed: 0 });
  const order = useMemo(() => decodeKeys(G, keys), [keys]), red = (D.redundancy || []).find(r => r.n === 24);
  const nudge = () => {
    const i = rng.current.below(G.n), next = keys.slice();
    next[i] = rng.current.real();
    const o2 = decodeKeys(G, next), same = o2.every((v, t) => v === order[t]);
    setKeys(next); setLast({ i, same }); setTally(t => ({ same: t.same + (same ? 1 : 0), changed: t.changed + (same ? 0 : 1) }));
  };
  const [ref, W] = useWidth(360), H = 110, bw = (W - 16) / G.n;
  return (
    <div className="mech">
      <div className="chart" ref={ref}>
        <svg width={W} height={H} role="img" aria-label={`priorities: ${keys.map((k, v) => `${G.name[v]} ${k.toFixed(2)}`).join(', ')}`}>
          {keys.map((k, v) => <g key={v} transform={`translate(${8 + v * bw + 3}, ${H - 20})`}>
            <rect className="mv" x={0} y={-1} width={bw - 6} height={1} style={{ fill: c(last && last.i === v ? 's4' : 's1'), transform: `scaleY(${k * (H - 34)})` }} />
            <text x={(bw - 6) / 2} y={14} textAnchor="middle" fontSize={11} style={{ fill: c('ink2') }}>{G.name[v]}</text>
          </g>)}
        </svg>
      </div>
      <div className="row" style={{ gap: 8 }}><span className="mech-h">Decoded order</span><div className="chips">{order.map(v => <span key={v} className="chip">{G.name[v]}</span>)}</div></div>
      <div className="row"><button type="button" className="sm primary" onClick={nudge}><Icon name="bolt" />Change one priority</button>
        <p className="mech-msg" aria-live="polite">{last ? <>{G.name[last.i]}'s priority changed: the order <b>{last.same ? 'stayed the same' : 'changed'}</b>. So far {tally.same} unchanged, {tally.changed} changed.</> : 'The decoder runs the ready step with the highest priority, so every vector of priorities gives a legal order.'}{red ? ` In the pilot, changing one priority left the order unchanged ${pct(red.noChange)} of the time at 24 operations.` : ''}</p></div>
    </div>
  );
}
