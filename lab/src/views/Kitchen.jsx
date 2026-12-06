// Learn: the toy kitchen told as a story you step through (arrow keys or the buttons), each step one idea with one
// term of art pinned to it and, where it helps, a small task on the live 3D map. Below the story, the same kitchen
// as a sandbox: change the bowl sizes (the model) and every number, path and chart follows at once.
import { useEffect, useMemo, useState } from 'react';
import { Stage, Cube } from '../scenes.jsx';
import { ProfileChart, DotHist } from '../charts.jsx';
import { Segmented, Slider, Select, c, useTip, tipProps, Icon, usePersist } from '../ui.jsx';
import { toy, simulate, profileOf, enumerateOrders, isLegal, orderGreedy, orderBfs } from '../core/graph.js';
import { lattice, pathOf, countPaths, feasible, bottleneck, solveWindow } from '../core/exact.js';
import { px2 } from '../core/search.js';

const DEFAULT = [4, 8, 1, 6, 2, 5, 1, 3];
const BRANCH = ['neutral', 's1', 's1', 's2', 's2', 's3', 's3', 's7'];
const POS = [[50, 110], [170, 40], [290, 40], [170, 110], [290, 110], [170, 180], [290, 180], [410, 110]];
const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };

// Everything the kitchen needs about one recipe.
function useToy(sizes) {
  const g = useMemo(() => toy(sizes), [sizes.join()]);
  return useMemo(() => {
    const L = lattice(g), orders = enumerateOrders(g), peaks = orders.map(o => simulate(g, o)), ids = s => s.split(' ').map(n => g.name.indexOf(n));
    const presets = [['Layer by layer', orderBfs(g)], ['Smallest first', orderGreedy(g, false)], ['Branch by branch', ids('In A1 A2 B1 B2 C1 C2 Mix')], ['Example parent 1', ids('In A1 B1 A2 B2 C1 C2 Mix')], ['Example parent 2', ids('In A1 A2 B1 C1 B2 C2 Mix')]];
    const opt = bottleneck(L);
    return { g, L, orders, peaks, presets, opt, worst: Math.max(...peaks), optOrder: orders[peaks.indexOf(opt)] };
  }, [g]);
}

function Recipe({ g, sizes, setSizes }) {
  const tip = useTip();
  const bump = (v, d) => setSizes(sizes.map((s, i) => i === v ? Math.max(1, Math.min(12, s + d)) : s));
  return (
    <div className="panel">
      <h3>The recipe</h3>
      <svg viewBox="0 0 460 222" width="100%" role="img" aria-label="Toy graph: In feeds branches A, B and C, which feed Mix">
        <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" style={{ fill: c('muted') }} /></marker></defs>
        {g.pred.map((ps, v) => ps.map(u => { const [x1, y1] = POS[u], [x2, y2] = POS[v], dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy), r1 = 12 + Math.min(18, g.size[u] * 1.5), r2 = 14 + Math.min(18, g.size[v] * 1.5);
          return <line key={u + '-' + v} x1={x1 + dx / d * r1} y1={y1 + dy / d * r1} x2={x2 - dx / d * r2} y2={y2 - dy / d * r2} style={{ stroke: c('muted') }} strokeWidth={1.5} markerEnd="url(#arr)" />; }))}
        {g.name.map((nm, v) => { const [x, y] = POS[v], r = 12 + Math.min(18, g.size[v] * 1.5);
          return <g key={nm} {...tipProps(tip, `${nm} fills a bowl of size ${g.size[v]}`)}><circle cx={x} cy={y} r={r} style={{ fill: c('surface'), stroke: c(BRANCH[v]) }} strokeWidth={2.5} />
            <text x={x} y={y - 1} textAnchor="middle" fontSize={12} fontWeight={700} style={{ fill: c('ink') }}>{nm}</text><text x={x} y={y + 12} textAnchor="middle" fontSize={11} style={{ fill: c('ink2') }}>{g.size[v]}</text></g>; })}
      </svg>
      {setSizes && <>
        <div className="steppers" role="group" aria-label="Bowl sizes">
          {g.name.map((nm, v) => (
            <div className="stepper" key={nm}>
              <span className="nm"><i style={{ background: c(BRANCH[v]) }} />{nm}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button type="button" aria-label={`smaller bowl for ${nm}`} onClick={() => bump(v, -1)} disabled={sizes[v] <= 1}><Icon name="minus" /></button>
                <output aria-live="polite">{sizes[v]}</output>
                <button type="button" aria-label={`bigger bowl for ${nm}`} onClick={() => bump(v, 1)} disabled={sizes[v] >= 12}><Icon name="plus" /></button>
              </span>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setSizes(DEFAULT)} disabled={sizes.join() === DEFAULT.join()}><Icon name="restart" />Back to the thesis recipe</button>
      </>}
    </div>
  );
}

// The map of done sets in one of four modes, with its own controls. `init` seeds the state; `onState` reports it.
function Board({ T, mode, init = {}, onState, height = 440, ymax }) {
  const { g, L, orders, peaks, presets, opt, worst, optOrder } = T, N = g.n;
  const [limit, setLimit] = useState(init.limit ?? 14), [order, setOrder] = useState(() => (init.order ?? presets[2][1]).slice()), [note, setNote] = useState('');
  const [pa, setPa] = useState(init.pa ?? 3), [pb, setPb] = useState(init.pb ?? 4), [base, setBase] = useState(init.base ?? 1), [lo, setLo] = useState(init.lo ?? 3), [k, setK] = useState(init.k ?? 4), [runKey, setRunKey] = useState(init.autoplay ? 1 : 0), [play, setPlay] = useState(null);
  const done = order.length === N, opts = presets.map((p, i) => [String(i), `${p[0]} (peak ${simulate(g, p[1])})`]), Y = ymax || Math.max(24, worst + 2);
  useEffect(() => { if (order.some(v => v >= N)) setOrder(presets[2][1].slice()); }, [g]);
  let controls, msg, stage, bars, state = {};
  if (mode === 'walk') {
    const path = pathOf(L, g, order), cur = path[path.length - 1], next = new Map();
    for (const e of L.edges) if (e.from === cur && !done) next.set(e.to, e.op);
    const run = v => { setOrder([...order, v]); setNote(''); setPlay(null); };
    const peak = done ? simulate(g, order) : null;
    state = { order, done, peak };
    controls = <>
      <Select id={`walk-preset-${init.id || 'm'}`} label="Start from" value="" onChange={v => { if (v !== '') { setOrder(presets[Number(v)][1].slice()); setPlay(null); } }} options={[['', 'an order…'], ...opts]} />
      <div className="row" style={{ gap: 8 }}>
        <button type="button" onClick={() => { setOrder([]); setPlay(null); }}>Empty kitchen</button>
        <button type="button" disabled={!order.length} onClick={() => { setOrder(order.slice(0, -1)); setPlay(null); }}>Undo step</button>
        {done && <button type="button" className="primary" onClick={() => setRunKey(x => x + 1)}><Icon name="play" />Play this order</button>}
      </div>
      {!done && <div className="field"><span className="lab">Run next</span><div className="row" style={{ gap: 6 }}>{[...next.values()].sort((a, b) => a - b).map(v => <button type="button" key={v} data-op={g.name[v]} onClick={() => run(v)}>{g.name[v]} <span className="muted">+{g.size[v]}</span></button>)}</div></div>}
    </>;
    msg = done ? <><b>Peak {peak}</b>. Click a bar to swap that step with the next one.</> : <>{order.length} of {N} steps done. Click a ringed dot in the cube, or a button, to run the next step.</>;
    stage = <Cube g={g} L={L} paths={[{ nodes: path, colour: 's1' }]} current={cur} next={next} onNode={i => run(next.get(i))} token={done && runKey ? { nodes: path, colour: 's4', runKey } : null} onTokenStep={s => setPlay(s >= 1 ? s - 1 : null)} />;
    bars = order.length ? <ProfileChart g={g} order={order} colourOf={v => BRANCH[v]} playhead={play} ymax={Y}
      onBar={done ? i => { if (i + 1 >= N) return; const o = order.slice(); [o[i], o[i + 1]] = [o[i + 1], o[i]]; if (isLegal(g, o)) { setOrder(o); setNote(''); } else setNote(`${g.name[order[i + 1]]} needs ${g.name[order[i]]} first: that swap is not allowed.`); } : undefined}
      caption="memory during each step, stacked by the bowls on the counter (the new bowl is solid)" /> : <p className="missing">Run the first step to see the counter.</p>;
  } else if (mode === 'limit') {
    const feas = feasible(L, limit), show = simulate(g, optOrder) <= limit ? pathOf(L, g, optOrder) : null, within = countPaths(L, limit);
    state = { limit, within };
    controls = <Slider id={`limit-${init.id || 'm'}`} label="Memory limit" min={Math.max(1, opt - 2)} max={worst} value={limit} onChange={setLimit} />;
    msg = within ? <><b>{within} of {orders.length} orders</b> stay within {limit}. Roads above the limit are closed and fade out; dots no surviving order passes turn pale.</> :
      <><b>No order</b> stays within {limit}: start and end are cut off. The lowest limit that still connects them, {opt}, is the optimum. This is exactly what the exact solver computes.</>;
    stage = <Cube g={g} L={L} limit={limit} feas={feas} paths={show ? [{ nodes: show, colour: 's1' }] : []} />;
    bars = <ProfileChart g={g} order={optOrder} limit={limit} ymax={Y} colourOf={v => BRANCH[v]} caption="an optimal order against this limit" />;
  } else if (mode === 'stitch') {
    const a = presets[pa][1], b = presets[pb][1], r = px2(g, a, profileOf(g, a), b, profileOf(g, b)), A = pathOf(L, g, a), B = pathOf(L, g, b), C = pathOf(L, g, r.child);
    const shared = new Set(r.cuts.slice(1, -1).map(t => A[t])), pc = simulate(g, r.child), best = Math.min(simulate(g, a), simulate(g, b));
    state = { child: pc, best };
    controls = <><Select id={`stitch-a-${init.id || 'm'}`} label="Parent A" value={String(pa)} onChange={v => setPa(Number(v))} options={opts} /><Select id={`stitch-b-${init.id || 'm'}`} label="Parent B" value={String(pb)} onChange={v => setPb(Number(v))} options={opts} /></>;
    msg = <>The parents meet at <b>{shared.size} dot{shared.size === 1 ? '' : 's'}</b> on the way{shared.size ? ' (yellow)' : ''}. The child takes the lower stretch between meeting points: <b>peak {pc}</b>, parents {simulate(g, a)} and {simulate(g, b)}. {pc < best ? 'Better than both parents.' : 'No better than the better parent: nothing to gain between these two.'}</>;
    stage = <Cube g={g} L={L} paths={[{ nodes: C, colour: 's3' }, { nodes: A, colour: 's1' }, { nodes: B, colour: 's2' }]} shared={shared} showMem />;
    bars = <div className="two">
      <ProfileChart g={g} order={a} ymax={Y} height={170} caption="parent A (blue)" />
      <ProfileChart g={g} order={b} ymax={Y} height={170} highlight={Array(N).fill('B')} caption="parent B (orange)" />
      <ProfileChart g={g} order={r.child} ymax={Y} height={170} highlight={r.from} caption="child (green path): lower stretch of each" />
    </div>;
  } else {
    const o = presets[base][1], l = Math.min(lo, N - k), out = solveWindow(g, o, l, l + k).order, hl = Array.from({ length: N }, (_, t) => t >= l && t < l + k ? 'W' : null);
    state = { before: simulate(g, o), after: simulate(g, out) };
    controls = <>
      <Select id={`rr-base-${init.id || 'm'}`} label="Order" value={String(base)} onChange={v => setBase(Number(v))} options={opts} />
      <Slider id={`rr-lo-${init.id || 'm'}`} label="Window starts at step" min={0} max={N - k} value={l} onChange={setLo} format={v => v + 1} />
      <Slider id={`rr-k-${init.id || 'm'}`} label="Window width" min={2} max={6} value={k} onChange={setK} />
    </>;
    msg = <>Steps {l + 1} to {l + k} are re-solved exactly while everything else stays frozen: <b>peak {state.before} → {state.after}</b>.{state.after === state.before ? ' The peak is not inside this window, or the window is too small to fix it.' : ''}</>;
    stage = <Cube g={g} L={L} paths={[{ nodes: pathOf(L, g, out), colour: 's3' }, { nodes: pathOf(L, g, o), colour: 's1' }]} />;
    bars = <div className="two">
      <ProfileChart g={g} order={o} ymax={Y} height={180} highlight={hl} caption="before (blue path; window in pink)" />
      <ProfileChart g={g} order={out} ymax={Y} height={180} highlight={hl} caption="after (green path)" />
    </div>;
  }
  const sig = JSON.stringify(state);
  useEffect(() => { if (onState) onState(state); }, [sig]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      <div className="controls">{controls}</div>
      <div className="msg" aria-live="polite">{msg} {note && <span className="warn-text">{note}</span>}</div>
      <Stage height={height} camera={{ position: [5.4, 3.6, 7.6], fov: 38 }} label="The cube of done sets of the toy recipe">{stage}</Stage>
      {bars}
    </div>
  );
}

// ---------------------------------------------------------------- the story
const ids = (g, s) => s.split(' ').map(n => g.name.indexOf(n));
const FRAMES = [
  { title: 'A recipe of eight steps', view: 'recipe',
    beats: ['A neural network is a recipe. Each <b>operation</b> is a cooking step, and the <b>tensor</b> it produces is the bowl it fills. The number in a bowl is its size.', 'In feeds three branches, A, B and C. Each branch has two steps, and Mix needs all three branches done.'],
    pin: ['Operation, tensor', 'A node of the computation graph and the memory its output occupies until the last step that reads it has run.'] },
  { title: 'The counter fills up', view: 'walk', init: { order: 'In A1 B1 C1 A2 B2 C2 Mix', autoplay: true },
    beats: ['Memory is the kitchen counter. A step can start only when its input bowls exist, and a bowl is washed as soon as the last step that needs it has finished.', 'Run the recipe <b>layer by layer</b>, all first steps before any second step, and three half-finished branches crowd the counter at once.'],
    pin: ['Peak memory', 'The most crowded moment of the whole run. It decides whether a model fits on a device, so it is the number to minimise.'] },
  { title: 'Same dish, less counter', view: 'walk', init: { order: 'In A1 A2 B1 B2 C1 C2 Mix', autoplay: true },
    beats: ['Now finish one branch before starting the next, <b>branch by branch</b>. Same steps, same dish, and the peak drops.', 'Nothing about the recipe changed, only the order. Every legal order computes the same result; they differ only in memory.'],
    pin: ['Order (schedule)', 'A sequence of all operations that respects the data flow: every step runs after the steps it reads from.'] },
  { title: 'Every state of the kitchen is a dot', view: 'walk', init: { order: '' },
    beats: ['What is on the counter depends only on <b>which</b> steps are done, not on the order they were done in. So every state of the kitchen is one dot, and every step is a road between two dots.', 'For this recipe the dots form a cube, one axis per branch, plus the empty start and the finished dish: 29 dots in all. Point at any dot to see what rests on the counter there.'],
    pin: ['Done set', 'A set of finished operations that is closed under "must come before". The memory during a step depends only on the done set it starts from.'] },
  { title: 'Walk an order yourself', view: 'walk', init: { order: '' }, task: { text: 'Finish an order with a peak of 14 or less.', ok: s => s.done && s.peak <= 14 },
    beats: ['An order is a path from the empty kitchen to the finished dish, and its peak is its most expensive road.', 'Click the ringed dots (or the buttons) to run steps. The bars below fill as the counter does. If you overshoot, undo a step.'],
    pin: ['Path = order', 'Each of the 90 legal orders of this recipe is exactly one path through the cube.'] },
  { title: 'Lower the ceiling', view: 'limit', init: { limit: 17 }, task: { text: 'Find the lowest limit at which some order still gets through.', ok: (s, T) => s.limit === T.opt },
    beats: ['A memory limit closes every road above it. A good order exists as long as start and end stay connected.', 'Drag the limit down. The lowest limit that still connects start and end is the optimum, and finding it this way is exactly what the exact solver does.'],
    pin: ['Exact solver (bottleneck path)', 'Dynamic programming over done sets. Perfect on small graphs, but the number of done sets explodes on wide graphs: the exact wall of experiment E1.'] },
  { title: 'Stitch two orders', view: 'stitch', init: { pa: 3, pb: 4 },
    beats: ['Two parent orders often meet at the same dot on their way. Between two meeting points, take the stretch with the lower peak from either parent.', 'The child is always legal and never worse than the better parent. Here it beats both.'],
    pin: ['PX-peak (idea C2)', 'A crossover for evolutionary search built on shared done sets. The thesis tests whether it beats the standard precedence-preserving crossover.'] },
  { title: 'Re-route one stretch', view: 'reroute', init: { base: 0, lo: 0, k: 4 }, task: { text: 'Place the window so that the peak drops.', ok: s => s.after < s.before },
    beats: ['Keep everything fixed except a short window of steps, and solve just that stretch exactly. Small windows stay cheap even when the whole graph is far too big for the exact solver.', 'Slide the window along the layer-by-layer order until it covers the peak.'],
    pin: ['Exact window (idea C3)', 'Large-neighbourhood search: once per generation, re-solve k consecutive steps of the best order. The thesis tests whether aiming it at the peak matters.'] },
  { title: 'From the toy to real graphs', view: 'end',
    beats: ['On this recipe you could see every order. A real network has millions of done sets, so the exact solver hits its wall and search methods have to walk paths instead.', 'The pilot raced those methods on 936 generated graphs. You can race them yourself, change their settings while they run, and see which ideas survived their own controls.'],
    pin: ['Headroom closed', 'How much of the memory the best production heuristic wastes a method wins back: 0 means no better than the heuristic, 1 means the exact optimum.'] },
];
const html = s => s.split(/(<b>.*?<\/b>)/).map((p, i) => p.startsWith('<b>') ? <b key={i}>{p.slice(3, -4)}</b> : p);

function Story({ T }) {
  const [i0, setI] = usePersist('story-frame', 0), i = Math.min(FRAMES.length - 1, Math.max(0, Number(i0) || 0)), F = FRAMES[i];
  const [state, setState] = useState({}), [solved, setSolved] = useState(() => new Set()), [seen, setSeen] = useState(() => new Set([0]));
  const ok = F.task ? F.task.ok(state, T) : false;
  useEffect(() => { if (ok) setSolved(s => new Set(s).add(i)); }, [ok, i]);
  useEffect(() => { setSeen(s => new Set(s).add(i)); }, [i]);  // the board of the new step reports its own state
  useEffect(() => {
    const f = e => { if (typing(e) || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === 'ArrowRight') { e.preventDefault(); setI(Math.min(FRAMES.length - 1, i + 1)); } if (e.key === 'ArrowLeft') { e.preventDefault(); setI(Math.max(0, i - 1)); } };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [i]);
  const g = T.g, init = F.init ? { ...F.init, id: 'story', order: F.init.order !== undefined ? (F.init.order ? ids(g, F.init.order) : []) : undefined } : { id: 'story' };
  const tasks = FRAMES.map((f, k) => f.task ? k : -1).filter(k => k >= 0);
  return (
    <section aria-labelledby="story-t" aria-roledescription="story">
      <div className="story">
        <div className="beats" aria-live="polite">
          <span className="frame-no">Step {i + 1} of {FRAMES.length}</span>
          <h2 id="story-t">{F.title}</h2>
          {F.beats.map((b, k) => <p key={k}>{html(b)}</p>)}
          {F.view === 'walk' && F.init && F.init.autoplay && <p className="note">Peak of this order: <b className="mono">{simulate(g, ids(g, F.init.order))}</b>{i === 2 ? <> (layer by layer: <b className="mono">{simulate(g, ids(g, 'In A1 B1 C1 A2 B2 C2 Mix'))}</b>)</> : null}.</p>}
          <div className="pin"><Icon name="pin" /><span className="term">{F.pin[0]}</span><span className="def">{F.pin[1]}</span></div>
          {F.task && <div className={'task' + (ok || solved.has(i) ? ' done' : '')} role="status"><Icon name={ok || solved.has(i) ? 'check' : 'flag'} /><span><b>{ok || solved.has(i) ? 'Done. ' : 'Your turn: '}</b>{F.task.text}</span></div>}
          {F.view === 'end' && <div className="card">
            <span className="eyebrow">Your walk through the kitchen</span>
            <span className="bigline">{solved.size} of {tasks.length} tasks solved<small>{solved.size === tasks.length ? 'You found the optimum of 13 by hand, the way the exact solver does, and used both ideas that search methods build on.' : 'Go back to any step marked with a flag to try its task; the dots below show where you have been.'}</small></span>
            <div className="row"><a className="btn primary" href="#lab"><Icon name="play" />Race the searches live</a><a className="btn" href="#overview">See what survived</a></div>
          </div>}
          <div className="storynav">
            <button type="button" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} aria-keyshortcuts="ArrowLeft"><Icon name="left" />Back</button>
            <button type="button" className="primary" onClick={() => setI(Math.min(FRAMES.length - 1, i + 1))} disabled={i === FRAMES.length - 1} aria-keyshortcuts="ArrowRight">Next<Icon name="right" /></button>
            <div className="dots" role="group" aria-label="Steps of the story">{FRAMES.map((f, k) => <button key={k} type="button" className={seen.has(k) ? 'seen' : ''} aria-current={k === i ? 'step' : undefined} aria-label={`Step ${k + 1}: ${f.title}${f.task ? (solved.has(k) ? ', task solved' : ', has a task') : ''}`} onClick={() => setI(k)}>{solved.has(k) ? <Icon name="check" /> : k + 1}</button>)}</div>
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          {F.view === 'recipe' || F.view === 'end' ? <Recipe g={g} /> : <Board key={i} T={T} mode={F.view} init={init} onState={setState} height={400} />}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the view
export default function Kitchen() {
  const T0 = useToy(DEFAULT), [sizes, setSizes] = useState(DEFAULT), T = useToy(sizes), edited = sizes.join() !== DEFAULT.join();
  const [mode, setMode] = useState('walk'), [pick, setPick] = useState(null), [limit, setLimit] = useState(14), [bstate, setBstate] = useState({});
  useEffect(() => { if (bstate.limit !== undefined) setLimit(bstate.limit); }, [bstate.limit]);  // the limit set on the map drives the counts
  const within = countPaths(T.L, limit), selected = mode === 'walk' && bstate.done ? T.orders.findIndex(o => o.join() === (bstate.order || []).join()) : null;
  return (
    <>
      <section className="view-head">
        <span className="eyebrow">Learn · the toy kitchen</span>
        <h1>Why the order of operations decides memory</h1>
        <p className="lede">Nine short steps on a recipe small enough to see whole. Use the arrow keys or the buttons; four steps ask you to try something on the live map.</p>
      </section>
      <Story T={T0} />
      <section aria-labelledby="sand-t">
        <div className="sec-head">
          <span className="eyebrow">Sandbox · change the model</span>
          <h2 id="sand-t">Change the recipe and watch everything follow</h2>
          <p>Make a bowl bigger or smaller and the map, every path, the optimum and all 90 orders update at once. The four tools from the story are all here.</p>
        </div>
        <div className="kitchen">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Recipe g={T.g} sizes={sizes} setSizes={setSizes} />
            <div className="panel">
              <dl className="facts">
                <dt>Legal orders</dt><dd>{T.orders.length}</dd>
                <dt>Lowest peak</dt><dd>{T.opt}</dd>
                <dt>Worst peak</dt><dd>{T.worst}</dd>
                <dt>Within {limit}</dt><dd>{within} order{within === 1 ? '' : 's'}</dd>
              </dl>
              <p className="note">The limit is the one set with "Set a limit" on the map. {edited ? 'You changed the recipe, so these numbers differ from the thesis toy (optimum 13, 3 orders within 14).' : 'These are the thesis numbers, checked against the C++ simulator by the test suite.'}</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <Segmented id="mode" label="What to do on the map" value={mode} onChange={m => { setMode(m); setPick(null); }} options={[['walk', 'Walk an order'], ['limit', 'Set a limit'], ['stitch', 'Stitch two orders'], ['reroute', 'Re-route a stretch']]} />
            <Board key={mode + '|' + (pick ?? '')} T={T} mode={mode} init={{ id: 'sand', limit, order: pick !== null ? T.orders[pick] : undefined }} onState={setBstate} />
          </div>
        </div>
      </section>
      <section className="two" aria-labelledby="all-title">
        <figure>
          <h2 id="all-title" className="h3">All {T.orders.length} orders</h2>
          <DotHist peaks={T.peaks} selected={selected} limit={limit} labelOf={i => T.orders[i].map(v => T.g.name[v]).join(' ')} onPick={i => { setMode('walk'); setPick(i); }} />
          <figcaption>One dot per legal order, stacked by peak. Click a dot to walk that order. {T.peaks.filter(p => p === T.worst).length} orders hit the worst case {T.worst}; {within} stay within {limit}; {T.peaks.filter(p => p === T.opt).length} reach the optimum {T.opt}.</figcaption>
        </figure>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="h3">What each idea of the thesis is on the map</h2>
          <ul>
            <li><b>A limit</b> closes every road above it. A good order exists as long as start and end stay connected. The exact solver does exactly this.</li>
            <li><b>Stitching</b> (PX-peak): where two paths touch the same dot, take the lower stretch of each. The child is always legal and never worse than the better parent.</li>
            <li><b>Re-routing</b> (the exact window): keep two dots fixed and find the lowest route between them.</li>
            <li><b>Precedence</b> decides which roads exist. <b>Linkage</b> is about which roads must be taken together to gain anything: whether running A1 early helps depends on where A2 is.</li>
          </ul>
        </div>
      </section>
      <div className="next"><span className="note">Next:</span><a className="btn" href="#lab"><Icon name="play" />Race the searches on real pilot graphs</a></div>
    </>
  );
}
