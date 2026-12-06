// Merge out_p*.csv / reg_p*.csv, print group tables (% of baseline stock peak), write summary.csv.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const read = pre => readdirSync('.').filter(f => f.startsWith(pre) && f.endsWith('.csv')).flatMap(f => {
  const [h, ...ls] = readFileSync(f, 'utf8').trim().split('\n'), k = h.split(',');
  return ls.map(l => Object.fromEntries(l.split(',').map((x, i) => [k[i], isNaN(+x) || x === '' ? x : +x])));
});
const R = read('out_p'), RG = read('reg_p');
const get = (g, v) => R.find(r => r.graph === g && r.variant === v);
const groups = [...new Set(R.map(r => r.group))];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length, f1 = x => x === undefined || isNaN(x) ? 'n/a' : x.toFixed(1);
const out = [];
console.log('| group | k | A stock | A best | B stock | B best | C stock | C best | D stock | D best | BC best | BCD stock | BCD best | Dstem best | Dpool best | arena/peak BCD-best | arena-LS/peak | how |');
console.log('|' + '---|'.repeat(18));
for (const gr of groups) {
  const gs = [...new Set(R.filter(r => r.group === gr).map(r => r.graph))];
  const pct = (v, f) => mean(gs.map(g => { const r = get(g, v); return r ? 100 * r[f] / get(g, 'A').stock_peak : NaN; }));
  const synth = !gs[0].startsWith('file:');
  const row = { group: gr, k: gs.length, A_stock: 100, A_best: pct('A', 'best_peak'), B_stock: pct('A+B', 'stock_peak'), B_best: pct('A+B', 'best_peak'),
    C_stock: synth ? NaN : pct('A+C', 'stock_peak'), C_best: synth ? NaN : pct('A+C', 'best_peak'), D_stock: pct('A+D', 'stock_peak'), D_best: pct('A+D', 'best_peak'),
    BC_best: pct('A+B+C', 'best_peak'), BCD_stock: pct('A+B+C+D', 'stock_peak'), BCD_best: pct('A+B+C+D', 'best_peak'), Dstem_best: synth ? NaN : pct('A+Dstem', 'best_peak'), Dpool_best: synth ? NaN : pct('A+Dpool', 'best_peak'),
    arena_ratio: mean(gs.map(g => get(g, 'A+B+C+D').best_arena_ratio)), arenaLS_ratio: mean(gs.map(g => get(g, 'A+B+C+D').arena_opt_ratio)),
    arena_ratio_A: mean(gs.map(g => get(g, 'A').best_arena_ratio)), arenaLS_ratio_A: mean(gs.map(g => get(g, 'A').arena_opt_ratio)),
    how: [...new Set(gs.flatMap(g => R.filter(r => r.graph === g).map(r => r.how.split(':')[0])))].join('/') };
  out.push(row);
  console.log(`| ${gr} | ${gs.length} | 100 | ${f1(row.A_best)} | ${f1(row.B_stock)} | ${f1(row.B_best)} | ${f1(row.C_stock)} | ${f1(row.C_best)} | ${f1(row.D_stock)} | ${f1(row.D_best)} | ${f1(row.BC_best)} | ${f1(row.BCD_stock)} | ${f1(row.BCD_best)} | ${f1(row.Dstem_best)} | ${f1(row.Dpool_best)} | ${row.arena_ratio.toFixed(3)} (A: ${row.arena_ratio_A.toFixed(3)}) | ${row.arenaLS_ratio.toFixed(3)} (A: ${row.arenaLS_ratio_A.toFixed(3)}) | ${row.how} |`);
}
writeFileSync('summary.csv', Object.keys(out[0]).join(',') + '\n' + out.map(r => Object.values(r).map(x => typeof x === 'number' ? +x.toFixed(3) : x).join(',')).join('\n') + '\n');

// additivity: ordering gain + technique gain (at stock) vs combined gain (technique at best order), all in % of A stock
console.log('\nAdditivity (pp of A stock): ord = A stock-A best; tech = A stock-T stock; both = A stock-T best');
for (const row of out) for (const t of ['B', 'C', 'D', 'BCD']) {
  const st = row[t + '_stock'] ?? row.BCD_stock, be = row[t + '_best'];
  if (isNaN(be) || st === undefined || isNaN(st)) continue;
  const ord = 100 - row.A_best, tech = 100 - st, both = 100 - be;
  console.log(`${row.group.padEnd(22)} ${t.padEnd(4)} ord ${ord.toFixed(1).padStart(5)} tech ${tech.toFixed(1).padStart(5)} both ${both.toFixed(1).padStart(5)} sum ${(ord + tech).toFixed(1).padStart(5)}`);
}

// where the peak sits: per graph/variant, peak op + region (best order, polished), steps within 5 %, region maxima
console.log('\nPeak location (best order, leximax-polished) and steps within 5 % of peak');
for (const r of R) if (r.graph.startsWith('file:') || r.graph.endsWith('t00'))
  console.log(`${r.graph.padEnd(26)} ${r.variant.padEnd(8)} stock@${r.stock_peak_op}[${r.stock_peak_region}] near5=${r.stock_near5} | best=${r.best_peak} @${r.best_peak_op}[${r.best_peak_region}] near5=${r.best_near5}/${r.n}`);
console.log('\nRegion maxima, best order, % of that variant\'s peak (real graphs; >=95 = heavy)');
for (const g of [...new Set(RG.map(x => x.graph))].filter(g => g.startsWith('file:'))) for (const v of ['A', 'A+Dpool', 'A+Dstem', 'A+D', 'A+B+C+D']) {
  const xs = RG.filter(x => x.graph === g && x.variant === v && x.order === 'best');
  console.log(`${g} ${v}: ` + xs.map(x => `${x.region}:${Math.round(100 * x.max_step / x.peak)}`).join(' '));
}
console.log('\nSynthetic: mean quartile max (% of A stock peak), best order; and share of graphs whose peak is in each quartile');
for (const gr of groups.filter(g => !g.startsWith('googlenet') && !g.startsWith('darts') && !g.startsWith('randwire_ws'))) for (const v of ['A', 'A+B', 'A+D', 'A+B+C+D']) {
  const gs = [...new Set(R.filter(r => r.group === gr).map(r => r.graph))];
  const q = ['Q1', 'Q2', 'Q3', 'Q4'].map(Q => mean(gs.map(g => { const x = RG.find(y => y.graph === g && y.variant === v && y.order === 'best' && y.region === Q); return x ? 100 * x.max_step / get(g, 'A').stock_peak : 0; })));
  const pk = ['Q1', 'Q2', 'Q3', 'Q4'].map(Q => gs.filter(g => get(g, v).best_peak_region === Q).length);
  const nf = mean(gs.map(g => get(g, v).best_near5_frac));
  console.log(`${gr.padEnd(22)} ${v.padEnd(8)} Qmax ${q.map(x => x.toFixed(0)).join('/')}  peak-in-Q ${pk.join('/')}  near5frac ${(100 * nf).toFixed(0)}%`);
}
