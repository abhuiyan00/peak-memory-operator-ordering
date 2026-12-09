// Every experiment and study on one list: the map draws a card from each entry, the detail page draws the rest.
// An entry: id (its address, #experiments/<id>), chapter, tag, title, question, status() (the verdict word),
// answer() (one sentence, numbers from the files, **bold** marks the headline), glance() (a decorative mini chart: the
// sentence carries the numbers), Body (the detail page), and the tail every detail page shares: how to run it
// (live in the browser and/or the C++ command), its source files and its caveats.
import { MiniBars } from '../../charts.jsx';
import { D, LAB, I, byId, pct, famName } from '../../data.js';
import { E8, LEXI, ARENA, COMBOS, MEM, CPSAT } from '../../beyond-data.js';
import { E0Body, E1Body, C1Body, E3Body, C2Body, C3Body, C4Body, FullBody, meanOf, rowOf, toyFacts, toyPeak, e1Facts } from './pilot.jsx';
import { E8Body, CombosBody, LexiBody, CpsatBody, MemBody, FusionBody, ArenaBody, e8Facts, comboFacts, cpsatFacts, memFacts, fusionFacts, e8Row } from './beyond.jsx';
import { pilotGraphs } from './Replicate.jsx';

export const CHAPTERS = [
  { id: 1, title: 'Ground truth', lede: 'Is the yardstick right, and is there anything to win?' },
  { id: 2, title: 'Six ideas, tested', lede: 'Each idea against its own control, with the rule fixed before the runs.' },
  { id: 3, title: 'Beyond the exact wall', lede: 'Where no optimum is known: the best combination, checked again.' },
  { id: 4, title: 'Real memory', lede: 'Does the saving survive allocators and the other memory tricks?' },
];
const contrast = id => (D.contrasts || []).find(x => x.id === id);
const decisionOf = id => { const x = contrast(id); return x ? x.decision : 'not run'; };
const f2 = x => x === null || x === undefined ? 'n/a' : x.toFixed(2), f3 = x => x === null || x === undefined ? 'n/a' : x.toFixed(3);
const sg = (x, d = 3) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d);
const glance = (rows, min = 0, max = 1, fmt, unit) => () => <MiniBars rows={rows()} min={min} max={max} fmt={fmt} unit={unit} />;
const H = (exp, m) => meanOf(exp, 50, m);

// ---------------------------------------------------------------- live replications (Replicate builds); pilot contrasts run on their own 50-op graphs
// the recorded design of the 50-operation tier (results/tiers.csv); quick modes are this page's own shortcut
const M_TIER = D.tiers.find(t => Number(t.n) === 50), PILOT_SEEDS = Number(M_TIER.runs_per_instance), PILOT_BUDGET = Number(M_TIER.budget_evaluations), QUICK_SEEDS = 3;
const PILOT_MODES = { quick: { label: `${QUICK_SEEDS} seeds`, note: `Every graph of the contrast at its full budget, ${QUICK_SEEDS} seeds instead of ${PILOT_SEEDS}.` }, full: { label: `${PILOT_SEEDS} seeds, as recorded`, note: 'Exactly the recorded design.' } };
const pilotN = (exp, m) => rowOf(exp, 50, m).n;
const pilotRun = (exp, methods, labels, extra = []) => ({
  modes: PILOT_MODES, boundWord: 'optimum',
  build: mode => ({ graphs: pilotGraphs(exp, 50, [...methods, ...extra.map(m => m.key)]), budget: PILOT_BUDGET, seeds: mode === 'quick' ? QUICK_SEEDS : PILOT_SEEDS, pair: methods,
    methods: [...methods.map((m, i) => ({ key: m, preset: m, label: labels[i] })), ...extra] }),
});
const E8_METHODS = [{ key: 'ga_keys_p32_rndwin10', preset: 'ga_keys_p32', params: { window: 10, windowAt: 'random' }, label: 'GA, keys + random window' }, { key: 'brkga_p32', preset: 'brkga_p32', label: 'BRKGA' }, { key: 'lns_only_rndwin10', preset: 'lns_only_rndwin10', label: 'random window alone' }];
const E8_GS = E8.graphs.filter(g => g.group === 'randwire-n100'), E8_SEEDS = (E8.runs.get('brkga_p32|' + E8_GS[0].id) || []).length, E8_QUICK = [5, 2];
const e8Build = mode => {
  const gs = E8_GS.slice(0, mode === 'quick' ? E8_QUICK[0] : E8_GS.length);
  return { graphs: gs.map(g => ({ key: g.id, label: g.id.replace('randwire-n100-', ''), n: g.n, bound: g.bound, rec: Object.fromEntries(E8_METHODS.map(m => [m.key, (E8.runs.get(m.key + '|' + g.id) || []).map(p => (g.ref - p) / (g.ref - g.bound))])) })),
    budget: 1000 * E8_GS[0].n, seeds: mode === 'quick' ? E8_QUICK[1] : E8_SEEDS, methods: E8_METHODS, pair: ['ga_keys_p32_rndwin10', 'brkga_p32'] };
};
const LEXI_METHODS = [{ key: 'ga_keys_rndwin10_lexi', preset: 'ga_keys_p32', params: { window: 10, windowAt: 'random', fitness: 'lexi' }, label: 'with leximax' }, { key: 'ga_keys_p32_rndwin10', preset: 'ga_keys_p32', params: { window: 10, windowAt: 'random' }, label: 'without (control)' }];
const lexiBuild = (mode, set) => {
  const n = Number(set), pairsById = new Map(LEXI.pairs.map(p => [p.inst.id, p]));
  const gs = LEXI.fresh.filter(g => g.n === n);
  return { graphs: gs.map(g => { const p = pairsById.get(g.id), dist = g.id.split('-')[2]; return { key: `random:randwire:${n}:${dist}:${g.seed}`, label: g.id.replace('randwire-', ''), n, bound: g.lb, rec: { ga_keys_rndwin10_lexi: p ? p.a : null, ga_keys_p32_rndwin10: p ? p.b : null } }; }),
    budget: 100 * n, seeds: mode === 'quick' ? QUICK_SEEDS : LEXI.pairs[0].a.length, methods: LEXI_METHODS, pair: ['ga_keys_rndwin10_lexi', 'ga_keys_p32_rndwin10'] };
};

// ---------------------------------------------------------------- the entries
export const ENTRIES = [
  { id: 'e0', chapter: 1, tag: 'E0', title: 'The toy, checked by brute force', question: 'Does the simulator count memory right?', status: () => 'measured',
    answer: () => { const F = toyFacts(); return `Yes. All **${F.orders} legal orders** of the 8-step toy match the C++ run step for step; peaks run from ${F.lo} to ${F.hi}, and layer-by-layer scheduling lands on the worst one.`; },
    glance: () => <MiniBars rows={[{ key: 'opt', label: 'optimum', v: toyPeak('exact'), emph: true, colour: 's1' }, { key: 'dfs', label: 'depth first', v: toyPeak('dfs_rpo') }, { key: 'bfs', label: 'layer by layer', v: toyPeak('bfs') }]} min={0} max={toyFacts().hi} fmt={v => String(v)} />,
    Body: E0Body, runNote: 'The live check above reruns every order in your browser. The command below rebuilds the recorded files with the C++ build.', headless: [['C++: enumerate the toy again', './peakmem.exe run e0 --out results']], sources: ['results/e0_toy_orders.csv', 'results/e0_baselines.csv', 'results/e0_lattice_nodes.csv'], caveats: [] },
  { id: 'e1', chapter: 1, tag: 'E1', title: 'Headroom and the exact wall', question: 'Is there anything to win, and where does the exact solver stop?', status: () => 'measured',
    answer: () => { const F = e1Facts(); return `Yes: the best production order wastes up to **${Math.round(F.topWaste * 100)} %** at the median (${famName(F.top.family)}, ${F.top.n} ops). The exact solver stops at random wiring from 50 ops and pumpkins at 200.`; },
    // each family at its worst size, so the highlighted bar is the cell the sentence names
    glance: () => { const top = e1Facts().top, short = { layered: 'layered', cells3: '3-joint cells', randwire: 'random wiring', pumpkin: 'pumpkin' };
      const rows = Object.keys(short).map(f => D.e1.filter(x => x.family === f && x.bestOf).sort((a, b) => b.bestOf[0] - a.bestOf[0])[0])
        .sort((a, b) => b.bestOf[0] - a.bestOf[0]).map(r => ({ key: r.family, label: `${short[r.family]} ${r.n}`, v: 100 * (r.bestOf[0] - 1), emph: r === top, colour: 's1' }));
      return <MiniBars rows={rows} min={0} max={25} fmt={v => v.toFixed(0)} unit=" %" labelWidth={112} />; },
    Body: E1Body, headless: [[`C++: rerun E1 (${I.length} graphs, a few seconds)`, './peakmem.exe run e1 --out results']], sources: ['results/instances.csv', 'results/baselines.csv', 'results/cells.csv', 'results/tiers.csv'],
    caveats: ['Synthetic graphs from six generators; real networks enter only in E8.', 'The cap of 500,000 done sets decides where "beyond the wall" begins; a larger machine moves the wall, not the picture.'] },

  { id: 'c1', chapter: 2, tag: 'C1 · E2', title: 'Leximax fitness', question: 'Does a finer score help a climber past the plateaus of the peak?', status: () => decisionOf('C1'),
    answer: () => { const x = contrast('C1'); return `Kept. Leximax closes **${sg(x.meanDiff)}** more of the headroom than accepting equal moves (interval ${sg(x.lo)} to ${sg(x.hi)}), better on ${x.win} graphs and worse on ${x.loss}.`; },
    glance: glance(() => [{ key: 'a', label: 'leximax', v: H('e2', 'ls_insert_lexi'), emph: true, colour: 's1' }, { key: 'b', label: 'accept equal', v: H('e2', 'ls_insert_equal') }], 0.5, 1),
    Body: C1Body, replicate: { title: 'C1: leximax against accept-equal', intro: `Both climbers, on the ${pilotN('e2', 'ls_insert_lexi')} graphs of 50 operations the contrast used, with the recorded budget.`, ...pilotRun('e2', ['ls_insert_lexi', 'ls_insert_equal'], ['leximax', 'accept equal']) },
    headless: [['Headless, same engine as the browser', 'node cli/peaklab.mjs run --cell randwire-n50-skewed --cell cells3-n50-uniform --cell layered-n50-skewed --methods ls_insert_lexi,ls_insert_equal --budget 25000 --seeds 10 --compare ls_insert_lexi:ls_insert_equal'], ['C++: the recorded experiment', './peakmem.exe run e2 --out results']],
    sources: ['results/e2_runs.csv', 'results/e2_neigh.csv', 'results/e2_stats.csv'], caveats: ['The gain is measured on graphs the exact solver handles; beyond the wall the leximax claim was tested separately (the confirmation in chapter 3).', 'Local search, not evolution: leximax inside the GA is a different question (the ablation).'] },
  { id: 'e3', chapter: 2, tag: 'E3', title: 'Encodings and baselines', question: 'Evolve priorities, or evolve the order itself?', status: () => 'exploratory',
    answer: () => `Priorities. In the same GA, random keys close **${f3(H('e3', 'ga_keys_p128'))}** of the headroom on average and orders with PPX ${f3(H('e3', 'ga_ppx_p128'))}; BRKGA reaches ${f3(H('e3', 'brkga_p128'))}. Beam search, ${f3(H('e3', 'beam_search'))}, wins where it fits.`,
    glance: glance(() => [{ key: 'k', label: 'GA, keys', v: H('e3', 'ga_keys_p128'), emph: true, colour: 's1' }, { key: 'b', label: 'BRKGA', v: H('e3', 'brkga_p128') }, { key: 'p', label: 'GA, orders', v: H('e3', 'ga_ppx_p128') }, { key: 'm', label: 'beam', v: H('e3', 'beam_search') }], 0.5, 1),
    Body: E3Body, replicate: { title: 'E3: keys against orders in the same GA', intro: 'The GA with random keys against the GA on orders (PPX), on the 50-operation graphs, plus BRKGA for context.', ...pilotRun('e3', ['ga_keys_p32', 'ga_ppx_p32'], ['GA, keys', 'GA, orders + PPX'], [{ key: 'brkga_p32', preset: 'brkga_p32', label: 'BRKGA' }]) },
    headless: [['C++: the recorded experiment', './peakmem.exe run e3 --out results']], sources: ['results/e3_runs.csv', 'results/e3_redundancy.csv', 'results/e3_trace.csv'], caveats: ['Means at 50 operations with population 128; the population-32 rows tell the same story.', (() => { const F = comboFacts(); return `Beam search needs memory that grows with its width (${F.ramBeam[0].toFixed(0)} to ${F.ramBeam[1].toFixed(0)} MB at E8 sizes); the GA needs at most ${F.ramSmall.toFixed(1)} MB.`; })()] },
  { id: 'c2', chapter: 2, tag: 'C2 · E4', title: 'PX-peak stitching', question: 'Does stitching two orders at shared done sets make better children?', status: () => decisionOf('C2'),
    answer: () => { const x = contrast('C2'); return `Dropped. Inside the GA, PX-peak closes **${sg(x.meanDiff)}** against PPX (interval ${sg(x.lo)} to ${sg(x.hi)}): good parents rarely leave a stitch that beats both.`; },
    glance: glance(() => [{ key: 'a', label: 'PX-peak', v: H('e4', 'ga_px_p32'), emph: true, colour: 's1' }, { key: 'b', label: 'PPX', v: H('e4', 'ga_ppx_p32') }], 0.5, 1),
    Body: C2Body, replicate: { title: 'C2: PX-peak against PPX', intro: `The two GAs, on the ${pilotN('e4', 'ga_px_p32')} graphs of 50 operations the contrast used, with the recorded budget.`, ...pilotRun('e4', ['ga_px_p32', 'ga_ppx_p32'], ['PX-peak', 'PPX']) },
    headless: [['Headless, same engine as the browser', 'node cli/peaklab.mjs run --cell randwire-n50-skewed --cell cells3-n50-uniform --cell layered-n50-skewed --methods ga_px_p32,ga_ppx_p32 --budget 25000 --seeds 10 --compare ga_px_p32:ga_ppx_p32'], ['C++: the recorded experiment', './peakmem.exe run e4 --out results']],
    sources: ['results/e4_px.csv', 'results/e4_runs.csv', 'results/e4_stats.csv'], caveats: ['Stitching was measured with the thesis memory model; with in-place operations shared done sets change.'] },
  { id: 'c3', chapter: 2, tag: 'C3 · E6', title: 'Exact window', question: 'Does re-solving a stretch exactly pay off, and does aiming it at the peak matter?', status: () => decisionOf('C3'),
    answer: () => { const x = contrast('C3'); return `The window pays: the GA goes from ${f3(H('e6', 'ga_ppx_p32'))} to **${f3(H('e6', 'ga_ppx_p32_rndwin10'))}** of the headroom on average with it. Aiming it at the peak does not (${sg(x.meanDiff)} against a random place): that claim is dropped.`; },
    glance: glance(() => [{ key: 'p', label: 'peak window', v: H('e6', 'ga_ppx_p32_lns10'), emph: true, colour: 's1' }, { key: 'r', label: 'random window', v: H('e6', 'ga_ppx_p32_rndwin10') }, { key: 'n', label: 'no window', v: H('e6', 'ga_ppx_p32') }], 0.5, 1),
    Body: C3Body, replicate: { title: 'C3: window on the peak against a random window', intro: `The GA with a 10-step exact window on the peak against the same window placed at random, on the ${pilotN('e6', 'ga_ppx_p32_lns10')} graphs of 50 operations.`, ...pilotRun('e6', ['ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10'], ['window on the peak', 'random window'], [{ key: 'ga_ppx_p32', preset: 'ga_ppx_p32', label: 'no window' }]) },
    headless: [['Headless, same engine as the browser', 'node cli/peaklab.mjs run --cell randwire-n50-skewed --cell cells3-n50-uniform --cell layered-n50-skewed --methods ga_ppx_p32_lns10,ga_ppx_p32_rndwin10,ga_ppx_p32 --budget 25000 --seeds 10 --compare ga_ppx_p32_lns10:ga_ppx_p32_rndwin10'], ['C++: the recorded experiment', './peakmem.exe run e6 --out results']],
    sources: ['results/e6_runs.csv', 'results/e6_stats.csv', 'results/e6_trace.csv'], caveats: ['Window against no window was not a predeclared contrast; its size is exploratory here and was carried into E8.'] },
  { id: 'c4', chapter: 2, tag: 'C4 · E5', title: 'Linkage', question: 'Must steps that belong together move together?', status: () => decisionOf('C4a'),
    answer: () => `Not scored: mixing ran ${f2((D.exps.e5.rows[50] || []).find(r => r.method === 'gom_structural_p32').gens)} generations, under the rule of 10. Moving groups beats single steps on average (**${f3(H('e5', 'gom_structural_p32'))}** against ${f3(H('e5', 'gom_univariate_p32'))}), but random groups do as well (${f3(H('e5', 'gom_random_struct_p32'))}).`,
    glance: glance(() => [{ key: 's', label: 'graph groups', v: H('e5', 'gom_structural_p32'), emph: true, colour: 's1' }, { key: 'r', label: 'random groups', v: H('e5', 'gom_random_struct_p32') }, { key: 'u', label: 'single steps', v: H('e5', 'gom_univariate_p32') }], 0.5, 1),
    Body: C4Body, headless: [['C++: the recorded experiment (mixing is not ported to the browser)', './peakmem.exe run e5 --out results']], sources: ['results/e5_runs.csv', 'results/e5_linkage.csv', 'results/e5_stats.csv'],
    caveats: ['Fewer than 10 generations at the full budget: the protocol scores no method that short, so C4a and C4b stay unscored, not failed.', `At 100 operations the gap between graph groups and random groups opens (${f3(meanOf('e5', 100, 'gom_structural_p32'))} against ${f3(meanOf('e5', 100, 'gom_random_struct_p32'))}); ${rowOf('e5', 100, 'gom_structural_p32').n} graphs, exploratory.`] },
  { id: 'full', chapter: 2, tag: 'Full · E7', title: 'Full method and ablation', question: 'Does the combination beat the published baseline, and what carries it?', status: () => decisionOf('Full'),
    answer: () => { const x = contrast('Full'); return `Not scored (${f2(x.short[0].gens)} generations). The full method closes ${f3(x.meanA)} of the headroom on average against BRKGA's ${f3(x.meanB)}, ${sg(x.meanDiff)}; the ablation names **the exact window** as the ingredient that carries it.`; },
    glance: glance(() => [{ key: 'f', label: 'full method', v: meanOf('e7', 50, 'gom_full'), emph: true, colour: 's1' }, { key: 'b', label: 'BRKGA', v: meanOf('e7', 50, 'brkga_p32') }], 0.5, 1),
    Body: FullBody, headless: [['C++: the recorded experiment (mixing is not ported to the browser)', './peakmem.exe run e7 --out results']], sources: ['results/e7_runs.csv', 'results/e7_stats.csv', 'results/e7_trace.csv'],
    caveats: ['The mixing skeleton completes under 10 generations at 50 operations; its rows are flagged.', (() => { const f = rowOf('e7', 100, 'gom_full'), b = rowOf('e7', 100, 'brkga_p32'); return `At 100 operations the full method reaches the optimum in ${f.hit === 1 ? 'every run' : pct(f.hit) + ' of runs'}, BRKGA in ${pct(b.hit)}; ${f.n} graphs, exploratory.`; })()] },

  { id: 'e8', chapter: 3, tag: 'E8', title: 'Beyond the exact wall', question: 'Which method wins where no optimum is known?', status: () => 'exploratory',
    answer: () => { const F = e8Facts(); return `The GA with random keys and a random 10-step window: median **${f2(F.win)}** of the headroom on 100-op random wiring, against ${f2(F.brkga)} for BRKGA and ${f2(F.beam)} for beam search. ${F.flat.join(' and ')} have nothing to win.`; },
    glance: glance(() => [{ key: 'w', label: 'GA + window', v: e8Row('randwire-n100', 'ga_keys_p32_rndwin10').h[0], emph: true, colour: 's1' }, { key: 'b', label: 'BRKGA', v: e8Row('randwire-n100', 'brkga_p32').h[0] }, { key: 'm', label: 'beam', v: e8Row('randwire-n100', 'beam_search').h[0] }], 0.4, 1),
    Body: E8Body, replicate: { title: 'E8: GA with keys and a random window against BRKGA', intro: 'The E8 winner, BRKGA and the window alone on the random-wiring graphs of 100 operations, at the E8 budget (1,000 evaluations per operation). Beam search is left out: it is deterministic and slow in the browser.', boundWord: 'certified lower bound',
      modes: { quick: { label: `${E8_QUICK[0]} graphs, ${E8_QUICK[1]} seeds`, note: `The first ${E8_QUICK[0]} graphs at the full budget; the recorded side is restricted to the same graphs.` }, full: { label: `${E8_GS.length} graphs, ${E8_SEEDS} seeds`, note: 'The recorded design.' } }, build: e8Build },
    headless: [['C++: the recorded experiment', './peakmem.exe run e8 --out results']], sources: ['results/e8_graphs.csv', 'results/e8_runs.csv'],
    caveats: ['Headroom is measured against a certified lower bound, not the optimum, so every number here understates how good the orders are.', `${E8.methods} methods compared after the pilot: the ranking is exploratory. Its one taken-forward claim was confirmed separately.`] },
  { id: 'combos', chapter: 3, tag: 'Study', title: 'Combinations', question: 'Can any other combination beat the E8 winner?', status: () => 'exploratory',
    answer: () => { const F = comboFacts(); return `Not at the E8 budget. At a tenth of it, adding leximax had the smallest gap on 100-op graphs (**${F.lexi100.gap_n100.toFixed(1)} %** against ${F.base100.gap_n100.toFixed(1)} %), a lead then tested on fresh graphs.`; },
    glance: glance(() => { const F = comboFacts(); return [{ key: 'l', label: '+ leximax', v: F.lexi100.gap_n100, emph: true, colour: 's1' }, { key: 'b', label: 'E8 winner', v: F.base100.gap_n100 }, { key: 'k', label: 'BRKGA', v: COMBOS.find(r => r.config === 'brkga_p32' && r.budget === 100).gap_n100 }]; }, 0, 18, v => v.toFixed(1), ' %'),
    Body: CombosBody, headless: [['Build the harness (Git Bash, in studies/exploration-2026-12-05/combos)', 'g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o combo.exe main_combo.cpp -lpsapi'], ['Run and summarize', 'sh run_all.sh && sh run_extra.sh && sh run_mem.sh && python analyse.py ../../../results']],
    sources: ['studies/exploration-2026-12-05/combos/res/summary.csv', 'studies/exploration-2026-12-05/combos/res/ga_keys_p32_rndwin10_1000.csv', 'studies/exploration-2026-12-05/combos/res/brkga_p32_1000.csv', 'studies/exploration-2026-12-05/combos/res/lns_only_rndwin10_1000.csv', 'studies/exploration-2026-12-05/combos/res/beam_search_1000.csv', 'results/e8_runs.csv'], caveats: ['Three seeds per graph and 12 graphs: a screen for leads, not a test.'] },
  { id: 'lexi', chapter: 3, tag: 'Study', title: 'Leximax, confirmed', question: 'Does the leximax lead hold on graphs no one has seen?', status: () => LEXI.doc.verdict === 'keep' ? 'confirmed' : 'exploratory',
    answer: () => { const p = LEXI.doc.primary; return `Yes, pre-registered: **${sg(p.meanDiff)}** headroom closed (interval ${sg(p.lo)} to ${sg(p.hi)}), better on ${p.win} of 20 fresh graphs, p = ${p.p.toExponential(1)}. Reliable, but below the 0.05 the study hoped for.`; },
    glance: glance(() => [{ key: 'a', label: 'with leximax', v: LEXI.doc.primary.candH, emph: true, colour: 's1' }, { key: 'b', label: 'without', v: LEXI.doc.primary.ctrlH }], 0.5, 1),
    Body: LexiBody, replicate: { title: 'Leximax confirmation, replayed', intro: 'Both GAs on the very 20 fresh graphs of the study, rebuilt in the browser from their recorded seeds, at 100 evaluations per operation.', boundWord: 'certified lower bound', sets: [['100', '100 operations (10 graphs)'], ['200', '200 operations (10 graphs)']],
      modes: { quick: { label: `${QUICK_SEEDS} seeds`, note: `All ${LEXI.fresh.filter(g => g.n === 100).length} graphs of the chosen size at the recorded budget, ${QUICK_SEEDS} seeds instead of ${LEXI.pairs[0].a.length}.` }, full: { label: `${LEXI.pairs[0].a.length} seeds, as recorded`, note: 'The pre-registered design for this size.' } }, build: lexiBuild },
    headless: [['Build (Git Bash, in studies/leximax-confirm)', 'g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o combo.exe main_combo.cpp -lpsapi'], ['Rerun the primary test and its analysis', 'sh run.sh list && sh run.sh primary && python analyse.py']],
    sources: ['studies/leximax-confirm/res/fresh_graphs.csv', 'studies/leximax-confirm/res/primary/ga_keys_rndwin10_lexi_100.csv', 'studies/leximax-confirm/res/primary/ga_keys_p32_rndwin10_100.csv', 'studies/leximax-confirm/res/summary.txt'],
    caveats: ['The GA drops a child identical to one it has without charging it; the leximax variant makes more such duplicates, so part of the gain may be accounting. The main study should charge them.', 'One generator (random wiring), 100 and 200 operations, population 32, window 10.'] },
  { id: 'cpsat', chapter: 3, tag: 'Study', title: 'CP-SAT', question: 'Is the gap left by E8 the search or the bound?', status: () => 'exploratory',
    answer: () => { const F = cpsatFacts(); return `Still open. In 120 s per graph CP-SAT proved **${F.optimal} of ${F.graphs}** optimal, all where the bound was already met; it raised no bound and found ${F.newBest} better orders (${F.better.map(r => `${r.e8Best} → ${r.peak}`).join(', ')}).`; },
    glance: glance(() => { const F = cpsatFacts(); return [{ key: 'o', label: 'proved optimal', v: F.optimal, emph: true, colour: 's1' }, { key: 'n', label: 'better order', v: F.newBest }, { key: 'b', label: 'bound raised', v: F.boundGain }]; }, 0, 27, v => String(v)),
    Body: CpsatBody, headless: [['Set up (in studies/cpsat)', 'python -m venv .venv && .venv/Scripts/python -m pip install -r requirements.txt'], ['Main run: 120 s per graph, hint + bound', '.venv/Scripts/python run_study.py main'], ['Re-simulate its orders with the lab', 'node xcheck.mjs e8_cpsat.csv e8_cpsat_long.csv']],
    sources: ['studies/cpsat/e8_cpsat.csv', 'studies/cpsat/e8_cpsat_long.csv', 'studies/cpsat/validation.csv'], caveats: ['Our own model: the paper that suggested CP-SAT does not publish its model.', 'Three workers and 120 s per graph; longer runs (600 s) on a few graphs changed little.'] },

  { id: 'mem', chapter: 4, tag: 'Study', title: 'Memory techniques', question: 'Does reordering still matter next to in-place ops, zero-copy and fusion?', status: () => 'exploratory',
    answer: () => { const F = memFacts(); return `Yes, where the peak is in the body: reordering saves **${F.saveLo.toFixed(0)} to ${F.saveHi.toFixed(0)} %**, the other tricks about 0. Where the peak is in the stem (GoogLeNet, DARTS) only fusion helps.`; },
    glance: glance(() => MEM.filter(r => ['randwire-n100-skewed', 'randwire-n50-skewed', 'randwire_ws_small', 'googlenet'].includes(r.group)).map((r, i) => ({ key: r.group, label: r.group === 'googlenet' ? 'GoogLeNet' : r.group === 'randwire_ws_small' ? 'RandWire-WS' : r.group.replace('-skewed', ''), v: 100 - r.A_best, emph: i === 0, colour: 's1' })), 0, 50, v => v.toFixed(0), ' %'),
    Body: MemBody, headless: [['Rerun (in studies/exploration-2026-12-05/memmodel, about 5 min)', 'bash run.sh'], ['One graph', 'node memmodel.mjs o.csv r.csv file:googlenet.txt']],
    sources: ['studies/exploration-2026-12-05/memmodel/summary.csv'], caveats: ['Fusion assumes a fused chain needs no working memory (fusion search adds that cost).', 'In-place rules are assumptions: names on real graphs, 30 % of single-input operations on synthetic ones.'] },
  { id: 'fusion', chapter: 4, tag: 'Study', title: 'Fusion search', question: 'Which chains should be fused, if the order is chosen too?', status: () => 'exploratory',
    answer: () => { const F = fusionFacts(0); return `On GoogLeNet, fusing 3 chosen edges with the order keeps **${pct(F.joint)}** of the stock peak; fusing everything ${pct(F.all)}, reordering alone ${pct(F.none)}. On synthetic graphs fusion rarely helps.`; },
    glance: glance(() => { const F = fusionFacts(0); return [{ key: 'j', label: 'joint choice', v: 100 * F.joint, emph: true, colour: 's1' }, { key: 'a', label: 'fuse all', v: 100 * F.all }, { key: 'n', label: 'reorder only', v: 100 * F.none }]; }, 0, 100, v => v.toFixed(1), ' %'),
    Body: FusionBody, headless: [['Rerun (in studies/fusion-search)', 'bash run.sh'], ['One graph', 'node fsearch.mjs test file:googlenet.txt']],
    sources: ['studies/fusion-search/results_1.csv', 'studies/fusion-search/results_2.csv'], caveats: ['On synthetic graphs every operation counts as a convolution, so every fused chain pays working memory.', 'randwire-n100 uses local search for the inner order, not the exact solver.'] },
  { id: 'arena', chapter: 4, tag: 'Study', title: 'Arena size', question: 'Does the live peak predict the memory an allocator really needs?', status: () => 'exploratory',
    answer: () => `Closely: optimal orders need **${pct(ARENA.bestMedian - 1)}** more arena than their live peak at the median, ${pct(ARENA.polishMedian - 1)} after a cheap polish that keeps the peak, on ${ARENA.graphs} graphs.`,
    glance: glance(() => [{ key: 'b', label: 'optimal order', v: 100 * (ARENA.bestMedian - 1), emph: false }, { key: 'p', label: 'after polish', v: 100 * (ARENA.polishMedian - 1), emph: true, colour: 's1' }], 0, 10, v => '+' + v.toFixed(1), ' %'),
    Body: ArenaBody, headless: [['Rerun (from the project folder, after .\\build.ps1; about 5 min)', './peakmem.exe arena --out studies/arena --threads 1']],
    sources: ['studies/arena/arena.csv'], caveats: ['One planner, greedy by size; a better planner fragments less.', 'Beyond the wall the "optimal" order is the window search\'s best, one run.'] },
];
export const entryById = id => ENTRIES.find(e => e.id === id) || null;
export const neighbours = id => { const i = ENTRIES.findIndex(e => e.id === id); return [ENTRIES[i - 1] || null, ENTRIES[i + 1] || null]; };

// Counts for the header of the map: graphs, recorded runs, ideas, studies (all from the files).
export function headline() {
  const pilotRuns = Object.values(LAB.runs).reduce((a, byN) => a + Object.values(byN).reduce((b, byM) => b + Object.values(byM).reduce((c2, m) => c2 + m.gaps.reduce((d, g) => d + g.length, 0), 0), 0), 0);
  const e8Runs = [...E8.runs.values()].reduce((a, p) => a + p.length, 0), lexiRuns = LEXI.pairs.reduce((a, p) => a + p.a.length + p.b.length, 0);
  // the synthetic E8 graphs are test graphs of the 936-graph manifest; only the real networks and the fresh graphs are new
  const nets = E8.graphs.filter(g => !byId.has(g.id)).length;
  return { graphs: I.length + nets + LEXI.fresh.length, pilotGraphs: I.length, nets, freshGraphs: LEXI.fresh.length, runs: pilotRuns + e8Runs + lexiRuns, pilotRuns, e8Runs, lexiRuns, ideas: 6, studies: 5 };
}
