// Small shared pieces: theme tokens for WebGL, hash routing, reduced motion, measured width, controls, tooltip.
import { useEffect, useLayoutEffect, useRef, useState, useCallback, createContext, useContext } from 'react';

// ---------------------------------------------------------------- theme tokens (WebGL cannot read CSS variables)
const TOKENS = ['bg', 'surface', 'panel', 'stage', 'ink', 'ink2', 'muted', 'grid', 'line', 'neutral', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 'q1', 'q2', 'q3', 'q4', 'q5', 'good', 'bad', 'warn'];
const readTokens = () => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(TOKENS.map(t => [t, cs.getPropertyValue('--' + t).trim() || '#888888'])); };
export function useTokens() {
  const [tok, setTok] = useState(readTokens);
  useEffect(() => {
    const update = () => setTok(readTokens());
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', update);
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    return () => { mq.removeEventListener('change', update); mo.disconnect(); };
  }, []);
  return tok;
}
export const c = name => `var(--${name})`;

export function useReducedMotion() {
  const [r, setR] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const mq = matchMedia('(prefers-reduced-motion: reduce)'), f = () => setR(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  return r;
}
export const coarsePointer = () => matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------- routing on a plain #name, with an optional #name/sub
const hashPath = () => location.hash.replace(/^#/, '');
export function useHashRoute(views, start) {
  const read = () => { const h = hashPath().split('/')[0]; return views.includes(h) ? h : start; };
  const [view, setView] = useState(read);
  useEffect(() => { const f = () => { setView(read()); window.scrollTo({ top: 0 }); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return view;
}
// The part after the first "/" of the hash ("c3" for #experiments/c3); '' when there is none.
export function useHashSub() {
  const read = () => { const p = hashPath(), i = p.indexOf('/'); if (i < 0) return ''; try { return decodeURIComponent(p.slice(i + 1)); } catch { return p.slice(i + 1); } };  // a broken escape (cut-off link) stays as typed
  const [sub, setSub] = useState(read);
  useEffect(() => { const f = () => setSub(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return sub;
}

// ---------------------------------------------------------------- measured width (charts draw at real pixels)
export function useWidth(fallback = 640) {
  const ref = useRef(null), [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { const x = Math.floor(e.contentRect.width); if (x > 0) setW(x); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// ---------------------------------------------------------------- per-viewer convenience storage (never required)
export function usePersist(key, initial) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem('pml:' + key); return s === null ? initial : JSON.parse(s); } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem('pml:' + key, JSON.stringify(v)); } catch { /* storage blocked: fine */ } }, [key, v]);
  return [v, setV];
}

// ---------------------------------------------------------------- controls
export function Segmented({ label, options, value, onChange, id }) {
  return (
    <div className="field">
      {label && <span className="lab" id={id + '-l'}>{label}</span>}
      <div className="seg" role="group" aria-labelledby={label ? id + '-l' : undefined} aria-label={label ? undefined : id}>
        {options.map(([v, text]) => <button key={String(v)} id={`${id}-${v}`} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
      </div>
    </div>
  );
}
export function Slider({ id, label, min, max, step = 1, value, onChange, format = x => x }) {
  return (
    <label className="field" htmlFor={id}>
      <span className="lab">{label} <output htmlFor={id}>{format(value)}</output></span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </label>
  );
}
export function Select({ id, label, value, onChange, options }) {
  return (
    <label className="field" htmlFor={id}>
      <span className="lab">{label}</span>
      <select id={id} value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  );
}
const PILL = { keep: ['✓', 'kept'], drop: ['✕', 'dropped'], inconclusive: ['◐', 'open'], 'not scored': ['⚑', 'not scored'], 'not run': ['–', 'not run'] };
export const Pill = ({ decision }) => { const [icon, text] = PILL[decision] || PILL['not run']; return <span className={'pill ' + (decision === 'not run' || decision === 'not scored' ? 'notrun' : decision)}><span aria-hidden="true">{icon}</span>{text}</span>; };

// ---------------------------------------------------------------- one tooltip for the whole page
const TipCtx = createContext(null);
export function TipProvider({ children }) {
  const [tip, setTip] = useState(null);
  const show = useCallback((e, content) => {
    const r = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
    const x = e.clientX ?? (r ? r.left + r.width / 2 : 0), y = e.clientY ?? (r ? r.top : 0);
    setTip({ x, y, content });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  return (
    <TipCtx.Provider value={{ show, hide }}>
      {children}
      {tip && <div className="tip" role="tooltip" style={{ left: Math.min(tip.x + 14, innerWidth - 330), top: tip.y + 16 > innerHeight - 120 ? tip.y - 110 : tip.y + 16 }}>{tip.content}</div>}
    </TipCtx.Provider>
  );
}
export const useTip = () => useContext(TipCtx);
// Props for a mark that shows a tooltip on hover and on keyboard focus.
export function tipProps(tip, content, extra = {}) {
  return {
    tabIndex: 0, onPointerMove: e => tip.show(e, typeof content === 'function' ? content() : content), onPointerLeave: tip.hide,
    onFocus: e => tip.show(e, typeof content === 'function' ? content() : content), onBlur: tip.hide, ...extra,
  };
}
export const TipRow = ({ colour, value, label, dash }) => (
  <div className="r"><span className={'key' + (dash ? ' dash' : '')} style={{ background: dash ? undefined : c(colour), color: c(colour) }} /><span className="v">{value}</span><span className="l">{label}</span></div>
);

// ---------------------------------------------------------------- figure with a table twin
export function Figure({ title, caption, table, children, tools }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure>
      {(title || table || tools) && (
        <div className="fig-head">
          {title ? <div className="fig-title">{title}</div> : <span />}
          <div className="fig-tools">{tools}{table && <button type="button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button>}</div>
        </div>
      )}
      {asTable && table ? <div className="tablebox">{table()}</div> : children}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

// ---------------------------------------------------------------- icons: 24-unit strokes, decorative unless labelled
const ICONS = {
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', stop: 'M6 6h12v12H6z', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  copy: 'M9 9h10v10H9zM5 15V5h10', download: 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14', upload: 'M12 20V9m-4.5 4.5L12 9l4.5 4.5M5 4.5h14',
  check: 'M4.5 12.5l5 5L19.5 7', x: 'M6 6l12 12M18 6L6 18', open: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18', info: 'M12 11v6M12 7.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  pin: 'M9 3h6l-1 6 3 3H7l3-3zM12 12v9', right: 'M5 12h14m-5-5 5 5-5 5', left: 'M19 12H5m5-5-5 5 5 5', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  dup: 'M8 8h11v11H8zM5 16V5h11', trash: 'M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9.5 7V4.5h5V7', restart: 'M4 12a8 8 0 1 0 2.4-5.7M4 4.5V9h4.5',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z', flag: 'M5 21V4m0 0h11l-2 4 2 4H5', seeds: 'M6 18a3 3 0 1 0 0-.01M18 18a3 3 0 1 0 0-.01M12 7a3 3 0 1 0 0-.01',
  budget: 'M4 19h16M7 19V9M12 19V5M17 19v-7', note: 'M5 4h14v12l-4 4H5zM15 20v-4h4', key: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14.5h8',
  check2: 'M2 12.5l4.5 4.5L16.5 7M10.5 16l1 1L21.5 7', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20.5 20.5', ruler: 'M3.5 16.5 16.5 3.5l4 4-13 13zM7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2',
  back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', cube: 'M12 3 20 7.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12 4 7.5M12 12v9',
};
export const Icon = ({ name, label, className = '' }) => (
  <svg className={'ico ' + className} viewBox="0 0 24 24" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
    <path d={ICONS[name]} style={name === 'play' || name === 'stop' || name === 'bolt' ? { fill: 'currentColor', strokeWidth: 0 } : undefined} />
  </svg>
);

// ---------------------------------------------------------------- verdicts: a word, an icon and a colour, never colour alone
// confirmed: a pre-registered replication kept it; exploratory: not declared before the runs; measured: a check or a measurement, no contest
const VERDICT = { keep: ['check', 'Kept'], drop: ['x', 'Dropped'], inconclusive: ['open', 'Open'], 'not scored': ['flag', 'Not scored'], 'not run': ['minus', 'Not run'],
  confirmed: ['check2', 'Confirmed'], exploratory: ['search', 'Exploratory'], measured: ['ruler', 'Measured'] };
export const VERDICT_WORD = Object.fromEntries(Object.entries(VERDICT).map(([k, v]) => [k, v[1]]));
export const Verdict = ({ decision, small }) => { const [icon, text] = VERDICT[decision] || VERDICT['not run']; return <span className={'stamp ' + (decision === 'not run' || decision === 'not scored' ? 'notrun' : decision) + (small ? ' sm' : '')}><Icon name={icon} />{text}</span>; };

// Graphs won, tied and lost by the idea against its control, as one bar with its numbers written out.
export function WinBar({ win, tie, loss, width = 260, unit = 'graphs' }) {
  const n = win + tie + loss || 1, W = width, H = 12, x1 = W * loss / n, x2 = x1 + W * tie / n;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ maxWidth: W, height: H, display: 'block' }} role="img" aria-label={`${win} ${unit} won, ${tie} tied, ${loss} lost`}>
        {loss > 0 && <rect x={0} y={0} width={Math.max(0, x1 - 1)} height={H} rx={3} style={{ fill: c('bad') }} />}
        {tie > 0 && <rect x={x1 + (loss ? 1 : 0)} y={0} width={Math.max(0, x2 - x1 - (loss ? 1 : 0) - (win ? 1 : 0))} height={H} rx={3} style={{ fill: c('neutral') }} opacity={0.55} />}
        {win > 0 && <rect x={x2 + (tie || loss ? 1 : 0)} y={0} width={Math.max(0, W - x2 - (tie || loss ? 1 : 0))} height={H} rx={3} style={{ fill: c('good') }} />}
      </svg>
      <span className="mono" style={{ fontSize: 12.5, color: c('ink2') }}><b style={{ color: c('bad') }}>{loss} lost</b> · {tie} tied · <b style={{ color: c('good') }}>{win} won</b></span>
    </div>
  );
}

// Copy text on click; where the clipboard is refused, select the text so Ctrl+C works.
export function CopyButton({ text, label = 'Copy', targetRef, className = 'sm' }) {
  const [done, setDone] = useState('');
  const select = () => { const el = targetRef && targetRef.current; if (!el) return; if (el.select) { el.focus(); el.select(); return; } const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const go = () => {
    const t = typeof text === 'function' ? text() : text;
    Promise.resolve(t).then(v => navigator.clipboard.writeText(v)).then(() => setDone('Copied'), () => { select(); setDone('Press Ctrl+C'); });
    setTimeout(() => setDone(''), 2200);
  };
  return <button type="button" className={className} onClick={go}><Icon name={done === 'Copied' ? 'check' : 'copy'} />{done || label}</button>;
}
