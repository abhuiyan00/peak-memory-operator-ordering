// The three 3D scenes. Geometry carries meaning in each:
//   Cube     the toy's 29 done sets ARE a 3 x 3 x 3 grid (progress on branches A, B, C) plus start and end.
//   Terrain  any graph's done sets: x = steps done, height = memory; a road is an arch as high as its step memory,
//            so an order's peak is its highest arch and the limit is a ceiling you can lower.
//   Graph    the network itself, layered by depth; playback lights up the tensors held in memory at each step.
// Labels are plain DOM in one overlay per stage, projected every frame (no nested React roots).
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useTokens, useReducedMotion, coarsePointer } from './ui.jsx';
import { depths } from './core/graph.js';

export const webgl = (() => { let v; return () => { if (v === undefined) { try { const cv = document.createElement('canvas'); v = !!(cv.getContext('webgl2') || cv.getContext('webgl')); } catch { v = false; } } return v; }; })();

// ---------------------------------------------------------------- labels: scenes publish {id, p, text, cls, tip}; the stage draws them
const LabelCtx = createContext(null);
export function useStageLabels(owner, list) {
  const api = useContext(LabelCtx), key = JSON.stringify(list);
  useEffect(() => { if (api) api.set(owner, list); }, [api, key]);
  useEffect(() => () => { if (api) api.set(owner, []); }, [api]);
}
function Projector({ labels, nodes }) {
  const camera = useThree(s => s.camera), size = useThree(s => s.size), invalidate = useThree(s => s.invalidate), v = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => { invalidate(); }, [labels]);
  useFrame(() => {
    for (const l of labels) {
      const el = nodes.current.get(l.id);
      if (!el) continue;
      v.set(l.p[0], l.p[1], l.p[2]).project(camera);
      const x = (v.x + 1) / 2 * size.width, y = (1 - v.y) / 2 * size.height;
      el.style.transform = l.tip ? `translate(${Math.round(x + 14)}px, ${Math.round(y)}px) translateY(-100%)` : `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(${l.end ? '-100%' : '-50%'}, -50%)`;
      el.style.visibility = v.z < 1 ? 'visible' : 'hidden';
    }
  });
  return null;
}

function Controls({ ctl, minDistance, maxDistance, target }) {
  const ref = useRef();
  useEffect(() => {
    if (ctl) ctl.current = ref.current;
    const el = ref.current && ref.current.domElement;
    if (el && coarsePointer()) el.style.touchAction = 'pan-y';  // a vertical swipe still scrolls the page on phones
  });
  // wheel zoom off: a plain scroll over the stage scrolls the page; Ctrl + scroll and the buttons zoom
  return <OrbitControls ref={ref} makeDefault enableDamping dampingFactor={0.12} enablePan={false} enableZoom={false} minDistance={minDistance} maxDistance={maxDistance} target={target} />;
}

export function Stage({ height = 440, camera, target = [0, 0, 0], label, children, corner, minDistance = 3, maxDistance = 40 }) {
  const ctl = useRef(null), wrap = useRef(null), nodes = useRef(new Map()), [byOwner, setByOwner] = useState({});
  const api = useMemo(() => ({ set: (owner, list) => setByOwner(prev => (prev[owner] || []).length === 0 && list.length === 0 ? prev : { ...prev, [owner]: list }) }), []);
  const labels = useMemo(() => Object.values(byOwner).flat(), [byOwner]);
  const zoom = f => {
    const c = ctl.current;
    if (!c) return;
    const cam = c.object, d = cam.position.clone().sub(c.target), len = Math.min(maxDistance, Math.max(minDistance, d.length() * f));
    cam.position.copy(c.target).add(d.setLength(len));
    c.update();
  };
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const h = e => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004)); };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);
  if (!webgl()) return <div className="stage stage-fallback">This 3D view needs WebGL, which is turned off in this browser. The charts and tables on this page show the same numbers.</div>;
  return (
    <div className="stage" style={{ height }} ref={wrap}>
      <LabelCtx.Provider value={api}>
        <Canvas frameloop="demand" dpr={[1, 2]} camera={camera} gl={{ antialias: true, alpha: true }} aria-label={label} role="img">
          <ambientLight intensity={0.85} />
          <directionalLight position={[6, 10, 8]} intensity={1.25} />
          <directionalLight position={[-7, -3, -6]} intensity={0.35} />
          <Controls ctl={ctl} minDistance={minDistance} maxDistance={maxDistance} target={target} />
          <Projector labels={labels} nodes={nodes} />
          {children}
        </Canvas>
      </LabelCtx.Provider>
      <div className="labels" aria-hidden="true">
        {labels.map(l => <div key={l.id} className={l.cls || 'stage-label'} style={{ visibility: 'hidden' }} ref={el => { if (el) nodes.current.set(l.id, el); else nodes.current.delete(l.id); }}>{l.text}</div>)}
      </div>
      <div className="hint">{coarsePointer() ? 'Swipe sideways to turn the view.' : 'Drag to turn the view. Ctrl + scroll to zoom.'}</div>
      <div className="corner">
        {corner}
        <button type="button" aria-label="Zoom in" onClick={() => zoom(0.8)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(1.25)}>−</button>
        <button type="button" onClick={() => ctl.current && ctl.current.reset()}>Reset view</button>
      </div>
    </div>
  );
}

// A rod between two points (lit, so the scene reads as 3D).
function Rod({ a, b, r, color, opacity = 1, glow = 0, onOver, onOut, onClick }) {
  const g = useMemo(() => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    return { pos: A.clone().add(B).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
  }, [a[0], a[1], a[2], b[0], b[1], b[2]]);
  return (
    <mesh position={g.pos} quaternion={g.quat} onPointerOver={onOver} onPointerOut={onOut} onClick={onClick}>
      <cylinderGeometry args={[r, r, g.len, 12, 1]} />
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} emissive={color} emissiveIntensity={glow} roughness={0.45} metalness={0.05} depthWrite={opacity >= 1} />
    </mesh>
  );
}
const memClass = (mem, lo, hi) => 'q' + Math.min(5, Math.max(1, 1 + Math.floor(5 * (mem - lo) / Math.max(1, hi - lo + 1))));

// A token that travels along a list of points; restarts when `runKey` changes.
function Token({ points, color, runKey, speed = 3.2, onStep }) {
  const ref = useRef(), st = useRef({ u: 0, last: -1 }), invalidate = useThree(s => s.invalidate), reduced = useReducedMotion(), pts = useRef(points);
  pts.current = points;
  useEffect(() => { st.current = { u: reduced ? points.length - 1 : 0, last: -1 }; invalidate(); }, [runKey, points.length]);
  useFrame((state, delta) => {
    const P = pts.current;
    if (!ref.current || P.length < 2) return;
    const s = st.current, end = P.length - 1;
    if (s.u < end) { s.u = Math.min(end, s.u + Math.min(0.05, delta) * speed); state.invalidate(); }
    const i = Math.min(end - 1, Math.floor(s.u)), f = s.u - i, A = P[i], B = P[i + 1];
    ref.current.position.set(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f);
    const step = Math.floor(s.u);
    if (onStep && step !== s.last) { s.last = step; onStep(step); }
  });
  return <mesh ref={ref}><sphereGeometry args={[0.16, 24, 16]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} roughness={0.3} /></mesh>;
}

// ---------------------------------------------------------------- the toy cube
const SP = 1.25;
export function cubePos(m) {  // bits: In 0, A1 1, A2 2, B1 3, B2 4, C1 5, C2 6, Mix 7
  const bit = i => (m[0] >>> i) & 1;
  if (!bit(0)) return [-1.85 * SP, -1.85 * SP, -1.85 * SP];
  if (bit(7)) return [1.85 * SP, 1.85 * SP, 1.85 * SP];
  return [(bit(1) + bit(2) - 1) * SP, (bit(3) + bit(4) - 1) * SP, (bit(5) + bit(6) - 1) * SP];
}
const mid = (a, b, dy = 0) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + dy, (a[2] + b[2]) / 2];
// props: g, L, paths [{nodes, colour}], limit, feas {node, edge}, shared Set, current, next Map(node -> op), onNode,
//        token {nodes, colour, runKey}, showMem (label the first path's roads), onTokenStep
export function Cube({ g, L, paths = [], limit = null, feas, shared, current = null, next, onNode, token, showMem = true, onTokenStep }) {
  const tok = useTokens(), [hover, setHover] = useState(null);
  const pos = useMemo(() => L.nodes.map(nd => cubePos(nd.m)), [L]);
  const mems = L.edges.map(e => e.mem), lo = Math.min(...mems), hi = Math.max(...mems);
  const first = paths[0] ? new Set(paths[0].nodes.slice(0, -1).map((a, i) => a + '>' + paths[0].nodes[i + 1])) : null;
  const names = m => g.name.filter((_, v) => (m[0] >>> v) & 1);
  const labels = [
    { id: 'start', p: cubePos([0]).map(v => v - 0.45), text: 'nothing done', cls: 'stage-label soft' },
    { id: 'end', p: cubePos([255]).map(v => v + 0.45), text: 'dish ready', cls: 'stage-label soft' },
    { id: 'ax-a', p: [0, -SP - 0.55, -SP - 0.55], text: 'branch A →', cls: 'stage-label soft' },
    { id: 'ax-b', p: [-SP - 0.6, 0, -SP - 0.55], text: 'branch B ↑', cls: 'stage-label soft' },
    { id: 'ax-c', p: [-SP - 0.6, -SP - 0.55, 0], text: 'branch C ↗', cls: 'stage-label soft' },
    ...(showMem && first ? L.edges.filter(e => first.has(e.from + '>' + e.to)).map(e => ({ id: 'm' + e.from + '-' + e.to, p: mid(pos[e.from], pos[e.to], 0.22), text: String(e.mem) })) : []),
    ...(next ? [...next.entries()].map(([i, op]) => ({ id: 'n' + i, p: [pos[i][0] + 0.32, pos[i][1] + 0.2, pos[i][2]], text: g.name[op] })) : []),
    ...(hover ? [{ id: 'tip', p: hover.p, text: hover.text, cls: 'stage-tip', tip: true }] : []),
  ];
  useStageLabels('cube', labels);
  return (
    <group onPointerMissed={() => setHover(null)}>
      {L.edges.map((e, k) => {
        const closed = limit !== null && e.mem > limit, off = feas && !closed && !feas.edge(e), t = (e.mem - lo) / Math.max(1, hi - lo);
        return <Rod key={k} a={pos[e.from]} b={pos[e.to]} r={closed ? 0.012 : 0.016 + 0.03 * t} color={closed ? tok.grid : off ? tok.neutral : tok[memClass(e.mem, lo, hi)]} opacity={closed ? 0.5 : off ? 0.55 : paths.length ? 0.6 : 0.95}
          onOver={ev => { ev.stopPropagation(); setHover({ p: mid(pos[e.from], pos[e.to]), text: `${g.name[e.op]} runs: ${e.mem} on the counter${closed ? ' (above the limit)' : ''}` }); }} onOut={() => setHover(null)} />;
      })}
      {paths.map((p, j) => p.nodes.slice(0, -1).map((a, i) => <Rod key={j + '-' + i} a={pos[a]} b={pos[p.nodes[i + 1]]} r={0.075 - j * 0.016} color={tok[p.colour]} opacity={j ? 0.92 : 1} glow={0.25} />))}
      {L.nodes.map((nd, i) => {
        const isNext = next && next.has(i), isShared = shared && shared.has(i), isCur = i === current, dim = feas && !feas.node(i);
        const col = isShared ? tok.s4 : isCur ? tok.ink : isNext ? tok.s1 : dim ? tok.grid : tok.ink2, r = isShared ? 0.17 : isCur ? 0.15 : isNext ? 0.13 : 0.085;
        return (
          <group key={i} position={pos[i]}>
            <mesh onPointerOver={ev => { ev.stopPropagation(); setHover({ p: pos[i], text: `${names(nd.m).join(' ') || 'nothing done'}: ${nd.live} resting on the counter${isNext ? `, click to run ${g.name[next.get(i)]}` : ''}` }); }} onPointerOut={() => setHover(null)}
              onClick={isNext && onNode ? ev => { ev.stopPropagation(); setHover(null); onNode(i); } : undefined}>
              <sphereGeometry args={[isNext ? 0.26 : r, 20, 14]} />
              <meshStandardMaterial color={col} transparent={!!isNext} opacity={isNext ? 0 : 1} depthWrite={!isNext} />
            </mesh>
            {isNext && <mesh><sphereGeometry args={[r, 20, 14]} /><meshStandardMaterial color={col} emissive={col} emissiveIntensity={0.4} /></mesh>}
            {isNext && <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.22, 0.025, 10, 32]} /><meshStandardMaterial color={tok.s1} /></mesh>}
          </group>
        );
      })}
      {token && token.nodes && token.nodes.length > 1 && <Token points={token.nodes.map(i => pos[i])} color={tok[token.colour || 's4']} runKey={token.runKey} onStep={onTokenStep} />}
    </group>
  );
}

// ---------------------------------------------------------------- terrain of done sets (any graph)
export function terrainLayout(g, L) {
  const n = g.n, dx = 11 / n, maxMem = Math.max(1, ...L.edges.map(e => e.mem)), hy = 4.2 / maxMem, pos = new Array(L.nodes.length);
  const meanId = nd => { let s = 0, k = 0; for (let v = 0; v < n; v++) if ((nd.m[v >> 5] >>> (v & 31)) & 1) { s += v; k++; } return k ? s / k : 0; };
  for (const layer of L.layers) {
    const ord = layer.slice().sort((a, b) => meanId(L.nodes[a]) - meanId(L.nodes[b])), len = ord.length, dz = Math.min(0.42, 7 / Math.max(1, len));
    ord.forEach((ni, r) => { const nd = L.nodes[ni]; pos[ni] = [(nd.t - n / 2) * dx, nd.live * hy, (r - (len - 1) / 2) * dz]; });
  }
  const arch = e => {  // quadratic arch whose top is the step memory
    const A = pos[e.from], B = pos[e.to], top = e.mem * hy, cy = 2 * top - 0.5 * (A[1] + B[1]), C = [(A[0] + B[0]) / 2, cy, (A[2] + B[2]) / 2], pts = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6, u = 1 - t; pts.push([u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1], u * u * A[2] + 2 * u * t * C[2] + t * t * B[2]]); }
    return pts;
  };
  return { pos, arch, hy, dx, maxMem };
}
export function Terrain({ g, L, layout, limit, feas, paths = [], bestTo }) {
  const tok = useTokens(), inst = useRef(), [hover, setHover] = useState(null), invalidate = useThree(s => s.invalidate);
  const { pos, arch, hy } = layout, mems = L.edges.map(e => e.mem), lo = Math.min(...mems), hi = Math.max(...mems);
  const geom = useMemo(() => {
    const vtx = new Float32Array(L.edges.length * 12 * 3);
    L.edges.forEach((e, k) => { const p = arch(e); for (let i = 0; i < 6; i++) { vtx.set(p[i], (k * 12 + i * 2) * 3); vtx.set(p[i + 1], (k * 12 + i * 2 + 1) * 3); } });
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(vtx, 3));
    g2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(L.edges.length * 12 * 3), 3));
    return g2;
  }, [L, layout]);
  useEffect(() => () => geom.dispose(), [geom]);
  useLayoutEffect(() => {
    const col = geom.getAttribute('color'), cc = new THREE.Color();
    L.edges.forEach((e, k) => {
      const closed = limit !== null && e.mem > limit, ok = !feas || feas.edge(e);
      cc.set(closed ? tok.grid : ok ? tok[memClass(e.mem, lo, hi)] : tok.neutral);
      for (let i = 0; i < 12; i++) col.setXYZ(k * 12 + i, cc.r, cc.g, cc.b);
    });
    col.needsUpdate = true;
    const m = inst.current;
    if (m) {
      const o = new THREE.Object3D();
      L.nodes.forEach((nd, i) => {
        o.position.set(...pos[i]); const big = i === L.start || i === L.end; o.scale.setScalar(big ? 2.2 : 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, cc.set(big ? tok.ink : feas && !feas.node(i) ? tok.grid : tok.ink2));
      });
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    invalidate();
  }, [geom, limit, feas, tok]);
  const xs = pos.map(p => p[0]), zs = pos.map(p => p[2]), x0 = Math.min(...xs) - 0.4, x1 = Math.max(...xs) + 0.4, z0 = Math.min(...zs) - 0.5, z1 = Math.max(...zs) + 0.5;
  const pathPts = p => { const pts = []; for (let i = 0; i + 1 < p.nodes.length; i++) { const e = L.edges.find(x => x.from === p.nodes[i] && x.to === p.nodes[i + 1]); if (e) pts.push(...arch(e).slice(i ? 1 : 0)); } return pts; };
  const ly = limit === null ? 0 : limit * hy;
  useStageLabels('terrain', [
    { id: 'start', p: [x0 - 0.2, -0.35, 0], text: 'nothing done', cls: 'stage-label soft' }, { id: 'end', p: [x1 + 0.2, -0.35, 0], text: 'all done', cls: 'stage-label soft' },
    { id: 'x', p: [(x0 + x1) / 2, -0.55, z1 + 0.3], text: 'steps done →', cls: 'stage-label soft' }, { id: 'y', p: [x0 - 0.3, 2.2, z0], text: 'memory ↑', cls: 'stage-label soft' },
    ...(limit !== null ? [{ id: 'lim', p: [x1, ly + 0.25, z0], text: `ceiling ${limit}` }] : []),
    ...(hover ? [{ id: 'tip', p: hover.p, text: hover.text, cls: 'stage-tip', tip: true }] : []),
  ]);
  return (
    <group onPointerMissed={() => setHover(null)}>
      <lineSegments geometry={geom}><lineBasicMaterial vertexColors transparent opacity={paths.length ? 0.32 : 0.7} depthWrite={false} /></lineSegments>
      <instancedMesh ref={inst} args={[undefined, undefined, L.nodes.length]}
        onPointerMove={e => { e.stopPropagation(); const i = e.instanceId; if (i === undefined) return; const nd = L.nodes[i]; setHover({ p: pos[i], text: `${nd.t} of ${g.n} steps done, ${nd.live} resting${bestTo ? `; lowest peak on the way here: ${bestTo[i]}` : ''}` }); }}
        onPointerOut={() => setHover(null)}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshStandardMaterial roughness={0.5} />
      </instancedMesh>
      {paths.map((p, j) => { const pts = pathPts(p); return pts.length > 1 ? <Line key={p.colour} points={pts} color={tok[p.colour]} lineWidth={4.6 - j * 0.9} /> : null; })}
      {limit !== null && <group position={[0, ly, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0, (z0 + z1) / 2]}><planeGeometry args={[x1 - x0, z1 - z0]} /><meshBasicMaterial color={tok.bad} transparent opacity={0.1} side={THREE.DoubleSide} depthWrite={false} /></mesh>
        <Line points={[[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [x0, 0, z0]]} color={tok.bad} lineWidth={1.5} dashed dashSize={0.25} gapSize={0.15} />
      </group>}
    </group>
  );
}

// ---------------------------------------------------------------- the network in 3D, with playback
export function graphLayout(g) {
  const d = depths(g), maxD = Math.max(1, ...d), layers = Array.from({ length: maxD + 1 }, () => []), ang = new Float64Array(g.n), pos = new Array(g.n);
  for (let v = 0; v < g.n; v++) layers[d[v]].push(v);
  const dx = Math.min(0.95, 13 / maxD);
  layers.forEach((ly, k) => {
    if (k > 0) ly.sort((a, b) => bary(a) - bary(b));
    const rad = ly.length === 1 ? 0 : Math.min(2.6, 0.45 + 0.2 * ly.length);
    ly.forEach((v, i) => { ang[v] = ly.length === 1 ? 0 : (2 * Math.PI * i) / ly.length + k * 0.35; pos[v] = [(k - maxD / 2) * dx, rad * Math.sin(ang[v]), rad * Math.cos(ang[v])]; });
  });
  function bary(v) { const ps = g.pred[v]; if (!ps.length) return 0; let sx = 0, sy = 0; for (const u of ps) { sx += Math.cos(ang[u]); sy += Math.sin(ang[u]); } return Math.atan2(sy, sx); }
  const maxS = Math.max(...g.size);
  return { pos, rad: g.size.map(s => 0.06 + 0.2 * Math.sqrt(s / maxS)), span: maxD * dx };
}
// state per op at playhead t (t ops done): 0 not yet run, 1 held in memory, 2 freed, 3 running now
export function opStates(g, order, t) {
  const st = new Uint8Array(g.n), left = g.succ.map(s => s.length);
  for (let i = 0; i < t; i++) { const v = order[i]; st[v] = 1; for (const u of g.pred[v]) if (--left[u] === 0 && g.succ[u].length) st[u] = 2; }
  if (t > 0) st[order[t - 1]] = 3;
  return st;
}
export function GraphScene({ g, layout, order, t, held }) {
  const tok = useTokens(), inst = useRef(), [hover, setHover] = useState(null), invalidate = useThree(s => s.invalidate);
  const st = useMemo(() => opStates(g, order, t), [g, order, t]);
  const edges = useMemo(() => {
    const vtx = [];
    for (let v = 0; v < g.n; v++) for (const u of g.pred[v]) vtx.push(...layout.pos[u], ...layout.pos[v]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3));
    return geo;
  }, [g, layout]);
  useEffect(() => () => edges.dispose(), [edges]);
  useLayoutEffect(() => {
    const m = inst.current;
    if (!m) return;
    const o = new THREE.Object3D(), cc = new THREE.Color();
    for (let v = 0; v < g.n; v++) {
      o.position.set(...layout.pos[v]); o.scale.setScalar(layout.rad[v] * (st[v] === 3 ? 1.35 : 1)); o.updateMatrix(); m.setMatrixAt(v, o.matrix);
      m.setColorAt(v, cc.set(st[v] === 3 ? tok.s4 : st[v] === 1 ? tok.s1 : st[v] === 2 ? tok.grid : tok.neutral));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [st, layout, tok]);
  const cur = t > 0 ? order[t - 1] : null;
  useStageLabels('graph', [
    { id: 'in', p: [-layout.span / 2 - 0.6, -0.4, 0], text: 'input', cls: 'stage-label soft' }, { id: 'out', p: [layout.span / 2 + 0.6, -0.4, 0], text: 'output', cls: 'stage-label soft' },
    ...(cur !== null ? [{ id: 'cur', p: [layout.pos[cur][0], layout.pos[cur][1] + layout.rad[cur] + 0.35, layout.pos[cur][2]], text: `${g.name[cur]} runs, ${held} on the counter` }] : []),
    ...(hover ? [{ id: 'tip', p: hover.p, text: hover.text, cls: 'stage-tip', tip: true }] : []),
  ]);
  return (
    <group onPointerMissed={() => setHover(null)}>
      <lineSegments geometry={edges}><lineBasicMaterial color={tok.line} transparent opacity={0.8} /></lineSegments>
      {cur !== null && g.pred[cur].map(u => <Line key={u + '-' + cur} points={[layout.pos[u], layout.pos[cur]]} color={tok.s4} lineWidth={2.5} />)}
      <instancedMesh ref={inst} args={[undefined, undefined, g.n]}
        onPointerMove={e => { e.stopPropagation(); const v = e.instanceId; if (v === undefined) return; setHover({ p: layout.pos[v], text: `${g.name[v]}: output ${g.size[v]}, ${['not run yet', 'held in memory', 'freed', 'running now'][st[v]]}` }); }}
        onPointerOut={() => setHover(null)}>
        <sphereGeometry args={[1, 22, 16]} />
        <meshStandardMaterial roughness={0.4} metalness={0.05} />
      </instancedMesh>
    </group>
  );
}

// ---------------------------------------------------------------- the exact wall (E1, E8): one tower per family and size
// Height = log10 of the done sets the exact solver visited (median over the 30 test graphs of the cell). The glass
// ceiling is the solver's cap, 500,000 done sets: a tower that reaches it is a cell where the optimum is unknown.
export const WALL_FAMS = ['chain', 'cells1', 'layered', 'cells3', 'pumpkin', 'randwire'];
export const WALL_NS = [24, 50, 100, 200];
// sizes run left to right; families front to back with the widest (randomly wired) at the back, so tall towers hide nothing
const WALL_CAP = 5e5, WY = 0.62, wx = i => (i - 1.5) * 1.9, wz = j => (2.5 - j) * 1.05, wh = s => Math.log10(Math.max(1, s)) * WY;
// cells: D.e1 rows {family, n, states, solved, total}; famLabel(f); focus: Set of "family|n" to emphasise (E8); runKey replays the growth
export function Wall({ cells, famLabel, focus, runKey = 0 }) {
  const tok = useTokens(), reduced = useReducedMotion(), invalidate = useThree(s => s.invalidate), [hover, setHover] = useState(null);
  const towers = useMemo(() => cells.filter(r => WALL_FAMS.includes(r.family) && WALL_NS.includes(r.n)).map(r => {
    const beyond = r.solved < r.total, h = beyond && r.solved === 0 ? wh(WALL_CAP) + 0.55 : wh(r.states);
    return { ...r, key: r.family + '|' + r.n, beyond, h, x: wx(WALL_NS.indexOf(r.n)), z: wz(WALL_FAMS.indexOf(r.family)) };
  }), [cells]);
  const meshes = useRef([]), prog = useRef(reduced ? 1 : 0);
  useEffect(() => { prog.current = reduced ? 1 : 0; invalidate(); }, [runKey, reduced]);
  useFrame((state, delta) => {
    if (prog.current < 1) { prog.current = Math.min(1, prog.current + Math.min(0.05, delta) * 0.8); state.invalidate(); }
    const e = 1 - (1 - prog.current) ** 3;  // ease out
    towers.forEach((t, i) => { const m = meshes.current[i]; if (m) { const h = Math.max(0.001, t.h * e); m.scale.y = h; m.position.y = h / 2; } });
  });
  const cap = wh(WALL_CAP), colourOf = t => t.family === 'chain' ? tok.neutral : t.beyond ? tok.bad : tok.s1;
  // one label over the red towers, not one each: their counts are in the caption, the table and the hover tip
  const red = towers.filter(t => focus ? focus.has(t.key) : t.beyond), mid = k => red.reduce((a, t) => a + t[k], 0) / (red.length || 1);
  const labels = [
    ...WALL_NS.map((n, i) => ({ id: 'n' + n, p: [wx(i), -0.05, wz(0) + 0.95], text: n + ' ops', cls: 'stage-label soft' })),
    ...WALL_FAMS.map((f, j) => ({ id: 'f' + f, p: [wx(0) - 0.55, 0.05, wz(j)], text: famLabel(f), cls: 'stage-label soft', end: true })),
    { id: 'cap', p: [4.5, cap, wz(0)], text: 'cap: 500,000 done sets', cls: 'stage-label' },
    ...(red.length ? [{ id: 'red', p: [mid('x'), cap + 1.0, mid('z')], text: focus ? 'E8 runs here: optimum unknown' : 'optimum unknown', cls: 'stage-label' }] : []),
    ...(hover ? [{ id: 'tip', p: hover.p, text: hover.text, cls: 'stage-tip', tip: true }] : []),
  ];
  useStageLabels('wall', labels);
  return (
    <group onPointerMissed={() => setHover(null)}>
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[9.4, 7.6]} /><meshStandardMaterial color={tok.grid} transparent opacity={0.35} /></mesh>
      {towers.map((t, i) => {
        const dim = focus && !focus.has(t.key);
        return (
          <mesh key={t.key} ref={el => { meshes.current[i] = el; }} position={[t.x, t.h / 2, t.z]} scale={[1, Math.max(0.001, t.h), 1]}
            onPointerOver={ev => { ev.stopPropagation(); setHover({ p: [t.x, Math.min(t.h, cap), t.z], text: `${famLabel(t.family)}, ${t.n} ops: ${Math.round(t.states).toLocaleString('en-US')} done sets (median), ${t.solved} of ${t.total} solved exactly` }); }}
            onPointerOut={() => setHover(null)}>
            <boxGeometry args={[0.62, 1, 0.62]} />
            <meshStandardMaterial color={colourOf(t)} transparent={t.beyond || dim} opacity={dim ? 0.28 : t.beyond ? 0.72 : 1} roughness={0.5} depthWrite={!(t.beyond || dim)} />
          </mesh>
        );
      })}
      <mesh position={[0, cap, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[9, 7.2]} /><meshStandardMaterial color={tok.bad} transparent opacity={0.1} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <Line points={[[-4.5, cap, -3.6], [4.5, cap, -3.6], [4.5, cap, 3.6], [-4.5, cap, 3.6], [-4.5, cap, -3.6]]} color={tok.bad} lineWidth={1.4} dashed dashSize={0.25} gapSize={0.15} />
    </group>
  );
}
