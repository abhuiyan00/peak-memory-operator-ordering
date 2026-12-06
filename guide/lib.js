// Shared by the lab (lab/src/data.js) and the Node build: toy graph + memory simulator + map of done sets,
// chart functions (pure: data in, SVG string out) and statistics. No DOM, no dependencies.
(function (root) {
  'use strict';
  const PM = {};

  // ------------------------------------------------------------------ toy graph (the worked example)
  const NAMES = ['In', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Mix'];
  const SIZE = [4, 8, 1, 6, 2, 5, 1, 3];
  const PRED = [[], [0], [1], [0], [3], [0], [5], [2, 4, 6]];
  const N = 8, FULL = (1 << N) - 1;
  const SUCC = PRED.map(() => []);
  PRED.forEach((ps, v) => ps.forEach(u => SUCC[u].push(v)));
  PM.toy = { NAMES, SIZE, PRED, SUCC, N, LIMIT: 14 };
  PM.ids = names => names.map(n => NAMES.indexOf(n));
  PM.names = order => order.map(v => NAMES[v]);

  // memory held between steps for a done set (bitmask): bowls still needed, or the final dish
  function live(mask) {
    let s = 0;
    for (let u = 0; u < N; u++) {
      if (!(mask >> u & 1)) continue;
      if (SUCC[u].length === 0 || SUCC[u].some(w => !(mask >> w & 1))) s += SIZE[u];
    }
    return s;
  }
  const ready = (mask, v) => !(mask >> v & 1) && PRED[v].every(u => mask >> u & 1);
  PM.live = live; PM.ready = ready;
  PM.legal = order => { let m = 0; for (const v of order) { if (!ready(m, v)) return false; m |= 1 << v; } return order.length === N; };
  // bar = bowls already on the counter + the new bowl
  PM.profile = order => { let m = 0; return order.map(v => { const p = live(m) + SIZE[v]; m |= 1 << v; return p; }); };
  PM.peak = order => Math.max(...PM.profile(order));
  PM.prefixes = order => { let m = 0; const out = [0]; for (const v of order) { m |= 1 << v; out.push(m); } return out; };

  PM.allOrders = (() => { let cache; return () => {
    if (cache) return cache;
    cache = [];
    (function rec(order, mask) {
      if (order.length === N) { cache.push(order.slice()); return; }
      for (let v = 0; v < N; v++) if (ready(mask, v)) { order.push(v); rec(order, mask | 1 << v); order.pop(); }
    })([], 0);
    return cache;
  }; })();

  // the map: dots = done sets, roads = steps
  PM.lattice = (() => { let cache; return () => {
    if (cache) return cache;
    const layers = [[0]], seen = new Set([0]), edges = [];
    for (let t = 0; t < N; t++) {
      const next = [];
      for (const m of layers[t]) for (let v = 0; v < N; v++) if (ready(m, v)) {
        const c = m | 1 << v;
        edges.push({ from: m, to: c, op: v, mem: live(m) + SIZE[v] });
        if (!seen.has(c)) { seen.add(c); next.push(c); }
      }
      layers.push(next);
    }
    cache = { layers, edges };
    return cache;
  }; })();
  // number of orders whose every step stays within the limit, and the lowest limit that still connects start to end
  PM.pathsUnder = limit => {
    const { layers, edges } = PM.lattice(), cnt = new Map([[0, 1]]);
    for (let t = 0; t < N; t++) for (const m of layers[t]) for (const e of edges) if (e.from === m && e.mem <= limit) cnt.set(e.to, (cnt.get(e.to) || 0) + (cnt.get(m) || 0));
    return cnt.get(FULL) || 0;
  };
  // stitch two orders where their done sets coincide; the child takes the lower stretch of each
  PM.stitch = (a, b) => {
    const pa = PM.prefixes(a), pb = PM.prefixes(b), fa = PM.profile(a), fb = PM.profile(b);
    const cuts = []; for (let t = 0; t <= N; t++) if (pa[t] === pb[t]) cuts.push(t);
    const child = [], from = [];
    for (let c = 0; c + 1 < cuts.length; c++) {
      const lo = cuts[c], hi = cuts[c + 1];
      const ma = Math.max(...fa.slice(lo, hi)), mb = Math.max(...fb.slice(lo, hi));
      const sa = fa.slice(lo, hi).reduce((x, y) => x + y, 0), sb = fb.slice(lo, hi).reduce((x, y) => x + y, 0);
      const takeA = ma < mb || (ma === mb && sa <= sb);
      child.push(...(takeA ? a : b).slice(lo, hi));
      for (let t = lo; t < hi; t++) from.push(takeA ? 'A' : 'B');
    }
    return { child, cuts, from };
  };
  // re-solve steps [lo, hi) exactly, the done sets at both ends stay fixed (tiny: tries every arrangement)
  PM.resolveWindow = (order, lo, hi) => {
    const win = order.slice(lo, hi); let best = null, bestMax = Infinity, bestSum = Infinity;
    (function perm(rest, acc) {
      if (!rest.length) {
        const cand = order.slice(0, lo).concat(acc, order.slice(hi));
        if (!PM.legal(cand)) return;
        const seg = PM.profile(cand).slice(lo, hi), mx = Math.max(...seg), sm = seg.reduce((x, y) => x + y, 0);
        if (mx < bestMax || (mx === bestMax && sm < bestSum)) { best = cand; bestMax = mx; bestSum = sm; }
        return;
      }
      rest.forEach((v, i) => perm(rest.filter((_, j) => j !== i), acc.concat(v)));
    })(win, []);
    return best;
  };

  // ------------------------------------------------------------------ statistics (unit of analysis: the instance)
  const S = PM.stats = {};
  S.quantile = (v, p) => { const s = v.slice().sort((a, b) => a - b); if (!s.length) return NaN; const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  S.median = v => S.quantile(v, 0.5);
  S.mean = v => v.reduce((a, b) => a + b, 0) / v.length;
  S.normalCdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  // Wilcoxon signed-rank, zeros kept in the ranking and then dropped (Pratt), normal approximation with tie correction
  S.wilcoxon = d => {
    const n = d.length, abs = d.map((x, i) => ({ a: Math.abs(x), i })).sort((x, y) => x.a - y.a), rank = new Array(n);
    let tie = 0;
    for (let i = 0; i < n;) { let j = i; while (j < n && abs[j].a === abs[i].a) j++; const r = (i + j + 1) / 2; for (let k = i; k < j; k++) rank[abs[k].i] = r; if (abs[i].a > 0) tie += (j - i) ** 3 - (j - i); i = j; }
    const n0 = d.filter(x => x === 0).length; let wPlus = 0;
    d.forEach((x, i) => { if (x > 0) wPlus += rank[i]; });
    const mean = (n * (n + 1) - n0 * (n0 + 1)) / 4, varr = (n * (n + 1) * (2 * n + 1) - n0 * (n0 + 1) * (2 * n0 + 1)) / 24 - tie / 48;
    if (varr <= 0) return { p: 1, z: 0 };
    const z = (wPlus - mean) / Math.sqrt(varr);
    return { p: Math.min(1, 2 * (1 - S.normalCdf(Math.abs(z)))), z };
  };
  S.holm = ps => { const idx = ps.map((p, i) => i).sort((a, b) => ps[a] - ps[b]), out = new Array(ps.length); let run = 0;
    idx.forEach((i, k) => { run = Math.max(run, Math.min(1, (ps.length - k) * ps[i])); out[i] = run; }); return out; };
  S.hodgesLehmann = d => { const w = []; for (let i = 0; i < d.length; i++) for (let j = i; j < d.length; j++) w.push((d[i] + d[j]) / 2); return S.median(w); };
  S.a12 = (x, y) => { let s = 0; for (const a of x) for (const b of y) s += a > b ? 1 : a === b ? 0.5 : 0; return s / (x.length * y.length); };
  S.rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // two-level bootstrap of the mean paired difference: resample instances, then seeds inside each instance
  S.bootstrapDiff = (pairs, reps, seed) => {  // pairs: [{a: [per-seed values], b: [...]}] per instance
    const r = S.rng(seed), pick = v => v[Math.floor(r() * v.length)], out = [];
    for (let k = 0; k < reps; k++) {
      let s = 0;
      for (let i = 0; i < pairs.length; i++) { const p = pick(pairs); let a = 0, b = 0; for (let j = 0; j < p.a.length; j++) a += pick(p.a); for (let j = 0; j < p.b.length; j++) b += pick(p.b); s += a / p.a.length - b / p.b.length; }
      out.push(s / pairs.length);
    }
    return [S.quantile(out, 0.025), S.quantile(out, 0.975)];
  };
  S.spearman = (x, y) => { const rk = v => { const o = v.map((a, i) => ({ a, i })).sort((p, q) => p.a - q.a), r = []; for (let i = 0; i < o.length;) { let j = i; while (j < o.length && o[j].a === o[i].a) j++; for (let k = i; k < j; k++) r[o[k].i] = (i + j + 1) / 2; i = j; } return r; };
    const a = rk(x), b = rk(y), ma = S.mean(a), mb = S.mean(b); let sab = 0, sa = 0, sb = 0;
    for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
    return sa && sb ? sab / Math.sqrt(sa * sb) : 0; };

  // ------------------------------------------------------------------ charts
  // Colours are named roles. In the page they resolve to CSS variables (so light / dark swap in one place);
  // for standalone SVG files the build passes literal light-theme values.
  const LIGHT = { surface: '#fcfcfb', ink: '#0b0b0b', ink2: '#52514e', muted: '#8a8984', grid: '#e4e3df', neutral: '#a3a29c',
    s1: '#2a78d6', s2: '#eb6834', s3: '#1baf7a', s4: '#eda100', s5: '#e87ba4', s6: '#008300', s7: '#6250d6', s8: '#e34948',
    q1: '#b7d3f6', q2: '#86b6ef', q3: '#5598e7', q4: '#256abf', q5: '#104281', bad: '#d03b3b', good: '#0ca30c' };
  PM.LIGHT = LIGHT;
  let colour = name => 'var(--' + name + ')';
  PM.useLiteralColours = on => { colour = on ? (name => LIGHT[name]) : (name => 'var(--' + name + ')'); };
  const c = name => colour(name);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f = x => (Math.round(x * 10) / 10).toString();
  const txt = (x, y, s, o = {}) => `<text x="${f(x)}" y="${f(y)}" font-size="${o.size || 12}" text-anchor="${o.anchor || 'start'}" style="fill:${c(o.fill || 'ink2')}"${o.weight ? ` font-weight="${o.weight}"` : ''}>${esc(s)}</text>`;
  const svg = (w, h, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" font-family="Inter, system-ui, sans-serif">${body}</svg>`;
  PM.wrapStandalone = s => s.replace(/(<svg [^>]*>)/, `$1<rect width="100%" height="100%" fill="${LIGHT.surface}"/>`);

  // memory class 1..5 for a road (sequential ramp), or 'bad' above the limit
  const memClass = (mem, limit) => mem > limit ? 'bad' : 'q' + Math.min(5, Math.max(1, Math.ceil((mem - 3) / 4)));

  // Memory bars of one order against the limit.
  PM.chartBars = (order, o = {}) => {
    const prof = PM.profile(order), limit = o.limit ?? PM.toy.LIMIT, W = o.width || 420, H = 190, L = 34, B = 34, T = 16, ymax = 24;
    const bw = (W - L - 10) / N, y = v => T + (H - T - B) * (1 - v / ymax), peak = Math.max(...prof);
    let s = '';
    for (const t of [0, 8, 16, 24]) s += `<line x1="${L}" x2="${W - 6}" y1="${f(y(t))}" y2="${f(y(t))}" style="stroke:${c('grid')}"/>` + txt(L - 6, y(t) + 4, t, { anchor: 'end', size: 11, fill: 'muted' });
    prof.forEach((p, t) => {
      const x = L + t * bw + 2, over = p > limit, hl = o.highlight && o.highlight[t];
      s += `<rect x="${f(x)}" y="${f(y(p))}" width="${f(bw - 4)}" height="${f(y(0) - y(p))}" rx="3" style="fill:${c(over ? 'bad' : hl === 'B' ? 's2' : hl === 'W' ? 's5' : 's1')}"${o.clickable ? ` data-bar="${t}" class="hit"` : ''}><title>${esc(NAMES[order[t]])}: ${p} on the counter</title></rect>`;
      s += txt(x + (bw - 4) / 2, y(p) - 4, p, { anchor: 'middle', size: 11, fill: p === peak ? 'ink' : 'ink2', weight: p === peak ? 700 : 400 });
      s += txt(x + (bw - 4) / 2, H - B + 15, NAMES[order[t]], { anchor: 'middle', size: 11 });
    });
    s += `<line x1="${L}" x2="${W - 6}" y1="${f(y(limit))}" y2="${f(y(limit))}" stroke-dasharray="5 4" style="stroke:${c('bad')}" stroke-width="1.5"/>` + txt(W - 8, y(limit) - 5, 'limit ' + limit, { anchor: 'end', size: 11, fill: 'bad' });
    if (o.caption) s += txt(L, H - 4, o.caption, { size: 11, fill: 'muted' });
    return svg(W, H, s, `Memory per step for order ${PM.names(order).join(' ')}; peak ${peak}`);
  };

  // The toy graph: steps and the bowls they make.
  PM.chartDag = () => {
    const pos = { In: [50, 110], A1: [170, 40], A2: [290, 40], B1: [170, 110], B2: [290, 110], C1: [170, 180], C2: [290, 180], Mix: [410, 110] };
    let s = `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" style="fill:${c('muted')}"/></marker></defs>`;
    PRED.forEach((ps, v) => ps.forEach(u => { const [x1, y1] = pos[NAMES[u]], [x2, y2] = pos[NAMES[v]], dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
      s += `<line x1="${f(x1 + dx / d * 30)}" y1="${f(y1 + dy / d * 30)}" x2="${f(x2 - dx / d * 32)}" y2="${f(y2 - dy / d * 32)}" style="stroke:${c('muted')}" stroke-width="1.5" marker-end="url(#arr)"/>`; }));
    NAMES.forEach((n, v) => { const [x, y] = pos[n], r = 14 + SIZE[v] * 1.6;
      s += `<circle cx="${x}" cy="${y}" r="${f(r)}" style="fill:${c('surface')};stroke:${c('s1')}" stroke-width="2"><title>${n} makes a bowl of size ${SIZE[v]}</title></circle>` + txt(x, y - 1, n, { anchor: 'middle', size: 12, fill: 'ink', weight: 600 }) + txt(x, y + 12, SIZE[v], { anchor: 'middle', size: 10, fill: 'ink2' }); });
    return svg(460, 220, s, 'Toy graph: In feeds three branches A, B, C, which feed Mix; circle size shows bowl size');
  };

  // The map. st: {path: order (possibly partial), pathB, limit, shared: [masks], window: [lo, hi], childFrom}
  PM.chartMap = (st = {}) => {
    const { layers, edges } = PM.lattice(), W = 760, H = 330, L = 30, R = 30, T = 22, B = 30;
    const x = t => L + (W - L - R) * t / N, pos = new Map();
    layers.forEach((ms, t) => { const sorted = ms.slice().sort((a, b) => key(a) < key(b) ? -1 : 1);
      sorted.forEach((m, i) => pos.set(m, [x(t), T + (H - T - B) * (sorted.length === 1 ? 0.5 : i / (sorted.length - 1))])); });
    function key(m) { return [[1, 2], [3, 4], [5, 6]].map(br => br.filter(v => m >> v & 1).length).join(''); }
    const limit = st.limit ?? Infinity, onPath = p => { const set = new Set(); if (p) { const pre = PM.prefixes(p); for (let t = 0; t + 1 < pre.length; t++) set.add(pre[t] + '>' + pre[t + 1]); } return set; };
    const pa = onPath(st.path), pb = onPath(st.pathB), pc = onPath(st.child);
    let s = '', top = '';
    for (const e of edges) {
      const [x1, y1] = pos.get(e.from), [x2, y2] = pos.get(e.to), k = e.from + '>' + e.to, closed = e.mem > limit;
      const cls = memClass(e.mem, limit), title = `<title>${NAMES[e.op]}: ${e.mem} on the counter${closed ? ' (over the limit)' : ''}</title>`;
      s += `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" style="stroke:${c(closed ? 'grid' : cls)}" stroke-width="${closed ? 1 : 1.6}"${closed ? ' stroke-dasharray="2 4"' : ''} opacity="${st.path || st.pathB ? 0.45 : 0.9}">${title}</line>`;
      const hl = pc.has(k) ? ['good', 6] : pa.has(k) ? ['s1', 4.5] : pb.has(k) ? ['s2', 4.5] : null;
      if (hl) top += `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" style="stroke:${c(e.mem > (st.limit ?? Infinity) ? 'bad' : hl[0])}" stroke-width="${hl[1]}" stroke-linecap="round" opacity="${pc.has(k) && (pa.has(k) || pb.has(k)) ? 0.95 : 0.9}">${title}</line>`
        + (pa.has(k) || pc.has(k) ? txt((x1 + x2) / 2, (y1 + y2) / 2 - 6, e.mem, { anchor: 'middle', size: 11, fill: 'ink', weight: 600 }) : '');
    }
    s += top;
    const curMask = st.path && st.path.length < N ? PM.prefixes(st.path)[st.path.length] : null;
    for (const [m, [px, py]] of pos) {
      const shared = st.shared && st.shared.includes(m), cur = m === curMask;
      const next = curMask !== null && edges.find(e => e.from === curMask && e.to === m);
      const done = NAMES.filter((_, v) => m >> v & 1).join(' ') || 'nothing done';
      s += `<circle cx="${f(px)}" cy="${f(py)}" r="${shared ? 8 : cur ? 7 : next ? 6.5 : 4.5}" style="fill:${c(shared ? 's4' : cur ? 'ink' : 'surface')};stroke:${c(next ? 's1' : 'ink2')}" stroke-width="${next ? 2.5 : 1.5}"${next ? ` data-op="${next.op}" class="hit"` : ''}><title>${esc(done)} - ${live(m)} resting on the counter${next ? ' - click to run ' + NAMES[next.op] : ''}</title></circle>`;
      if (next) s += txt(px + 9, py + 4, NAMES[next.op], { size: 11, fill: 'ink', weight: 600 });
    }
    for (let t = 0; t <= N; t++) s += txt(x(t), H - 8, t, { anchor: 'middle', size: 11, fill: 'muted' });
    s += txt(L - 8, 12, 'steps done →', { size: 11, fill: 'muted' });
    return svg(W, H, s, 'Map of done sets for the toy graph: 29 dots, 56 roads; an order is a path from left to right');
  };

  // One dot per legal order, stacked by peak.
  PM.chartHist = (o = {}) => {
    const orders = PM.allOrders(), peaks = orders.map(PM.peak), W = o.width || 420, H = 210, L = 12, B = 30, cols = {}, lo = 13, hi = 23;
    const x = p => L + (W - 2 * L) * (p - lo + 0.5) / (hi - lo + 1), r = 3.1;
    let s = '';
    orders.forEach((ord, i) => { const p = peaks[i], k = cols[p] = (cols[p] || 0) + 1, per = 6, cx = x(p) + ((k - 1) % per - (per - 1) / 2) * (2 * r + 1), cy = H - B - 6 - Math.floor((k - 1) / per) * (2 * r + 1.5);
      const sel = o.selected && o.selected.join() === ord.join();
      s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${sel ? 5 : r}" style="fill:${c(p > PM.toy.LIMIT ? 'neutral' : 's1')};stroke:${c(sel ? 'ink' : 'surface')}" stroke-width="${sel ? 2 : 0.5}" data-order="${i}" class="hit"><title>${PM.names(ord).join(' ')} - peak ${p}</title></circle>`; });
    for (let p = lo; p <= hi; p++) s += txt(x(p), H - B + 14, p, { anchor: 'middle', size: 11, fill: cols[p] ? 'ink2' : 'muted' }) + (cols[p] ? txt(x(p), H - B + 27, '×' + cols[p], { anchor: 'middle', size: 10, fill: 'muted' }) : '');
    const lx = (x(14) + x(15)) / 2;
    s += `<line x1="${f(lx)}" x2="${f(lx)}" y1="14" y2="${H - B}" stroke-dasharray="5 4" style="stroke:${c('bad')}" stroke-width="1.5"/>` + txt(lx + 5, 22, 'limit 14', { size: 11, fill: 'bad' });
    return svg(W, H, s, 'All 90 legal orders of the toy graph by peak memory; only 3 fit under the limit of 14');
  };

  // Rows with a dot (median) and an interval; optional vertical reference band. rows: [{label, v, lo, hi, colour, note, sub}]
  PM.chartRows = (rows, o = {}) => {
    const W = o.width || 640, rh = 24, L = o.labelWidth || 190, R = 70, T = 26, H = T + rows.length * rh + 30;
    const xmin = o.xmin ?? 0, xmax = o.xmax ?? 1, x = v => L + (W - L - R) * (Math.min(xmax, Math.max(xmin, v)) - xmin) / (xmax - xmin);
    let s = '';
    for (const t of o.ticks || [0, 0.25, 0.5, 0.75, 1]) s += `<line x1="${f(x(t))}" x2="${f(x(t))}" y1="${T - 6}" y2="${H - 26}" style="stroke:${c('grid')}"/>` + txt(x(t), H - 12, o.fmt ? o.fmt(t) : t, { anchor: 'middle', size: 11, fill: 'muted' });
    if (o.band) s += `<rect x="${f(x(o.band[0]))}" y="${T - 6}" width="${f(Math.max(2, x(o.band[1]) - x(o.band[0])))}" height="${H - 20 - T}" style="fill:${c('neutral')}" opacity="0.22"><title>${esc(o.bandLabel || '')}</title></rect>` + (x(o.band[1]) > W - R - 70 ? txt(x(o.band[0]) - 4, T + 2, o.bandLabel || '', { size: 10, fill: 'muted', anchor: 'end' }) : txt(x(o.band[1]) + 4, T + 2, o.bandLabel || '', { size: 10, fill: 'muted' }));
    rows.forEach((r, i) => {
      const y = T + i * rh + rh / 2;
      if (r.sep) s += `<line x1="8" x2="${W - 8}" y1="${f(y - rh / 2)}" y2="${f(y - rh / 2)}" style="stroke:${c('grid')}"/>`;
      s += txt(L - 10, y + 4, r.label, { anchor: 'end', size: 12, fill: r.strong ? 'ink' : 'ink2', weight: r.strong ? 600 : 400 });
      if (r.v == null || isNaN(r.v)) { s += txt(x(xmin) + 4, y + 4, 'no data', { size: 11, fill: 'muted' }); return; }
      s += `<line x1="${f(x(r.lo))}" x2="${f(x(r.hi))}" y1="${f(y)}" y2="${f(y)}" style="stroke:${c(r.colour || 'neutral')}" stroke-width="2" stroke-linecap="round"/>`;
      s += `<circle cx="${f(x(r.v))}" cy="${f(y)}" r="5" style="fill:${c(r.colour || 'neutral')};stroke:${c('surface')}" stroke-width="2"><title>${esc(r.label)}: ${r.v.toFixed(2)} (${r.lo.toFixed(2)} to ${r.hi.toFixed(2)})${r.note ? ' - ' + esc(r.note) : ''}</title></circle>`;
      s += txt(W - R + 8, y + 4, (o.fmt ? o.fmt(r.v) : r.v.toFixed(2)) + (r.flag ? ' ⚑' : ''), { size: 11, fill: 'ink' });
    });
    s += txt(8, 12, o.xlabel || '', { size: 11, fill: 'muted' });
    return svg(W, H, s, o.label || 'Method comparison');
  };

  // Lines with direct labels at the right end. series: [{label, colour, dash, pts: [[x, y]]}]
  PM.chartLines = (series, o = {}) => {
    // labelStart: put the series labels at the start of the lines (use it when the lines converge at the end)
    const W = o.width || 640, H = o.height || 300, L = o.labelStart ? 200 : 46, R = o.labelStart ? 52 : 190, T = 22, B = 36;
    const xs = series.flatMap(sr => sr.pts.map(p => p[0])), ys = series.flatMap(sr => sr.pts.map(p => p[1]));
    const xmin = o.xmin ?? Math.min(...xs), xmax = o.xmax ?? Math.max(...xs), ymin = o.ymin ?? Math.min(0, ...ys), ymax = o.ymax ?? Math.max(...ys);
    const tx = v => o.xlog ? Math.log10(v) : v, x = v => L + (W - L - R) * (tx(v) - tx(xmin)) / (tx(xmax) - tx(xmin) || 1), y = v => T + (H - T - B) * (1 - (v - ymin) / (ymax - ymin || 1));
    let s = '';
    for (const t of o.yticks || [ymin, (ymin + ymax) / 2, ymax]) s += `<line x1="${L}" x2="${W - R}" y1="${f(y(t))}" y2="${f(y(t))}" style="stroke:${c('grid')}"/>` + (o.labelStart ? txt(W - R + 6, y(t) + 4, o.yfmt ? o.yfmt(t) : f(t), { size: 11, fill: 'muted' }) : txt(L - 6, y(t) + 4, o.yfmt ? o.yfmt(t) : f(t), { anchor: 'end', size: 11, fill: 'muted' }));
    for (const t of o.xticks || [xmin, xmax]) s += txt(x(t), H - B + 15, o.xfmt ? o.xfmt(t) : t, { anchor: 'middle', size: 11, fill: 'muted' });
    const ends = series.map(sr => ({ sr, y: y(sr.pts[o.labelStart ? 0 : sr.pts.length - 1][1]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;  // keep labels apart
    const over = ends.length ? ends[ends.length - 1].y - (H - B) : 0;
    if (over > 0) for (const e of ends) e.y -= over;  // and inside the plot
    for (const sr of series) {
      s += `<polyline points="${sr.pts.map(p => f(x(p[0])) + ',' + f(y(p[1]))).join(' ')}" fill="none" style="stroke:${c(sr.colour || 'neutral')}" stroke-width="2"${sr.dash ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round"><title>${esc(sr.label)}</title></polyline>`;
      if (sr.marker) for (const p of sr.pts) s += `<circle cx="${f(x(p[0]))}" cy="${f(y(p[1]))}" r="4" style="fill:${c(sr.colour || 'neutral')};stroke:${c('surface')}" stroke-width="1.5"><title>${esc(sr.label)}: ${o.yfmt ? o.yfmt(p[1]) : f(p[1])}</title></circle>`;
    }
    for (const e of ends) s += o.labelStart
      ? txt(L - 12, e.y + 4, e.sr.label, { size: 11, fill: 'ink', anchor: 'end' }) + `<line x1="${L - 9}" x2="${L - 3}" y1="${f(e.y)}" y2="${f(e.y)}" style="stroke:${c(e.sr.colour || 'neutral')}" stroke-width="2"/>`
      : txt(W - R + 8, e.y + 4, e.sr.label, { size: 11, fill: 'ink' }) + `<line x1="${W - R + 1}" x2="${W - R + 6}" y1="${f(e.y)}" y2="${f(e.y)}" style="stroke:${c(e.sr.colour || 'neutral')}" stroke-width="2"/>`;
    s += txt(L, H - 6, o.xlabel || '', { size: 11, fill: 'muted' }) + txt(8, 12, o.ylabel || '', { size: 11, fill: 'muted' });
    return svg(W, H, s, o.label || 'Line chart');
  };

  // 100 % bars in three parts. rows: [{label, parts: [better, equal, worse], right}]
  PM.chartShares = (rows, o = {}) => {
    const W = o.width || 640, rh = 26, L = o.labelWidth || 230, R = 16, T = 30, H = T + rows.length * rh + 8, cols = ['s3', 'neutral', 's2'], names = o.names || ['better', 'equal', 'worse'];
    let s = '', lx = L;
    names.forEach((n, i) => { s += `<rect x="${lx}" y="6" width="10" height="10" rx="2" style="fill:${c(cols[i])}"/>` + txt(lx + 14, 15, n, { size: 11 }); lx += 26 + n.length * 6.5; });
    rows.forEach((r, i) => {
      const y = T + i * rh, tot = r.parts.reduce((a, b) => a + b, 0) || 1; let x0 = L;
      if (r.sep) s += `<line x1="8" x2="${W - 8}" y1="${y - 2}" y2="${y - 2}" style="stroke:${c('grid')}"/>`;
      s += txt(L - 10, y + 14, r.label, { anchor: 'end', size: 12 });
      r.parts.forEach((p, k) => { const w = (W - L - R) * p / tot;
        if (w > 0.5) s += `<rect x="${f(x0 + 1)}" y="${y + 2}" width="${f(Math.max(0.5, w - 2))}" height="16" rx="3" style="fill:${c(cols[k])}"><title>${names[k]}: ${(100 * p / tot).toFixed(1)} %</title></rect>`;
        if (w > 34) s += txt(x0 + w / 2, y + 14, Math.round(100 * p / tot) + '%', { anchor: 'middle', size: 10, fill: 'surface', weight: 600 });
        x0 += w; });
    });
    return svg(W, H, s, o.label || 'Shares');
  };

  // Square matrix as a heat map (sequential, one hue). m: n x n values in [0, 1].
  PM.chartHeat = (m, labels, o = {}) => {
    const n = labels.length, cell = o.cell || 26, L = 38, T = 30, W = L + n * cell + 8, H = T + n * cell + 8; let s = '';
    labels.forEach((l, i) => { s += txt(L - 5, T + i * cell + cell / 2 + 4, l, { anchor: 'end', size: 10 }) + txt(L + i * cell + cell / 2, T - 6, l, { anchor: 'middle', size: 10 }); });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = i === j ? null : m[i][j];
      s += `<rect x="${L + j * cell + 1}" y="${T + i * cell + 1}" width="${cell - 2}" height="${cell - 2}" rx="3" style="fill:${c(v === null ? 'grid' : v <= 0.001 ? 'grid' : 'q' + Math.min(5, 1 + Math.floor(v * 5)))}" opacity="${v === null ? 0.4 : 1}"><title>${labels[i]} - ${labels[j]}: ${v === null ? '-' : v.toFixed(2)}</title></rect>`; }
    s += txt(L, 12, o.title || '', { size: 11, fill: 'ink', weight: 600 });
    return svg(W, H, s, o.title || 'Matrix');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PM; else root.PM = PM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
