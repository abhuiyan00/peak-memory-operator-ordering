// Debug: live buffers at the peak step for one graph / variant / order. node dump.mjs <graph> <variant> [stock|best]
import { sim, model, fuse, kinds, loadText, bestOrder, VARIANTS } from './memmodel.mjs';
import { pathToFileURL } from 'node:url';
const G = await import(new URL('../../../lab/src/core/graph.js', import.meta.url));
const [spec, vn, ot = 'best'] = process.argv.slice(2);
const real = spec.startsWith('file:'), g0 = real ? loadText(spec.slice(5)) : G.graphFromId(spec), k0 = kinds(g0, real);
const [, ip, cat, fu] = VARIANTS.find(v => v[0] === vn);
let g = g0, k = k0; if (fu === 1) ({ g, k } = fuse(g0, k0)); if (fu === 3) ({ g, k } = fuse(g0, k0, (u, v) => /pool/.test(g0.name[v])));
const M = model(g, k, ip, cat), o = ot === 'stock' ? G.orderStock(g) : bestOrder(M, 2e6, 3000).order, s = sim(M, o);
const t = s.prof.indexOf(s.peak), done = new Set(o.slice(0, t));
console.log(`peak ${s.peak} at step ${t}/${o.length} op ${g.name[o[t]]}`);
for (let b = 0; b < M.bsize.length; b++) {
  const started = M.bmem[b].some(v => done.has(v)) || M.bmem[b].includes(o[t]);
  const needed = M.pinned[b] || M.bmem[b].some(v => !done.has(v) && v !== o[t]) || M.bmem[b].some(v => g.succ[v].some(w => !done.has(w)));
  if (started && needed) console.log('  ', M.bsize[b], M.bmem[b].map(v => g.name[v]).join(' | '));
}
console.log('profile(top 12 steps):', s.prof.map((x, i) => [x, g.name[o[i]]]).sort((a, b) => b[0] - a[0]).slice(0, 12).map(x => x.join('@')).join(' '));
