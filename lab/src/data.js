// Everything the page knows about the recorded pilot: lab-data.json (written by guide/build.mjs from the C++ CSVs)
// plus the guide's own statistics and method labels, imported as-is so numbers and names match the thesis figures.
import LAB from '../../guide/lab-data.json';
import PMdefault from '../../guide/lib.js';
import FIGdefault from '../../guide/figures.js';
import { instances } from './core/agg.js';

export const PM = PMdefault || globalThis.PM;
export const FIG = FIGdefault || globalThis.FIG;
export const S = PM.stats;
export { LAB };
export const D = LAB.D;
export const I = instances(LAB);
export const byId = new Map(I.map(x => [x.id, x]));
export const GRID = LAB.grid;
export const FULL = GRID.length - 1;
export const baseOf = inst => Object.fromEntries([...LAB.heur, 'random'].map((h, i) => [h, LAB.base[inst.idx][i]]));
export const famName = f => ({ cells1: 'cells, one joint', cells3: 'cells, three joints', pumpkin: 'pumpkin', layered: 'layered', randwire: 'randomly wired', chain: 'chain', toy: 'toy kitchen' }[f] || f);
export const famLong = f => ({ cells1: 'cells, one joint (decomposable)', cells3: 'cells, three joints', pumpkin: 'pumpkin (parallel chains)', layered: 'layered', randwire: 'randomly wired', chain: 'chain (control)' }[f] || f);
export const FAMILY_COLOUR = { chain: 'neutral', cells1: 's3', layered: 's1', cells3: 's7', pumpkin: 's2', randwire: 's8' };
export const style = m => FIG.style(m);
// Shorter names where a chart has little room.
const SHORT = { random_search: 'random search', greedy_multistart: 'randomised greedy', ls_insert_equal: 'local search, accept equal', ls_insert_lexi: 'local search, leximax (C1)',
  beam_search: 'beam search', brkga_p32: 'BRKGA (prior art)', ga_keys_p32: 'GA, keys', ga_ppx_p32: 'GA, orders + PPX', ga_px_p32: 'GA, orders + PX-peak (C2)',
  ga_ppx_p32_lns10: 'GA + peak window (C3)', ga_ppx_p32_rndwin10: 'GA + random window', lns_only_peak10: 'peak window alone', lns_only_rndwin10: 'random window alone',
  brkga_p128: 'BRKGA, pop 128', ga_keys_p128: 'GA, keys, pop 128', ga_ppx_p128: 'GA, orders + PPX, pop 128', gom_full: 'full method' };
export const shortName = m => SHORT[m] || style(m).label;
export const methodsOf = (exp, n) => Object.keys((LAB.runs[exp] || {})[n] || {});
export const SIZES = { e2: [24, 50], e3: [24, 50, 100], e4: [24, 50], e5: [24, 50, 100], e6: [50, 100], e7: [50, 100] };
export const EXP_NAMES = { e2: 'E2 plateaus', e3: 'E3 baselines', e4: 'E4 stitching', e5: 'E5 linkage', e6: 'E6 exact window', e7: 'E7 ablation' };
export const fmtEvals = x => x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : x >= 1e3 ? (x / 1e3).toFixed(x >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(x));
export const pct = x => (100 * x).toFixed(0) + ' %';
export const sgn = (x, d = 2) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d);
export const fixed = (x, d = 2) => x === null || x === undefined || Number.isNaN(x) ? 'n/a' : x.toFixed(d);
