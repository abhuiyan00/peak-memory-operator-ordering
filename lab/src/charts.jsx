// 2D charts as React SVG, drawn at the container's real pixel width. Colours are theme tokens; every mark has a
// hover/focus tooltip; every figure that uses them offers a table twin. Same visual language as guide/lib.js.
import { useMemo, useState } from 'react';
import { c, useWidth, useTip, tipProps, TipRow } from './ui.jsx';
const dashOf = d => d === true ? '5 4' : d || undefined;  // true = dashed; a string is the pattern itself
import { counterOf } from './core/graph.js';
import { famName, FAMILY_COLOUR } from './data.js';

const f1 = x => Math.round(x * 10) / 10;
const T = ({ x, y, children, anchor = 'start', size = 12, fill = 'ink2', weight, ...rest }) =>
  <text x={f1(x)} y={f1(y)} fontSize={size} textAnchor={anchor} style={{ fill: c(fill) }} fontWeight={weight} {...rest}>{children}</text>;

// ---------------------------------------------------------------- rows: dot = median over graphs, line = middle half
// scale: [[from, to, label], ...] a rating scale drawn behind the rows (the same bands on every chart of one measure)
export function RowsChart({ rows, xmin = 0, xmax = 1, ticks, fmt = v => v.toFixed(2), band, bandLabel, xlabel, labelWidth = 300, onSelect, selected, valueLabel = 'median over graphs', missingText = 'no order yet', scale }) {
  const [ref, W] = useWidth(), tip = useTip(), stacked = W < 560;
  const L = stacked ? 8 : Math.min(labelWidth, Math.round(W * 0.46)), R = 58, rh = stacked ? 42 : 26, top = scale ? 34 : 22;
  const H = top + rows.length * rh + 34, x = v => L + (W - L - R) * (Math.min(xmax, Math.max(xmin, v)) - xmin) / (xmax - xmin);
  const tk = ticks || [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="chart" ref={ref}>
      {xlabel && <div className="axis-cap">{xlabel}</div>}
      <svg width={W} height={H} role="img" aria-label={xlabel}>
        {scale && scale.filter(([a, b]) => b > xmin && a < xmax).map(([a, b, label], i) => { const x0 = x(Math.max(a, xmin)), x1 = x(Math.min(b, xmax)); return <g key={label}><rect x={x0} y={top - 6} width={Math.max(0, x1 - x0)} height={H - 22 - top} style={{ fill: c('panel') }} opacity={i % 2 ? 0.9 : 0.35} />
          {x1 - x0 > 46 && <T x={(x0 + x1) / 2} y={top - 12} anchor="middle" size={10.5} fill="muted">{label}</T>}</g>; })}
        {tk.map(t => <g key={t}><line x1={x(t)} x2={x(t)} y1={top - 6} y2={H - 28} style={{ stroke: c('grid') }} /><T x={x(t)} y={H - 12} anchor="middle" size={11} fill="muted">{fmt(t)}</T></g>)}
        {band && <g><rect x={x(band[0])} y={top - 6} width={Math.max(2, x(band[1]) - x(band[0]))} height={H - 22 - top} style={{ fill: c('neutral') }} opacity={0.2} />
          <T x={x(band[1]) > W - R - 90 ? x(band[0]) - 4 : x(band[1]) + 4} y={top + 4} size={11} fill="muted" anchor={x(band[1]) > W - R - 90 ? 'end' : 'start'}>{bandLabel}</T></g>}
        {rows.map((r, i) => {
          const y0 = top + i * rh, y = stacked ? y0 + 28 : y0 + rh / 2, has = r.v !== null && r.v !== undefined && !Number.isNaN(r.v);
          const content = () => has ? <>
            <TipRow colour={r.colour} value={fmt(r.v)} label={valueLabel} />
            <div className="l">middle half of graphs {fmt(r.lo)} to {fmt(r.hi)}</div>
            <div className="l">{r.label}</div>{r.note && <div className="l">{r.note}</div>}</> : <div className="l">{r.label}: {missingText}</div>;
          return (
            <g key={r.key || r.label} {...tipProps(tip, content, { onClick: onSelect ? () => onSelect(r.key) : undefined, className: onSelect ? 'hit' : undefined, role: onSelect ? 'button' : undefined, 'aria-label': r.label + (has ? ' ' + fmt(r.v) : '') })}>
              <rect x={0} y={y0} width={W} height={rh} style={{ fill: selected === r.key ? c('panel') : 'transparent' }} />
              {r.sep && i > 0 && <line x1={0} x2={W} y1={y0} y2={y0} style={{ stroke: c('line') }} />}
              <T x={stacked ? 8 : L - 10} y={stacked ? y0 + 15 : y + 4} anchor={stacked ? 'start' : 'end'} size={12.5} fill={r.strong ? 'ink' : r.dim ? 'muted' : 'ink2'} weight={r.strong ? 600 : 400}>{r.label}</T>
              {has ? <>
                {/* positioned by CSS transforms, so a change of budget slides the marks (class mv; still under reduced motion) */}
                <line className="mv" x1={0} x2={1} y1={0} y2={0} vectorEffect="non-scaling-stroke" style={{ stroke: c(r.dim ? 'neutral' : r.colour || 'neutral'), transform: `translate(${f1(x(r.lo))}px, ${f1(y)}px) scaleX(${Math.max(0.01, x(r.hi) - x(r.lo))})` }}
                  strokeWidth={2.5} strokeLinecap="round" strokeDasharray={r.dash ? '4 3' : undefined} opacity={r.dim ? 0.6 : 1} />
                <circle className="mv" r={r.strong ? 6.5 : 5.5} style={{ fill: c(r.dim ? 'neutral' : r.colour || 'neutral'), stroke: c('surface'), transform: `translate(${f1(x(r.v))}px, ${f1(y)}px)` }} strokeWidth={2} opacity={r.dim ? 0.75 : 1} />
                <T x={W - R + 10} y={y + 4} size={12} fill="ink" style={{ fill: c(r.dim ? 'ink2' : 'ink'), fontVariantNumeric: 'tabular-nums' }}>{fmt(r.v) + (r.flag ? ' ⚑' : '')}</T>
              </> : <T x={x(xmin) + 4} y={y + 4} size={11.5} fill="muted">{missingText}</T>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- lines with a crosshair and a legend that toggles
// series: { key, label, colour, dash (true | pattern), ghost (an earlier run, drawn faint), pts }; markers: { x, y, label, colour } diamonds
export function LinesChart({ series, xlog, xmin, xmax, ymin, ymax, xticks, yticks, xfmt = String, yfmt = v => v.toFixed(2), xlabel, ylabel, height = 300, step = false, markers = [], xunit = 'evaluations' }) {
  const [ref, W] = useWidth(), tip = useTip(), [hidden, setHidden] = useState(() => new Set()), [hx, setHx] = useState(null);
  const vis = series.filter(s => !hidden.has(s.key) && s.pts.length), direct = vis.filter(s => !s.ghost).length <= 4;
  const L = 44, R = direct ? Math.min(170, W * 0.3) : 14, Tp = 12, B = 24, H = height;
  const xs = series.flatMap(s => s.pts.map(p => p[0])), lo = xmin ?? Math.min(...xs), hi = xmax ?? Math.max(...xs);
  const tx = v => xlog ? Math.log10(Math.max(v, 1e-9)) : v, X = v => L + (W - L - R) * (tx(v) - tx(lo)) / ((tx(hi) - tx(lo)) || 1);
  const Y = v => Tp + (H - Tp - B) * (1 - (Math.min(ymax, Math.max(ymin, v)) - ymin) / ((ymax - ymin) || 1));
  const at = (s, xv) => { let best = null; for (const p of s.pts) { if (step ? p[0] <= xv * (1 + 1e-9) : true) { if (step) best = p; else if (!best || Math.abs(tx(p[0]) - tx(xv)) < Math.abs(tx(best[0]) - tx(xv))) best = p; } } return best; };
  const path = s => s.pts.map((p, i) => { const px = f1(X(p[0])), py = f1(Y(p[1])); if (!step || i === 0) return (i ? 'L' : 'M') + px + ',' + py; return 'H' + px + 'V' + py; }).join('') + (step && s.pts.length ? 'H' + f1(X(hi)) : '');
  const allX = [...new Set(vis.flatMap(s => s.pts.map(p => p[0])))].sort((a, b) => a - b);
  const move = e => {
    const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left;
    if (!allX.length) return;
    let best = allX[0];
    for (const v of allX) if (Math.abs(X(v) - px) < Math.abs(X(best) - px)) best = v;
    setHx(best);
    tip.show(e, <><div className="l">at {xfmt(best)} {xunit}</div>{vis.map(s => { const p = at(s, best); return p ? <TipRow key={s.key} colour={s.colour} dash={s.dash} value={yfmt(p[1])} label={s.label} /> : null; })}</>);
  };
  const ends = direct ? vis.filter(s => !s.ghost).map(s => ({ s, y: Y(step ? s.pts[s.pts.length - 1][1] : s.pts[s.pts.length - 1][1]) })).sort((a, b) => a.y - b.y) : [];
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  return (
    <div className="chart" ref={ref}>
      <div className="legend" role="group" aria-label="Show or hide lines">
        {series.map(s => <button key={s.key} type="button" aria-pressed={!hidden.has(s.key)} onClick={() => { const h = new Set(hidden); h.has(s.key) ? h.delete(s.key) : h.add(s.key); setHidden(h); }}>
          <span className={'key' + (s.dash ? ' dash' : '')} style={{ background: s.dash ? undefined : c(s.colour), color: c(s.colour), opacity: s.ghost ? 0.45 : 1 }} />{s.label}</button>)}
      </div>
      {ylabel && <div className="axis-cap">{ylabel}</div>}
      <svg width={W} height={H} role="img" aria-label={ylabel + ' against ' + xlabel}>
        {(yticks || [ymin, (ymin + ymax) / 2, ymax]).map(t => <g key={t}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} style={{ stroke: c('grid') }} /><T x={L - 6} y={Y(t) + 4} anchor="end" size={11} fill="muted">{yfmt(t)}</T></g>)}
        {(xticks || [lo, hi]).filter(t => t >= lo && t <= hi).map(t => { const s = String(xfmt(t)), half = s.length * 3, x = X(t);  // ~6 px a character at 11 px: keep edge labels inside the chart
          const anchor = x + half > W - 2 ? 'end' : x - half < 2 ? 'start' : 'middle';
          return <T key={t} x={anchor === 'end' ? W - 2 : anchor === 'start' ? 2 : x} y={H - B + 16} anchor={anchor} size={11} fill="muted">{s}</T>; })}
        {vis.map(s => <path key={s.key} d={path(s)} fill="none" style={{ stroke: c(s.colour) }} strokeWidth={s.ghost ? 1.6 : s.strong ? 2.6 : 2} opacity={s.ghost ? 0.4 : 1} strokeDasharray={s.ghost ? '2 3' : dashOf(s.dash)} strokeLinejoin="round" />)}
        {hx !== null && <line x1={X(hx)} x2={X(hx)} y1={Tp} y2={H - B} style={{ stroke: c('ink2') }} strokeWidth={1} />}
        {hx !== null && vis.map(s => { const p = at(s, hx); return p ? <circle key={s.key} cx={X(step ? hx : p[0])} cy={Y(p[1])} r={4} style={{ fill: c(s.colour), stroke: c('surface') }} strokeWidth={2} /> : null; })}
        {ends.map(e => <g key={e.s.key}><line x1={W - R + 2} x2={W - R + 8} y1={e.y} y2={e.y} style={{ stroke: c(e.s.colour) }} strokeWidth={2} /><T x={W - R + 12} y={e.y + 4} size={11.5} fill="ink">{e.s.label}</T></g>)}
        <rect x={L} y={Tp} width={Math.max(0, W - L - R)} height={H - Tp - B} fill="transparent" tabIndex={0} aria-label="Move along the curves"
          onPointerMove={move} onPointerLeave={() => { setHx(null); tip.hide(); }}
          onKeyDown={e => { if (!allX.length) return; const i = Math.max(0, allX.indexOf(hx)); const j = e.key === 'ArrowRight' ? Math.min(allX.length - 1, i + 1) : e.key === 'ArrowLeft' ? Math.max(0, i - 1) : null; if (j !== null) { e.preventDefault(); setHx(allX[j]); } }} />
        {markers.filter(m => m.y !== null && m.y !== undefined && m.x >= lo && m.x <= hi).map((m, i) => { const mx = X(m.x), my = Y(m.y); return <g key={i} {...tipProps(tip, <><div className="r"><span className="v">{m.label}</span></div><div className="l">at {xfmt(m.x)} {xunit}</div></>, { 'aria-label': m.label })}>
          <circle cx={mx} cy={my} r={11} fill="transparent" /><rect x={mx - 5} y={my - 5} width={10} height={10} transform={`rotate(45 ${mx} ${my})`} style={{ fill: c(m.colour || 'ink'), stroke: c('surface') }} strokeWidth={2} /></g>; })}
      </svg>
      {xlabel && <div className="axis-cap" style={{ paddingLeft: L }}>{xlabel}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- memory per step, stacked by the bowls on the counter
export function ProfileChart({ g, order, limit, playhead = null, onBar, highlight, colourOf = () => 's1', ymax: yFixed, height = 200, caption, compact, limitLabel = 'limit' }) {
  const [ref, W] = useWidth(), tip = useTip();
  const counter = useMemo(() => counterOf(g, order), [g, order]);
  const totals = counter.map(st => st.reduce((a, s) => a + s[1], 0)), peak = Math.max(...totals);
  const ymax = yFixed || Math.max(peak, limit || 0) * 1.12, L = 34, B = compact ? 18 : 30, Tp = 16, H = height;
  const n = order.length, bw = (W - L - 8) / n, y = v => Tp + (H - Tp - B) * (1 - v / ymax), gap = bw > 6 ? 2 : bw > 3 ? 1 : 0;
  const ticks = [0, ymax / 2, ymax].map(v => Math.round(v));
  const showNames = bw >= 24, every = Math.max(1, Math.ceil(28 / bw));
  return (
    <div className="chart" ref={ref}>
      {caption && <div className="axis-cap">{caption}</div>}
      <svg width={W} height={H} role="img" aria-label={`Memory per step; peak ${peak}`}>
        {ticks.map(t => <g key={t}><line x1={L} x2={W - 6} y1={y(t)} y2={y(t)} style={{ stroke: c('grid') }} /><T x={L - 6} y={y(t) + 4} anchor="end" size={11} fill="muted">{t}</T></g>)}
        {counter.map((st, t) => {
          const x0 = L + t * bw, hl = highlight && highlight[t];
          let acc = 0;
          return (
            <g key={t} {...tipProps(tip, () => <>
              <div className="l">step {t + 1}: {g.name[order[t]]} runs</div>
              <div className="r"><span className="v">{totals[t]}</span><span className="l">on the counter{limit && totals[t] > limit ? ', over the limit' : ''}</span></div>
              <div className="l">{st.slice().reverse().slice(0, 8).map(s => `${g.name[s[0]]} ${s[1]}${s[2] ? ' (new)' : ''}`).join(', ')}{st.length > 8 ? ', …' : ''}</div>
              {onBar && <div className="l">Click to swap with the next step.</div>}</>, { onClick: onBar ? () => onBar(t) : undefined, className: onBar ? 'hit' : undefined, role: onBar ? 'button' : undefined, 'aria-label': `step ${t + 1} ${g.name[order[t]]}, ${totals[t]}` })}>
              <rect x={x0} y={Tp - 4} width={bw} height={H - Tp - B + 4} style={{ fill: playhead === t ? c('panel') : hl === 'W' ? c('panel') : 'transparent' }} />
              {st.map(([u, s, isNew]) => {
                const h = y(acc) - y(acc + s), yy = y(acc + s);
                acc += s;
                return <rect key={u} x={x0 + gap / 2 + 1} y={yy + (h > 3 ? gap / 2 : 0)} width={Math.max(0.6, bw - gap - 2)} height={Math.max(0.5, h - (h > 3 ? gap : 0))} rx={bw > 10 ? 2 : 0}
                  style={{ fill: c(hl === 'B' && isNew ? 's2' : hl === 'W' && isNew ? 's5' : colourOf(u)) }} opacity={isNew ? 1 : 0.45} />;
              })}
              {playhead === t && <rect x={x0 + 0.5} y={y(totals[t]) - 1} width={bw - 1} height={y(0) - y(totals[t]) + 1} fill="none" style={{ stroke: c('ink') }} strokeWidth={1.5} rx={2} />}
              {(totals[t] === peak || playhead === t) && bw >= 12 && <T x={x0 + bw / 2} y={y(totals[t]) - 5} anchor="middle" size={11} fill="ink" weight={totals[t] === peak ? 700 : 400}>{totals[t]}</T>}
              {!compact && (showNames ? <T x={x0 + bw / 2} y={H - B + 15} anchor="middle" size={11} fill="ink2">{g.name[order[t]]}</T> : t % every === 0 ? <T x={x0 + bw / 2} y={H - B + 15} anchor="middle" size={10.5} fill="muted">{t + 1}</T> : null)}
            </g>
          );
        })}
        {limit !== undefined && limit !== null && <g><line x1={L} x2={W - 6} y1={y(limit)} y2={y(limit)} strokeDasharray="6 4" style={{ stroke: c('peak') }} strokeWidth={1.6} />
          <T x={W - 8} y={y(limit) - 5} anchor="end" size={11} fill="ink2">{limitLabel} {limit}</T></g>}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- paired differences, one dot per graph, a lane per family
export function StripChart({ pairs, xlabel = 'difference in headroom closed, idea minus control', minEffect = 0.05 }) {
  const [ref, W] = useWidth(), tip = useTip();
  const fams = [...new Set(pairs.map(p => p.inst.family))];
  const ds = pairs.map(p => p.d), m = Math.max(0.1, ...ds.map(Math.abs)) * 1.1, L = Math.min(160, W * 0.32), R = 16, lane = 30, Tp = 18, H = Tp + fams.length * lane + 34;
  const X = v => L + (W - L - R) * (v + m) / (2 * m), ticks = [-m, -m / 2, 0, m / 2, m].map(v => Math.round(v * 100) / 100);
  return (
    <div className="chart" ref={ref}>
      {xlabel && <div className="axis-cap">{xlabel}</div>}
      <svg width={W} height={H} role="img" aria-label={xlabel}>
        {ticks.map(t => <g key={t}><line x1={X(t)} x2={X(t)} y1={Tp - 4} y2={H - 28} style={{ stroke: c(t === 0 ? 'ink2' : 'grid') }} /><T x={X(t)} y={H - 12} anchor="middle" size={11} fill="muted">{t > 0 ? '+' + t : t}</T></g>)}
        <line x1={X(minEffect)} x2={X(minEffect)} y1={Tp - 4} y2={H - 28} strokeDasharray="4 4" style={{ stroke: c('muted') }} />
        <T x={X(minEffect) + 4} y={Tp + 2} size={10.5} fill="muted">minimum effect {minEffect}</T>
        {fams.map((fm, k) => <T key={fm} x={L - 10} y={Tp + k * lane + lane / 2 + 4} anchor="end" size={12}>{famName(fm)}</T>)}
        {pairs.map(p => {
          const k = fams.indexOf(p.inst.family), jit = ((p.inst.idx * 2654435761) % 1000) / 1000 - 0.5, cy = Tp + k * lane + lane / 2 + jit * 12;
          return <g key={p.inst.id} {...tipProps(tip, <><div className="r"><span className="v">{p.d >= 0 ? '+' : ''}{p.d.toFixed(3)}</span><span className="l">difference</span></div>
            <div className="l">idea {p.a.toFixed(3)}, control {p.b.toFixed(3)}</div><div className="l mono">{p.inst.id}</div></>)}>
            <circle cx={X(p.d)} cy={cy} r={11} fill="transparent" />
            <circle cx={X(p.d)} cy={cy} r={4.5} style={{ fill: c(FAMILY_COLOUR[p.inst.family] || 'neutral'), stroke: c('surface') }} strokeWidth={1.5} />
          </g>;
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- 100 % bars in three parts
export function SharesChart({ rows, names = ['better', 'equal', 'worse'], cols = ['s3', 'neutral', 's2'], labelWidth = 250 }) {
  const [ref, W] = useWidth(), tip = useTip(), stacked = W < 560, L = stacked ? 8 : Math.min(labelWidth, W * 0.42), R = 8, rh = stacked ? 40 : 28, Tp = 8, H = Tp + rows.length * rh + 6;
  return (
    <div className="chart" ref={ref}>
      <div className="legend">{names.map((nm, i) => <span key={nm} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: c(cols[i]), display: 'inline-block' }} />{nm}</span>)}</div>
      <svg width={W} height={H} role="img" aria-label="Shares of neighbouring orders">
        {rows.map((r, i) => {
          const y0 = Tp + i * rh, yb = stacked ? y0 + 20 : y0 + 4, tot = r.parts.reduce((a, b) => a + b, 0) || 1;
          let x0 = L;
          return <g key={r.label}>
            {r.sep && i > 0 && <line x1={0} x2={W} y1={y0 - 2} y2={y0 - 2} style={{ stroke: c('line') }} />}
            <T x={stacked ? 8 : L - 10} y={stacked ? y0 + 13 : y0 + 17} anchor={stacked ? 'start' : 'end'} size={12.5}>{r.label}</T>
            {r.parts.map((p, k) => {
              const w = (W - L - R) * p / tot, x = x0; x0 += w;
              if (w < 0.5) return null;
              return <g key={k} {...tipProps(tip, <><div className="r"><span className="v">{(100 * p / tot).toFixed(1)} %</span><span className="l">{names[k]}</span></div><div className="l">{r.label}</div></>)}>
                <rect x={x + 1} y={yb} width={Math.max(0.5, w - 2)} height={17} rx={3} style={{ fill: c(cols[k]) }} />
                {w > 38 && <T x={x + w / 2} y={yb + 13} anchor="middle" size={10.5} fill="surface" weight={600} style={{ fill: k === 1 ? c('ink') : '#fff' }}>{Math.round(100 * p / tot)}%</T>}
              </g>;
            })}
          </g>;
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- square matrix, one hue, cross-highlight on hover
export function HeatChart({ m, labels, title, hover, onHover }) {
  const tip = useTip(), n = labels.length, cell = 26, L = 38, Tp = 30, W = L + n * cell + 8, H = Tp + n * cell + 8;
  return (
    <div className="chart">
      <svg width={W} height={H} role="img" aria-label={title} style={{ maxWidth: '100%' }}>
        <T x={L} y={12} size={12} fill="ink" weight={600}>{title}</T>
        {labels.map((l, i) => <g key={l}>
          <T x={L - 5} y={Tp + i * cell + cell / 2 + 4} anchor="end" size={11} fill={hover && (hover[0] === i || hover[1] === i) ? 'ink' : 'ink2'} weight={hover && (hover[0] === i || hover[1] === i) ? 700 : 400}>{l}</T>
          <T x={L + i * cell + cell / 2} y={Tp - 6} anchor="middle" size={11} fill={hover && (hover[0] === i || hover[1] === i) ? 'ink' : 'ink2'} weight={hover && (hover[0] === i || hover[1] === i) ? 700 : 400}>{l}</T></g>)}
        {m.map((row, i) => row.map((v, j) => {
          const on = hover && ((hover[0] === i && hover[1] === j) || (hover[0] === j && hover[1] === i)), dim = hover && !on && hover[0] !== i && hover[1] !== j;
          const fill = i === j ? 'grid' : v <= 0.001 ? 'grid' : 'q' + Math.min(5, 1 + Math.floor(v * 5));
          return <rect key={i + '-' + j} x={L + j * cell + 1} y={Tp + i * cell + 1} width={cell - 2} height={cell - 2} rx={3} style={{ fill: c(fill), stroke: on ? c('ink') : 'none' }} strokeWidth={2} opacity={i === j ? 0.4 : dim ? 0.55 : 1}
            {...(i === j ? {} : tipProps(tip, <><div className="r"><span className="v">{v.toFixed(2)}</span><span className="l">{labels[i]} and {labels[j]}</span></div></>, { onPointerEnter: () => onHover && onHover([i, j]), onFocus: e => { onHover && onHover([i, j]); tip.show(e, `${labels[i]} and ${labels[j]}: ${v.toFixed(2)}`); } }))} />;
        }))}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- every legal order of the toy, one dot each, by peak
export function DotHist({ peaks, selected, limit, onPick, labelOf }) {
  const [ref, W] = useWidth(420), tip = useTip();
  const lo = Math.min(...peaks), hi = Math.max(...peaks), cols = {}, per = 6, r = W < 380 ? 3 : 3.4, H = 30 + Math.ceil(Math.max(1, ...Object.values(peaks.reduce((a, p) => (a[p] = (a[p] || 0) + 1, a), {}))) / per) * (2 * r + 1.6) + 40;
  const span = Math.max(1, hi - lo + 1), X = p => 14 + (W - 28) * (p - lo + 0.5) / span;
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} role="img" aria-label={`All ${peaks.length} legal orders by peak memory`}>
        {peaks.map((p, i) => {
          const k = cols[p] = (cols[p] || 0) + 1, cx = X(p) + ((k - 1) % per - (per - 1) / 2) * (2 * r + 1), cy = H - 46 - Math.floor((k - 1) / per) * (2 * r + 1.6), sel = selected === i;
          return <g key={i} {...tipProps(tip, () => <><div className="r"><span className="v">peak {p}</span></div><div className="l mono">{labelOf(i)}</div><div className="l">Click to walk this order.</div></>, { onClick: () => onPick(i), className: 'hit', role: 'button', 'aria-label': `order ${labelOf(i)}, peak ${p}` })}>
            <circle cx={cx} cy={cy} r={6} fill="transparent" />
            <circle cx={cx} cy={cy} r={sel ? 5.2 : r} style={{ fill: c(limit !== undefined && p > limit ? 'neutral' : 's1'), stroke: c(sel ? 'ink' : 'surface') }} strokeWidth={sel ? 2 : 0.6} />
          </g>;
        })}
        {Array.from({ length: span }, (_, j) => lo + j).map(p => <g key={p}><T x={X(p)} y={H - 26} anchor="middle" size={11} fill={cols[p] ? 'ink2' : 'muted'}>{p}</T>{cols[p] ? <T x={X(p)} y={H - 12} anchor="middle" size={10} fill="muted">{'×' + cols[p]}</T> : null}</g>)}
        {limit !== undefined && limit >= lo && limit < hi && <g><line x1={(X(limit) + X(limit + 1)) / 2} x2={(X(limit) + X(limit + 1)) / 2} y1={8} y2={H - 38} strokeDasharray="6 4" style={{ stroke: c('peak') }} strokeWidth={1.6} />
          <T x={(X(limit) + X(limit + 1)) / 2 + 5} y={16} size={11} fill="ink2">limit {limit}</T></g>}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- tiny interval for the verdict table
export function IntervalMini({ lo, hi, mid, width = 150, m = 0.12 }) {
  const X = v => 6 + (width - 12) * (Math.max(-m, Math.min(m, v)) + m) / (2 * m), H = 26, y = 13;
  return (
    <svg width={width} height={H} role="img" aria-label={`interval ${lo.toFixed(3)} to ${hi.toFixed(3)}`} style={{ display: 'block' }}>
      <line x1={X(0)} x2={X(0)} y1={3} y2={H - 3} style={{ stroke: c('ink2') }} />
      <line x1={X(0.05)} x2={X(0.05)} y1={3} y2={H - 3} strokeDasharray="3 3" style={{ stroke: c('muted') }} />
      <line x1={X(lo)} x2={X(hi)} y1={y} y2={y} style={{ stroke: c('ink') }} strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={X(mid)} cy={y} r={4.5} style={{ fill: c('ink'), stroke: c('surface') }} strokeWidth={1.5} />
    </svg>
  );
}

// ---------------------------------------------------------------- glance bars: ranked, one hue for the point, grey for context
// Decorative support for a sentence that already gives the numbers (inside entry cards), so not focusable.
export function MiniBars({ rows, min = 0, max = 1, fmt = v => v.toFixed(2), labelWidth = 96, rowH = 17, unit = '' }) {
  const [ref, W] = useWidth(260), L = Math.min(labelWidth, W * 0.46), R = 44, H = rows.length * rowH + 2;
  const x = v => L + (W - L - R) * (Math.min(max, Math.max(min, v)) - min) / ((max - min) || 1);
  return (
    <div className="chart mini" ref={ref} aria-hidden="true">
      <svg width={W} height={H}>
        {rows.map((r, i) => {
          const y = i * rowH + 2, h = rowH - 7, w = Math.max(2, x(r.v) - L);
          return <g key={r.key}>
            <T x={L - 6} y={y + h} anchor="end" size={11} fill={r.emph ? 'ink' : 'ink2'} weight={r.emph ? 700 : 400}>{r.label}</T>
            <rect x={L} y={y} width={w} height={h} rx={2} style={{ fill: c(r.emph ? r.colour || 's1' : 'neutral') }} opacity={r.emph ? 1 : 0.6} />
            <T x={L + w + 4} y={y + h} size={11} fill="ink2" style={{ fill: c('ink2'), fontVariantNumeric: 'tabular-nums' }}>{fmt(r.v)}{unit}</T>
          </g>;
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- bars either side of zero: what one change does (ablation)
// rows: { key, label, v, note, sep }; right of zero in s1, left in s2, the value written at the bar's end
export function DivergingBars({ rows, fmt = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(3), xlabel, labelWidth = 280, posLabel, negLabel }) {
  const [ref, W] = useWidth(), tip = useTip(), stacked = W < 560;
  const L = stacked ? 8 : Math.min(labelWidth, Math.round(W * 0.44)), R = 62, rh = stacked ? 42 : 27, Tp = posLabel || negLabel ? 26 : 10;
  const m = Math.max(0.02, ...rows.map(r => Math.abs(r.v ?? 0))) * 1.12, H = Tp + rows.length * rh + 30;
  const X = v => L + (W - L - R) * (v + m) / (2 * m), ticks = [-m * 0.8, -m * 0.4, 0, m * 0.4, m * 0.8].map(v => Math.round(v * 100) / 100);
  return (
    <div className="chart" ref={ref}>
      {xlabel && <div className="axis-cap">{xlabel}</div>}
      <svg width={W} height={H} role="img" aria-label={xlabel}>
        {negLabel && <T x={X(0) - 8} y={14} anchor="end" size={11} fill="muted">← {negLabel}</T>}
        {posLabel && <T x={X(0) + 8} y={14} size={11} fill="muted">{posLabel} →</T>}
        {ticks.map(t => <g key={t}><line x1={X(t)} x2={X(t)} y1={Tp - 4} y2={H - 26} style={{ stroke: c(t === 0 ? 'ink2' : 'grid') }} /><T x={X(t)} y={H - 10} anchor="middle" size={11} fill="muted">{t === 0 ? '0' : fmt(t)}</T></g>)}
        {rows.map((r, i) => {
          const y0 = Tp + i * rh, y = stacked ? y0 + 28 : y0 + rh / 2, has = r.v !== null && r.v !== undefined, a = has ? Math.min(X(0), X(r.v)) : 0, w = has ? Math.max(2, Math.abs(X(r.v) - X(0))) : 0;
          return <g key={r.key} {...tipProps(tip, <><TipRow colour={has && r.v < 0 ? 's2' : 's1'} value={has ? fmt(r.v) : 'n/a'} label={r.label} />{r.note && <div className="l">{r.note}</div>}</>, { 'aria-label': `${r.label}: ${has ? fmt(r.v) : 'not available'}` })}>
            <rect x={0} y={y0} width={W} height={rh} fill="transparent" />
            {r.sep && i > 0 && <line x1={0} x2={W} y1={y0} y2={y0} style={{ stroke: c('line') }} />}
            <T x={stacked ? 8 : L - 10} y={stacked ? y0 + 15 : y + 4} anchor={stacked ? 'start' : 'end'} size={12.5} fill={r.strong ? 'ink' : 'ink2'} weight={r.strong ? 600 : 400}>{r.label}</T>
            {has && <rect className="mv" x={0} y={y - 6} width={1} height={12} rx={0} style={{ fill: c(r.v < 0 ? 's2' : 's1'), transform: `translateX(${f1(a)}px) scaleX(${w})` }} />}
            {has && <T x={r.v < 0 ? a - 6 : a + w + 6} y={y + 4} anchor={r.v < 0 ? 'end' : 'start'} size={11.5} fill="ink" style={{ fill: c('ink'), fontVariantNumeric: 'tabular-nums' }}>{fmt(r.v)}</T>}
          </g>;
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- dumbbells: two or three values per row on one scale
// series: [{ k, label, colour, shape: 'circle' | 'square' | 'diamond' }] (shape, not colour alone, names the series)
// rows: [{ key, label, sep, note, pts: { [k]: value } }]; refLine: { v, label } drawn dashed (a threshold, not a grid)
const Mark = ({ shape, x, y, colour, r = 5 }) => shape === 'square' ? <rect x={x - r} y={y - r} width={2 * r} height={2 * r} rx={1.5} style={{ fill: c(colour), stroke: c('surface') }} strokeWidth={1.5} />
  : shape === 'diamond' ? <rect x={x - r * 0.9} y={y - r * 0.9} width={1.8 * r} height={1.8 * r} transform={`rotate(45 ${f1(x)} ${f1(y)})`} style={{ fill: c(colour), stroke: c('surface') }} strokeWidth={1.5} />
    : <circle cx={x} cy={y} r={r} style={{ fill: c(colour), stroke: c('surface') }} strokeWidth={1.5} />;
export const MarkKey = ({ shape, colour }) => <svg width="14" height="14" aria-hidden="true" style={{ flex: 'none' }}><Mark shape={shape} x={7} y={7} colour={colour} r={5} /></svg>;
export function DumbbellRows({ rows, series, xmin, xmax, ticks, fmt = v => v.toFixed(2), xlabel, labelWidth = 230, refLine }) {
  const [ref, W] = useWidth(), tip = useTip(), stacked = W < 560;
  const L = stacked ? 8 : Math.min(labelWidth, Math.round(W * 0.4)), R = 20, rh = stacked ? 40 : 25, Tp = 12, H = Tp + rows.length * rh + 30;
  const X = v => L + (W - L - R) * (Math.min(xmax, Math.max(xmin, v)) - xmin) / ((xmax - xmin) || 1);
  return (
    <div className="chart" ref={ref}>
      <div className="legend">{series.map(s => <span key={s.k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><MarkKey shape={s.shape} colour={s.colour} />{s.label}</span>)}</div>
      {xlabel && <div className="axis-cap">{xlabel}</div>}
      <svg width={W} height={H} role="img" aria-label={xlabel}>
        {(ticks || [xmin, xmax]).map(t => <g key={t}><line x1={X(t)} x2={X(t)} y1={Tp - 6} y2={H - 26} style={{ stroke: c('grid') }} /><T x={X(t)} y={H - 10} anchor="middle" size={11} fill="muted">{fmt(t)}</T></g>)}
        {refLine && <g><line x1={X(refLine.v)} x2={X(refLine.v)} y1={Tp - 6} y2={H - 26} strokeDasharray="4 4" style={{ stroke: c('ink2') }} /><T x={X(refLine.v) + 4} y={Tp + 2} size={10.5} fill="muted">{refLine.label}</T></g>}
        {rows.map((r, i) => {
          const y0 = Tp + i * rh, y = stacked ? y0 + 27 : y0 + rh / 2, vals = series.map(s => r.pts[s.k]).filter(v => v !== null && v !== undefined && Number.isFinite(v));
          // marks on (almost) the same spot are spread a few pixels up and down, so none hides behind another
          const mx = series.map(s => Number.isFinite(r.pts[s.k]) ? X(r.pts[s.k]) : null), dy = j => { const same = mx.map((x, q) => x !== null && Math.abs(x - mx[j]) < 5 ? q : -1).filter(q => q >= 0); return same.length > 1 ? (same.indexOf(j) - (same.length - 1) / 2) * 7 : 0; };
          return <g key={r.key} {...tipProps(tip, <><div className="l">{r.label}</div>{series.map(s => r.pts[s.k] !== null && r.pts[s.k] !== undefined ? <div className="r" key={s.k}><MarkKey shape={s.shape} colour={s.colour} /><span className="v">{fmt(r.pts[s.k])}</span><span className="l">{s.label}</span></div> : null)}{r.note && <div className="l">{r.note}</div>}</>,
            { 'aria-label': r.label + ': ' + series.map(s => `${s.label} ${r.pts[s.k] === null || r.pts[s.k] === undefined ? 'n/a' : fmt(r.pts[s.k])}`).join(', ') })}>
            <rect x={0} y={y0} width={W} height={rh} fill="transparent" />
            {r.sep && i > 0 && <line x1={0} x2={W} y1={y0} y2={y0} style={{ stroke: c('line') }} />}
            <T x={stacked ? 8 : L - 10} y={stacked ? y0 + 14 : y + 4} anchor={stacked ? 'start' : 'end'} size={12} fill="ink2">{r.label}</T>
            {vals.length > 1 && <line x1={X(Math.min(...vals))} x2={X(Math.max(...vals))} y1={y} y2={y} style={{ stroke: c('line') }} strokeWidth={2} />}
            {series.map((s, j) => r.pts[s.k] === null || r.pts[s.k] === undefined || !Number.isFinite(r.pts[s.k]) ? null : <Mark key={s.k} shape={s.shape} x={X(r.pts[s.k])} y={y + dy(j)} colour={s.colour} />)}
          </g>;
        })}
      </svg>
    </div>
  );
}
