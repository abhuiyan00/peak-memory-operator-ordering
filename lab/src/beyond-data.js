// E8 and the 2026-12 studies as the page sees them: the result files themselves, bundled as text (Vite ?raw) and
// summarized once by core/beyond.js, the code test/beyond.test.mjs checks against what each study wrote down.
import { parseCsv, numRows, e8Graphs, e8Runs, e8Rows, lexiPairs, lexiDocumented, arenaSummary, fusionRows, cpsatSummary, reproCheck } from './core/beyond.js';
import { S } from './data.js';
import e0OrdersCsv from '../../results/e0_toy_orders.csv?raw';
import e0LatticeCsv from '../../results/e0_lattice_nodes.csv?raw';
import e8GraphsCsv from '../../results/e8_graphs.csv?raw';
import e8RunsCsv from '../../results/e8_runs.csv?raw';
import lexiCand from '../../studies/leximax-confirm/res/primary/ga_keys_rndwin10_lexi_100.csv?raw';
import lexiCtrl from '../../studies/leximax-confirm/res/primary/ga_keys_p32_rndwin10_100.csv?raw';
import lexiSummary from '../../studies/leximax-confirm/res/summary.txt?raw';
import lexiFresh from '../../studies/leximax-confirm/res/fresh_graphs.csv?raw';
import arenaCsv from '../../studies/arena/arena.csv?raw';
import fusionReal from '../../studies/fusion-search/results_1.csv?raw';
import fusionSynth from '../../studies/fusion-search/results_2.csv?raw';
import cpsatCsv from '../../studies/cpsat/e8_cpsat.csv?raw';
import cpsatLongCsv from '../../studies/cpsat/e8_cpsat_long.csv?raw';
import cpsatValCsv from '../../studies/cpsat/validation.csv?raw';
import combosCsv from '../../studies/exploration-2026-12-05/combos/res/summary.csv?raw';
import combosRefCsv from '../../studies/exploration-2026-12-05/combos/res/ga_keys_p32_rndwin10_1000.csv?raw';
import combosBrkgaCsv from '../../studies/exploration-2026-12-05/combos/res/brkga_p32_1000.csv?raw';
import combosLnsCsv from '../../studies/exploration-2026-12-05/combos/res/lns_only_rndwin10_1000.csv?raw';
import combosBeamCsv from '../../studies/exploration-2026-12-05/combos/res/beam_search_1000.csv?raw';
import memCsv from '../../studies/exploration-2026-12-05/memmodel/summary.csv?raw';

export const E0_ORDERS = parseCsv(e0OrdersCsv), E0_LATTICE = parseCsv(e0LatticeCsv);
const graphs = e8Graphs(parseCsv(e8GraphsCsv)), e8RunRows = parseCsv(e8RunsCsv), runs = e8Runs(graphs, e8RunRows);
export const E8 = { graphs, runs, rows: e8Rows(S, graphs, runs), methods: new Set(e8RunRows.map(r => r.method)).size, seeds: runs.values().next().value.length };
// fresh: the 20 graphs the confirmatory study drew; the browser rebuilds each from its seed (kept as text: 20 digits)
export const LEXI = { pairs: lexiPairs(parseCsv(lexiCand), parseCsv(lexiCtrl)), doc: lexiDocumented(lexiSummary), fresh: parseCsv(lexiFresh).map(r => ({ id: r.instance_id, n: Number(r.n), seed: r.gen_seed, hash: r.graph_hash, ref: Number(r.ref), lb: Number(r.lb_trap) })) };
export const ARENA = arenaSummary(parseCsv(arenaCsv));
const fusionAll = [...parseCsv(fusionReal), ...parseCsv(fusionSynth)];
export const FUSION = { alphas: [...new Set(fusionAll.map(r => Number(r.alpha)))].sort((a, b) => a - b), at: alpha => fusionRows(fusionAll, alpha) };
export const CPSAT = { ...cpsatSummary(parseCsv(cpsatCsv)), long: cpsatSummary(parseCsv(cpsatLongCsv)).rows, validation: parseCsv(cpsatValCsv) };
export const COMBOS = numRows(parseCsv(combosCsv));
// the graphs of the combination study: the E8 winner's own rows list them (every configuration ran the same graphs and seeds)
const comboRef = parseCsv(combosRefCsv);
export const COMBO_GRAPHS = [...new Set(comboRef.map(r => r.instance_id))], COMBO_SEEDS = comboRef.length / COMBO_GRAPHS.length;
// the four E8 methods rerun inside the study, checked against the E8 rows (same graph and seed, same best peak)
export const COMBO_REPRO = reproCheck(e8RunRows, [...comboRef, ...parseCsv(combosBrkgaCsv), ...parseCsv(combosLnsCsv), ...parseCsv(combosBeamCsv)]);
export const MEM = numRows(parseCsv(memCsv));
