// Markdown tables from results_*.csv / edges_*.csv / validation_*.csv. Usage: node summarize.mjs > summary.md
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('./', import.meta.url));
const read = pre => readdirSync(HERE).filter(f => f.startsWith(pre) && f.endsWith('.csv')).sort().flatMap(f => {
  const [h, ...ls] = readFileSync(HERE + f, 'utf8').trim().split('\n'), H = h.split(',');
  return ls.map(l => Object.fromEntries(l.split(',').map((x, i) => [H[i], x])));  // no field holds a comma
});
const R = read('results_'), ED = read('edges_'), V = read('validation_');
const pct = (r, k) => (r[k] === '' ? '' : (100 * r[k] / r.stock).toFixed(1));
const ALPHAS = [...new Set(R.map(r => r.alpha))];
const best = r => +(r.enum_opt || r.joint);
const out = [];
const table = (head, rows) => out.push('| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |'), '');

out.push(`Validation: ${V.filter(v => v.ok === '1').length}/${V.length} checks equal (${[...new Set(V.map(v => v.check.replace(/ (A|A\+D|A\+Dpool)$/, ' A/D/Dpool')))].join('; ')}).`, '');

out.push('## Real graphs: peak as % of the stock peak (unfused, creation order)', '');
table(['graph', 'alpha', 'stock', 'none', 'fuse-all', 'epilogue-only', 'joint LS', 'enum opt', 'fused edges (best)'],
  R.filter(r => r.group.match(/googlenet|darts|randwire_ws/)).map(r => [r.group, r.alpha, r.stock, pct(r, 'none'), pct(r, 'all'), pct(r, 'epi'), pct(r, 'joint'), pct(r, 'enum_opt'), `${r.best_k}/${r.E}`]));

const groups = [...new Set(R.filter(r => !r.graph.startsWith('file:')).map(r => r.group))];
out.push('## Synthetic groups: mean peak as % of stock; counts over the graphs of the group', '');
table(['group', 'alpha', 'graphs', 'none', 'fuse-all', 'joint (best)', 'fuse-all > none', 'fuse-all > joint', 'joint < min(none, all)', 'LS = enum opt', 'mean fused / fusible'],
  groups.flatMap(g => ALPHAS.map(a => {
    const rs = R.filter(r => r.group === g && r.alpha === a), mean = f => (rs.reduce((s, r) => s + 100 * f(r) / r.stock, 0) / rs.length).toFixed(1);
    const en = rs.filter(r => r.enum_opt !== '');
    return [g, a, rs.length, mean(r => +r.none), mean(r => +r.all), mean(best), rs.filter(r => +r.all > +r.none).length, rs.filter(r => +r.all > best(r)).length,
      rs.filter(r => best(r) < Math.min(+r.none, +r.all)).length, en.length ? `${en.filter(r => r.joint === r.enum_opt).length}/${en.length}` : 'n/a',
      (rs.reduce((s, r) => s + (+r.E ? r.best_k / r.E : 0), 0) / rs.length).toFixed(2)];
  })));

out.push('## All graphs, by alpha: gain of the joint decision in percentage points of stock', '');
table(['alpha', 'graphs with E > 0', 'mean (none - joint)', 'mean (fuse-all - joint)', 'max (fuse-all - joint)', 'fuse-all > none', 'fuse-all > joint', 'LS = enum opt'],
  ALPHAS.map(a => {
    const rs = R.filter(r => r.alpha === a && +r.E > 0), m = f => (rs.reduce((s, r) => s + 100 * f(r) / r.stock, 0) / rs.length).toFixed(2);
    const en = rs.filter(r => r.enum_opt !== '');
    return [a, rs.length, m(r => r.none - best(r)), m(r => r.all - best(r)), Math.max(...rs.map(r => 100 * (r.all - best(r)) / r.stock)).toFixed(1),
      rs.filter(r => +r.all > +r.none).length, rs.filter(r => +r.all > best(r)).length, `${en.filter(r => r.joint === r.enum_opt).length}/${en.length}`];
  }));

out.push('## Real graphs: edges in the best decision, and edges whose fusion would raise the peak', '');
for (const g of ['googlenet', 'darts_imagenet', 'randwire_ws_small']) for (const a of ALPHAS) {
  const es = ED.filter(e => e.group === g && e.alpha === a);
  out.push(`- **${g} a=${a}** fused: ${es.filter(e => e.in_best === '1').map(e => `${e.edge} [${e.kind}, ${e.region}]`).join('; ') || 'none'}`);
  const hurt = es.filter(e => e.in_best === '0' && +e.flip_delta > 0);
  if (hurt.length) out.push(`  - adding one raises the peak: ${hurt.map(e => `${e.edge} +${e.flip_delta} (peak at ${e.flip_peak_op}; live ${e.flip_live_top3}${+e.flip_scratch ? '; scratch ' + e.flip_scratch : ''})`).join('; ')}`);
}
out.push('');
out.push('## Synthetic graphs where fuse-all is worse than the best decision: the edges that hurt', '');
for (const r of R.filter(r => !r.graph.startsWith('file:') && +r.all > best(r))) {
  const hurt = ED.filter(e => e.graph === r.graph && e.alpha === r.alpha && e.in_best === '0' && +e.flip_delta > 0);
  out.push(`- ${r.graph} a=${r.alpha}: all ${r.all} vs best ${best(r)} (${r.best_k}/${r.E} fused). ` +
    (hurt.length ? hurt.slice(0, 3).map(e => `${e.edge} (sizes ${e.su}->${e.sv}) +${e.flip_delta}: peak at ${e.flip_peak_op}, live ${e.flip_live_top3}${+e.flip_scratch ? ', scratch ' + e.flip_scratch : ''}`).join('; ') + (hurt.length > 3 ? `; +${hurt.length - 3} more` : '')
      : 'no single edge hurts alone (only combinations do)'));
}
console.log(out.join('\n'));
