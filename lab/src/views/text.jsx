// Findings in words, with every number read from the recorded results (full budget).
import { D, famName, pct } from '../data.js';

export const rich = s => s.split('**').map((part, i) => i % 2 ? <b key={i}>{part}</b> : part);
const row = (exp, n, m) => (D.exps[exp] && D.exps[exp].rows[n] || []).find(x => x.method === m) || null;
const med = (exp, n, m) => { const r = row(exp, n, m); return r ? r.v.toFixed(2) : 'n/a'; };
const mean = (exp, n, m) => { const r = row(exp, n, m); return r ? r.mean.toFixed(2) : 'n/a'; };
const hit = (exp, n, m) => { const r = row(exp, n, m); return r ? pct(r.hit) : 'n/a'; };
const byId = Object.fromEntries((D.contrasts || []).map(c => [c.id, c]));

export const plainWords = () => [
  `**Where the exact solver fits, evolution is not needed.** Beam search, the exact solver with a width limit, closes ${mean('e3', 50, 'beam_search')} of the headroom at 50 operations and ${mean('e3', 100, 'beam_search')} at 100, and reaches the optimum in ${hit('e3', 50, 'beam_search')} and ${hit('e3', 100, 'beam_search')} of runs. A search method earns its place only on graphs beyond the exact wall (E1).`,
  `**The exact window is the strongest single ingredient.** The GA alone closes ${mean('e6', 50, 'ga_ppx_p32')}; with a 10-step exact window ${mean('e6', 50, 'ga_ppx_p32_lns10')}; the window step alone, without any evolution, ${mean('e6', 50, 'lns_only_peak10')}. Aiming the window at the peak adds nothing over placing it at random (${mean('e6', 50, 'ga_ppx_p32_rndwin10')}), so the idea is kept as "exact window", not as "peak window".`,
  `**Moving groups of steps beats moving single steps, but which steps share a group did not matter at 50 operations.** Groups from the graph ${mean('e5', 50, 'gom_structural_p32')}, random groups of the same sizes ${mean('e5', 50, 'gom_random_struct_p32')}, single steps ${mean('e5', 50, 'gom_univariate_p32')}. At 100 operations the gap opens (${mean('e5', 100, 'gom_structural_p32')} against ${mean('e5', 100, 'gom_random_struct_p32')}; 15 graphs, exploratory).`,
  `**Priorities beat orders as an encoding.** In the same GA skeleton, random keys close ${mean('e3', 50, 'ga_keys_p128')} and orders with PPX ${mean('e3', 50, 'ga_ppx_p128')}. The published BRKGA baseline reaches ${mean('e3', 50, 'brkga_p128')}.`,
  `**The full combination against the published baseline:** ${mean('e7', 50, 'gom_full')} against ${mean('e7', 50, 'brkga_p32')} at 50 operations (${({ keep: 'kept', drop: 'dropped', inconclusive: 'open', 'not scored': 'not scored: fewer than 10 generations' })[byId.Full && byId.Full.decision] || 'not run'}), ${mean('e7', 100, 'gom_full')} against ${mean('e7', 100, 'brkga_p32')} at 100 (optimum in ${hit('e7', 100, 'gom_full')} against ${hit('e7', 100, 'brkga_p32')} of runs; exploratory).`,
];

export function findingE1() {
  const solved = D.e1.filter(r => r.bestOf && r.family !== 'chain'), top = solved.slice().sort((a, b) => b.bestOf[0] - a.bestOf[0])[0];
  const chain = D.e1.filter(r => r.family === 'chain').every(r => r.bestOf && r.bestOf[0] === 1), walls = D.e1.filter(r => r.solved < r.total).map(r => `${famName(r.family)} ${r.n} (${r.solved} of ${r.total} solved)`);
  const lb = solved.map(r => r.lbRatio), cheap = D.e1.find(r => r.family === 'layered' && r.n === 200);
  const tight = solved.filter(r => r.trapTight !== null && r.trapTight !== undefined), beyond = D.e1.filter(r => r.refOverTrap);
  return `The chain control shows ${chain ? 'no headroom at all, as it must' : 'UNEXPECTED headroom'}. Elsewhere the best heuristic wastes up to ${Math.round((top.bestOf[0] - 1) * 100)} % at the median (${famName(top.family)}, ${top.n} operations). The exact solver stops at: ${walls.join('; ') || 'nowhere in this grid'}. ` +
    (cheap ? `A layered graph of 200 operations costs the exact solver only about ${Math.round(cheap.dpEvals)} evaluation-equivalents, far less than any search budget here: on narrow graphs evolution can only match something much cheaper. ` : '') +
    `The simple lower bound is loose (${Math.round(100 * Math.min(...lb))} to ${Math.round(100 * Math.max(...lb))} % of the optimum). ` +
    (tight.length ? `The min-cut trap bound equals the optimum on ${pct(tight.reduce((a, r) => a + r.trapTight * r.solved, 0) / tight.reduce((a, r) => a + r.solved, 0))} of the solved graphs, so beyond the wall a gap to it means something: there the best heuristic sits ${beyond.map(r => `${Math.round(100 * (r.refOverTrap - 1))} % (${famName(r.family)} ${r.n})`).join(', ')} above it at the median (E8).` : '');
}
export function findingE2() {
  const cen = (state, nb, fit) => { const r = (D.census || []).find(x => x.n === 50 && x.state === state && x.nb === nb && x.fit === fit); return r ? r.parts[1] / (r.parts[0] + r.parts[1] + r.parts[2]) : NaN; };
  return `Around a good order, ${pct(cen('local_opt', 'insert', 'peak'))} of single-step moves leave the peak unchanged; under leximax only ${pct(cen('local_opt', 'insert', 'lexi'))} look equal. Seeing more is not the same as finding more: leximax closes ${med('e2', 50, 'ls_insert_lexi')} of the headroom, accepting equal moves ${med('e2', 50, 'ls_insert_equal')}, strict improvement on the peak ${med('e2', 50, 'ls_insert_strict')}. ` +
    `The neighbourhood matters more than the score: insertion (${med('e2', 50, 'ls_insert_equal')}) against swap (${med('e2', 50, 'ls_swap_equal')}), because a swap cannot move a step past the steps it is tied to.`;
}
export function findingE3() {
  const red = (D.redundancy || []).find(r => r.n === 50);
  return `At 50 operations: beam search ${med('e3', 50, 'beam_search')}, BRKGA ${med('e3', 50, 'brkga_p32')} (pop 32) and ${med('e3', 50, 'brkga_p128')} (pop 128), keys in the GA skeleton ${med('e3', 50, 'ga_keys_p128')}, orders with PPX ${med('e3', 50, 'ga_ppx_p128')}, restarted local search ${med('e3', 50, 'ls_insert_equal')}, random search ${med('e3', 50, 'random_search')}. ` +
    (red ? `Random keys are redundant: changing one key leaves the decoded order unchanged ${pct(red.noChange)} of the time. ` : '') + `Seeding with the best heuristic order gives BRKGA ${med('e3', 50, 'brkga_p32_seeded')} and PPX ${med('e3', 50, 'ga_ppx_p32_seeded')}.`;
}
export function findingE4() {
  const lo = D.px.filter(r => r.source === 'local_opt' && r.family !== 'cells1'), best = lo.slice().sort((a, b) => b.gainShare - a.gainShare)[0], rnd = D.px.filter(r => r.source === 'random' && r.family !== 'cells1');
  const dec = D.px.find(r => r.source === 'local_opt' && r.family === 'cells1'), multi = lo.reduce((a, r) => a + r.multiGain, 0) / lo.length;
  return `With random parents the child beats both in ${pct(rnd.reduce((a, r) => a + r.gainShare, 0) / rnd.length)} of pairs; with local-optimum parents in up to ${pct(best.gainShare)} (${famName(best.family)}, ${best.n} operations)` + (dec ? `, and ${pct(dec.gainShare)} on the decomposable family` : '') +
    `. Stitching all 16 parents at once beats the best parent on ${pct(multi)} of graphs. Inside the GA: PX-peak ${med('e4', 50, 'ga_px_p32')}, PPX ${med('e4', 50, 'ga_ppx_p32')}, copy-better-parent control ${med('e4', 50, 'ga_copybetter_p32')}, random-stretch control ${med('e4', 50, 'ga_randblock_p32')}. If the two controls score like PX-peak, its gain comes from selection pressure and mutation, not from choosing the lower stretch.`;
}
export function findingE6() {
  const share = D.exps.e6.extra['50|ga_ppx_p32_lns10|lns_share_of_improvements'];
  return `At 50 operations the GA alone closes ${med('e6', 50, 'ga_ppx_p32')}; with a peak window of 6, 10 and 14 steps ${med('e6', 50, 'ga_ppx_p32_lns6')}, ${med('e6', 50, 'ga_ppx_p32_lns10')} and ${med('e6', 50, 'ga_ppx_p32_lns14')}; with a random window ${med('e6', 50, 'ga_ppx_p32_rndwin10')}. ` +
    `Without any evolution, repeating the window step from the best heuristic order closes ${med('e6', 50, 'lns_only_peak10')} (peak window) and ${med('e6', 50, 'lns_only_rndwin10')} (random window). ` + (share !== undefined ? `${pct(share)} of all improvements of the best order came from the window step. ` : '') +
    `At 100 operations: GA ${med('e6', 100, 'ga_ppx_p32')}, with peak window ${med('e6', 100, 'ga_ppx_p32_lns10')}, window alone ${med('e6', 100, 'lns_only_peak10')}.`;
}
export function findingE5() {
  const toy = (D.linkage || []).find(l => l.id === 'toy'), others = (D.linkage || []).filter(l => l.id !== 'toy'), avg = k => others.length ? (others.reduce((a, l) => a + l[k].rho, 0) / others.length).toFixed(2) : 'n/a';
  const noop = D.exps.e5.extra['50|gom_learned_p32|gom_noop_share'], flagged = (D.exps.e5.rows[50] || []).filter(r => r.gens !== null && r.gens < 10).length;
  return `At 50 operations, population 32: groups from the graph ${med('e5', 50, 'gom_structural_p32')} against random groups of the same sizes ${med('e5', 50, 'gom_random_struct_p32')}; learned groups ${med('e5', 50, 'gom_learned_p32')} against their random control ${med('e5', 50, 'gom_random_learned_p32')}; single-step groups ${med('e5', 50, 'gom_univariate_p32')}. ` +
    (noop !== undefined ? `${pct(noop)} of mixing trials decode to the same order. ` : '') + (flagged ? `${flagged} method rows finished fewer than 10 generations and are flagged. ` : '') +
    `Any grouping beats single steps, but the coloured rows do not separate from their random controls. At 100 operations (${(row('e5', 100, 'gom_structural_p32') || {}).n} graphs, exploratory): graph groups ${med('e5', 100, 'gom_structural_p32')} against ${med('e5', 100, 'gom_random_struct_p32')}, learned ${med('e5', 100, 'gom_learned_p32')} against ${med('e5', 100, 'gom_random_learned_p32')}. ` +
    (toy ? `Measured linkage does not sit on the graph's edges (rank correlation ${toy.empEdge.rho.toFixed(2)} on the toy, ${avg('empEdge')} on average over ${others.length} graphs of 24 operations). It is strongest between steps the graph leaves unordered, the ones that compete for memory at the same time (correlation with "one must precede the other": ${avg('empComparable')}). The learned model points the other way: it mostly rediscovers fixed order (correlation with edges ${avg('learnedEdge')}).` : '');
}
export function findingE7() {
  const rows = (D.exps.e7.rows[50] || []).slice().sort((a, b) => b.mean - a.mean);
  return `Full method ${med('e7', 50, 'gom_full')}, BRKGA ${med('e7', 50, 'brkga_p32')}, peak window alone ${med('e7', 50, 'lns_only_peak10')}, beam search ${med('e7', 50, 'beam_search')} at 50 operations (medians over graphs). ` +
    `Removing the window from the full method gives ${med('e7', 50, 'gom_full_minus_lns')}; removing PX-peak ${med('e7', 50, 'gom_full_minus_px')}; removing leximax ${med('e7', 50, 'gom_full_minus_lexi')}; replacing learned groups by random groups ${med('e7', 50, 'gom_full_random_linkage')}. ` +
    `At 100 operations: full ${med('e7', 100, 'gom_full')}, BRKGA ${med('e7', 100, 'brkga_p32')}, window alone ${med('e7', 100, 'lns_only_peak10')}, beam search ${med('e7', 100, 'beam_search')}. ${rows.length} methods in this ablation.`;
}
export const contrast = id => byId[id];
