// The whole thesis in one picture: memory at every step of one real pilot graph, first in the order a framework would
// pick, then in the exactly optimal order, with the peak line falling. Computed in the browser (24 operations solve
// in milliseconds). It plays once, a moment after the page opens, unless the reader prefers reduced motion.
import { useEffect, useMemo, useRef, useState } from 'react';
import { c, Icon, useWidth, useReducedMotion } from '../../ui.jsx';
import { I, famName } from '../../data.js';
import { graphFromId, heuristics, profileOf } from '../../core/graph.js';
import { exactOpt } from '../../core/exact.js';

// The test graph of 24 operations with the most to win (largest waste of the best heuristic), among cheap ones.
export function pickShowcase() {
  const xs = I.filter(x => x.role === 'test' && x.n === 24 && x.opt !== null && x.family !== 'chain' && x.states <= 20000 && x.ref > x.opt);
  return xs.reduce((a, b) => (b.ref - b.opt) / b.opt > (a.ref - a.opt) / a.opt ? b : a);
}
export default function ProfileMorph() {
  const inst = useMemo(pickShowcase, []), data = useMemo(() => {
    const g = graphFromId(inst.id), h = heuristics(g), ex = exactOpt(g, h.ref.peak + 1);
    return { g, ref: h.ref, a: profileOf(g, h.ref.order), b: profileOf(g, ex.order), opt: ex.opt };
  }, [inst]);
  const reduced = useReducedMotion(), [showOpt, setShowOpt] = useState(false), timer = useRef(0);
  useEffect(() => { if (!reduced) timer.current = setTimeout(() => setShowOpt(true), 1400); return () => clearTimeout(timer.current); }, []);
  const replay = () => { clearTimeout(timer.current); setShowOpt(false); timer.current = setTimeout(() => setShowOpt(true), reduced ? 0 : 900); };
  const prof = showOpt ? data.b : data.a, peak = Math.max(...prof), refPeak = Math.max(...data.a), max = refPeak * 1.08;
  const [ref, W] = useWidth(420), H = 210, L = 34, R = 10, T = 22, B = 26, n = prof.length, bw = (W - L - R) / n, y = v => T + (H - T - B) * (1 - v / max);
  const save = (refPeak - data.opt) / refPeak;
  return (
    <figure className="morph">
      <div className="morph-head">
        <span className="eyebrow">One graph, two orders</span>
        <div className="seg sm" role="group" aria-label="Which order to show">
          <button type="button" aria-pressed={!showOpt} onClick={() => { clearTimeout(timer.current); setShowOpt(false); }}>Framework's order</button>
          <button type="button" aria-pressed={showOpt} onClick={() => { clearTimeout(timer.current); setShowOpt(true); }}>Exact optimum</button>
        </div>
      </div>
      <div className="chart" ref={ref}>
        <svg width={W} height={H} role="img" aria-label={`Memory at each of the ${n} steps of ${inst.id}: peak ${refPeak} in the best heuristic order, ${data.opt} in the optimal order`}>
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} style={{ stroke: c('grid') }} /><text x={L - 6} y={y(0) + 4} textAnchor="end" fontSize={11} style={{ fill: c('muted') }}>0</text>
          {prof.map((v, t) => <rect key={t} className="mv" x={L + t * bw + 1} y={0} width={Math.max(1, bw - 2)} height={1} rx={1} style={{ fill: c(v === peak ? 'peak' : 'q3'), transform: `translateY(${y(v)}px) scaleY(${y(0) - y(v)})`, transformOrigin: '0 0' }} />)}
          <line x1={L} x2={W - R} y1={y(data.opt)} y2={y(data.opt)} strokeDasharray="2 4" style={{ stroke: c('ink2') }} />
          <text x={W - R} y={y(data.opt) + 14} textAnchor="end" fontSize={11} strokeWidth={4} strokeLinejoin="round" style={{ fill: c('ink2'), stroke: c('surface'), paintOrder: 'stroke' }}>smallest possible peak {data.opt}</text>
          <g className="mv" style={{ transform: `translateY(${y(peak)}px)` }}>
            <line x1={L} x2={W - R} y1={0} y2={0} strokeDasharray="6 4" style={{ stroke: c('peak') }} strokeWidth={1.8} />
            <text x={W - R} y={-6} textAnchor="end" fontSize={12} fontWeight={700} style={{ fill: c('ink') }}>peak {peak}</text>
          </g>
          <text x={L} y={H - 8} fontSize={11} style={{ fill: c('muted') }}>step 1</text>
          <text x={W - R} y={H - 8} textAnchor="end" fontSize={11} style={{ fill: c('muted') }}>step {n}: every operation has run</text>
        </svg>
      </div>
      <figcaption>
        <span aria-live="polite">{showOpt ? <>The <b>exact optimum</b> runs the same {n} operations in another order and peaks at <b>{data.opt}</b>: {Math.round(save * 100)} % less memory.</> : <>The best order a framework would pick ({data.ref.label}) peaks at <b>{refPeak}</b>.</>}</span>{' '}
        <span className="muted">Graph {inst.id} ({famName(inst.family)}), memory in units of tensor size.</span>
        <button type="button" className="sm ghost" onClick={replay}><Icon name="restart" />Replay</button>
      </figcaption>
    </figure>
  );
}
