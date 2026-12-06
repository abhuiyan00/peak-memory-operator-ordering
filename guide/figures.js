// Figure builders: (PM, DATA) -> SVG strings. The page and the static export call the same functions,
// so a thesis figure can never differ from what the guide shows.
(function (root) {
  'use strict';
  const FIG = {};
  const ids = (PM, s) => PM.ids(s.split(' '));

  // one label and one colour role per method, the same everywhere
  const STYLE = [
    [/^random_search$/, 'random search', 'neutral'], [/^greedy_multistart$/, 'randomised greedy', 'neutral'], [/^beam_search$/, 'beam search (width-limited exact DP)', 'ink2'],
    [/^ls_swap_strict$/, 'swap, strict improvement', 'neutral'], [/^ls_swap_equal$/, 'swap, accept equal', 'neutral'], [/^ls_swap_lexi$/, 'swap, leximax (C1)', 's7'],
    [/^ls_insert_strict$/, 'insertion, strict improvement', 'neutral'], [/^ls_insert_equal$/, 'insertion, accept equal (control)', 'ink2'], [/^ls_insert_lexi$/, 'insertion, leximax (C1)', 's7'],
    [/^ls_insert_peaksum$/, 'insertion, profile-sum tie-break', 'neutral'],
    [/^brkga_p(\d+)_seeded$/, 'BRKGA, pop $1, seeded', 's2'], [/^brkga_p(\d+)$/, 'BRKGA, pop $1 (prior art: REGAL encoding)', 's2'],
    [/^ga_keys_p(\d+)$/, 'GA: keys + uniform crossover, pop $1', 's4'], [/^ga_keys_p32_rndwin10$/, 'GA: keys + random exact window, k = 10', 's4'], [/^ga_ppx_p(\d+)_seeded$/, 'GA: orders + PPX, pop $1, seeded', 's1'], [/^ga_ppx_p(\d+)$/, 'GA: orders + PPX, pop $1', 's1'],
    [/^ga_px_p32_free$/, 'GA: PX-peak, recombination not charged', 's3'], [/^ga_px_p32$/, 'GA: orders + PX-peak (C2)', 's3'],
    [/^ga_copybetter_p32$/, 'control: copy the better parent', 'neutral'], [/^ga_randblock_p32$/, 'control: random stretch at the same cuts', 'neutral'],
    [/^ga_ppx_p32_lns(\d+)$/, 'GA + exact window on the peak, k = $1 (C3)', 's5'], [/^ga_ppx_p32_rndwin10$/, 'control: GA + random window, k = 10', 'neutral'],
    [/^lns_only_peak10$/, 'peak window alone, no EA (k = 10)', 's5'], [/^lns_only_rndwin10$/, 'random window alone, no EA (k = 10)', 'neutral'],
    [/^gom_univariate_p(\d+)$/, 'single-op groups, pop $1', 'neutral'], [/^gom_structural_p(\d+)$/, 'groups from the graph, pop $1 (C4)', 's6'], [/^gom_learned_p(\d+)$/, 'groups learned, pop $1 (C4)', 's6'],
    [/^gom_random_struct_p(\d+)$/, 'control: random groups, graph sizes, pop $1', 'ink2'], [/^gom_random_learned_p(\d+)$/, 'control: random groups, learned sizes, pop $1', 'ink2'],
    [/^gom_full$/, 'FULL: mixing + learned groups + PX + window + leximax', 's7'], [/^gom_base$/, 'mixing with learned groups only', 's6'],
    [/^gom_plus_lexi$/, 'mixing + leximax', 's6'], [/^gom_plus_px$/, 'mixing + PX-peak', 's6'], [/^gom_plus_lns$/, 'mixing + peak window', 's6'],
    [/^gom_full_minus_lexi$/, 'FULL without leximax', 's7'], [/^gom_full_minus_px$/, 'FULL without PX-peak', 's7'], [/^gom_full_minus_lns$/, 'FULL without peak window', 's7'],
    [/^gom_full_minus_linkage$/, 'FULL with single-op groups', 's7'], [/^gom_full_random_linkage$/, 'FULL with random groups', 's7'],
    [/^ga_full$/, 'GA + PX + window + leximax', 's1'], [/^ga_base$/, 'GA: orders + PPX', 's1'], [/^ga_plus_lexi$/, 'GA + leximax', 's1'], [/^ga_plus_px$/, 'GA + PX-peak', 's1'], [/^ga_plus_lns$/, 'GA + peak window', 's1'],
    [/^ga_full_minus_lexi$/, 'GA full without leximax', 's1'], [/^ga_full_minus_px$/, 'GA full without PX-peak', 's1'], [/^ga_full_minus_lns$/, 'GA full without peak window', 's1'],
  ];
  FIG.style = m => { for (const [re, label, colour] of STYLE) if (re.test(m)) return { label: m.replace(re, label), colour }; return { label: m, colour: 'neutral' }; };

  // rows for one experiment and size; methods in the given order; "|" starts a new group
  FIG.rows = (PM, D, exp, n, methods, o = {}) => {
    const src = D.exps[exp] && D.exps[exp].rows[n];
    if (!src) return '';
    let sep = false;
    const rows = [];
    for (const m of methods) {
      if (m === '|') { sep = true; continue; }
      const r = src.find(x => x.method === m), st = FIG.style(m);
      rows.push({ label: st.label, colour: st.colour, v: r ? r.v : null, lo: r ? r.lo : null, hi: r ? r.hi : null, sep, strong: o.strong && o.strong.includes(m),
        flag: r && r.gens !== null && r.gens < 10, note: r ? `reaches the optimum in ${(100 * r.hit).toFixed(0)} % of runs` + (r.gens !== null ? `, ${r.gens.toFixed(0)} generations` : '') : '' });
      sep = false;
    }
    let band = null;
    if (o.bandMethod) { const b = src.find(x => x.method === o.bandMethod); if (b) band = [b.lo, b.hi]; }
    const lo = Math.min(0, ...rows.filter(r => r.v !== null).map(r => r.lo));
    const xmin = Math.max(-1, Math.floor(lo * 4) / 4);
    return PM.chartRows(rows, { xmin, xmax: 1, ticks: xmin < 0 ? [xmin, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1], labelWidth: o.labelWidth || 300, width: 700, band, bandLabel: o.bandLabel,
      xlabel: `headroom closed at ${n} operations (0 = best heuristic, 1 = exact optimum)` + (rows.some(r => r.flag) ? ' · ⚑ fewer than 10 generations' : ''),
      label: `${exp.toUpperCase()}: headroom closed per method at ${n} operations` });
  };
  const lines = (PM, D, key, o) => {
    const a = D.anytime[key];
    if (!a || !a.length) return '';
    const budget = a[0].pts[a[0].pts.length - 1][0];
    const SHORT = { random_search: 'random search', ls_insert_equal: 'local search', beam_search: 'beam search', brkga_p128: 'BRKGA (prior art)', ga_keys_p128: 'GA, keys', ga_ppx_p128: 'GA, orders + PPX', ga_ppx_p32: 'GA, orders + PPX',
      ga_ppx_p32_lns10: 'GA + peak window', ga_ppx_p32_rndwin10: 'GA + random window', lns_only_peak10: 'peak window alone', lns_only_rndwin10: 'random window alone' };
    const floor = -0.5;  // early random orders are far worse than the heuristic: values below the floor are drawn at the floor
    const ymin = Math.max(floor, Math.min(0, ...a.flatMap(sr => sr.pts.map(p => p[1]))));
    return PM.chartLines(a.map(sr => { const st = FIG.style(sr.method); return { label: SHORT[sr.method] || st.label, colour: st.colour, dash: /control|random/.test(st.label), pts: sr.pts.map(p => [p[0], Math.max(floor, p[1])]) }; }),
      { xlog: true, ymin, ymax: 1, yticks: [floor, 0, 0.5, 1].filter(t => t >= ymin), xticks: [10, 100, 1000, 10000, 100000].filter(t => t <= budget), width: 700, height: 300,
        xlabel: 'search effort in full evaluations (log scale); exact-solver work is charged in the same unit', ylabel: 'headroom closed (median over graphs)', label: o.label });
  };

  FIG.all = (PM, D) => {
    const best = ids(PM, 'In A1 A2 B1 B2 C1 C2 Mix'), layer = ids(PM, 'In A1 B1 C1 A2 B2 C2 Mix'), greedy = ids(PM, 'In C1 C2 B1 B2 A1 A2 Mix');
    const p1 = ids(PM, 'In A1 B1 A2 B2 C1 C2 Mix'), p2 = ids(PM, 'In A1 A2 B1 C1 B2 C2 Mix'), st = PM.stitch(p1, p2), rerouted = PM.resolveWindow(greedy, 3, 7);
    const famName = f => ({ cells1: 'cells, one joint (decomposable)', cells3: 'cells, three joints', pumpkin: 'pumpkin (parallel chains)', layered: 'layered', randwire: 'randomly wired', chain: 'chain (control)' }[f] || f);
    return {
      toy_graph: () => PM.chartDag(),
      kitchen_orders: () => [PM.chartBars(layer, { caption: 'layer by layer: peak 23' }), PM.chartBars(greedy, { caption: 'smallest first: peak 15' }), PM.chartBars(best, { caption: 'branch by branch: peak 13' })],
      map_plain: () => PM.chartMap({}),
      map_best_vs_layer: () => PM.chartMap({ path: best, pathB: layer }),
      map_limit_14: () => PM.chartMap({ limit: 14, path: best }),
      map_stitch: () => PM.chartMap({ path: p1, pathB: p2, child: st.child, shared: st.cuts.slice(1, -1).map(t => PM.prefixes(p1)[t]) }),
      map_window: () => PM.chartMap({ path: greedy, child: rerouted }),
      toy_histogram: () => PM.chartHist({}),
      e1_headroom: () => {
        if (!D.e1) return '';
        const order = ['chain', 'cells1', 'cells3', 'pumpkin', 'layered', 'randwire']; let last = '';
        const rows = D.e1.slice().sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family) || a.n - b.n).map(r => {
          const row = { label: `${famName(r.family)}, ${r.n} ops`, colour: r.family === 'chain' ? 'neutral' : 's1', sep: r.family !== last && last !== '', v: r.bestOf ? r.bestOf[0] : null, lo: r.bestOf ? r.bestOf[1] : null, hi: r.bestOf ? r.bestOf[2] : null,
            note: r.bestOf ? `solved exactly: ${r.solved} of ${r.total}; stock order ${r.stock[0].toFixed(2)}x, layer order ${r.layer[0].toFixed(2)}x, random order ${r.random[0].toFixed(2)}x the optimum` : '' };
          last = r.family; return row; });
        return PM.chartRows(rows, { xmin: 1, xmax: 1.5, ticks: [1, 1.1, 1.2, 1.3, 1.4, 1.5], fmt: v => v === 1 ? 'optimum' : '+' + Math.round((v - 1) * 100) + '%', labelWidth: 270, width: 700,
          xlabel: 'best production heuristic relative to the exact optimum', label: 'E1: headroom of the best heuristic above the optimum, per family and size' });
      },
      e1_exact_wall: () => {
        if (!D.e1) return '';
        const fams = ['chain', 'cells1', 'layered', 'cells3', 'pumpkin', 'randwire'], col = { chain: 'neutral', cells1: 's3', layered: 's1', cells3: 's7', pumpkin: 's2', randwire: 's8' };
        const series = fams.map(fm => ({ label: famName(fm).replace(/ \(.*\)/, ''), colour: col[fm], marker: true, pts: D.e1.filter(r => r.family === fm).sort((a, b) => a.n - b.n).map(r => [r.n, Math.log10(Math.max(1, r.states))]) }));
        series.push({ label: 'cap: 500,000 done sets', colour: 'bad', dash: true, pts: [[24, Math.log10(5e5)], [200, Math.log10(5e5)]] });
        return PM.chartLines(series, { xlog: true, xmin: 24, xmax: 200, ymin: 1, ymax: 6, yticks: [1, 2, 3, 4, 5, 6], yfmt: v => ['', '10', '100', '1k', '10k', '100k', '1M'][Math.round(v)] || '', xticks: [24, 50, 100, 200], width: 700, height: 320,
          xlabel: 'operations in the graph (log scale)', ylabel: 'done sets the exact solver must visit (median, log scale)', label: 'E1: work of the exact solver by graph family and size; wide graphs hit the cap' });
      },
      e1_bounds: () => {
        if (!D.e1bounds || !D.e1bounds.some(r => r.graphs)) return '';
        const short = f => famName(f).replace(/ \(.*\)/, '');
        const rows = D.e1bounds.filter(r => r.graphs).flatMap(r => [
          { label: `${short(r.family)}: simple bound`, parts: r.simple, sep: r.family !== 'pumpkin' },
          { label: `${short(r.family)}: min-cut trap bound`, parts: r.trap }]);
        return PM.chartShares(rows, { names: ['equals the optimum', 'within 5 %', 'more than 5 % below'], labelWidth: 250, width: 700,
          label: 'E1: lower bounds against the exact optimum, solved test graphs of 24 to 200 operations per family' });
      },
      e8_beyond_wall: () => {
        if (!D.e8 || !D.e8.rows.length) return '';
        const groups = ['randwire-n100', 'randwire-n200', 'pumpkin-n200', 'randwire_ws_small', 'darts_imagenet', 'googlenet'], methods = ['gom_full', 'ga_keys_p32_rndwin10', 'lns_only_rndwin10', 'brkga_p32', 'beam_search'];
        const name = { 'randwire-n100': 'random wiring, 100', 'randwire-n200': 'random wiring, 200', 'pumpkin-n200': 'pumpkin, 200', randwire_ws_small: 'RandWire-WS (real)', darts_imagenet: 'DARTS', googlenet: 'GoogLeNet' };
        const label = { gom_full: 'full method', ga_keys_p32_rndwin10: 'GA: keys + random window', lns_only_rndwin10: 'random window alone', brkga_p32: 'BRKGA (prior art)', beam_search: 'beam search' };
        const rows = [];
        for (const gr of groups) methods.forEach((m, i) => {
          const r = D.e8.rows.find(x => x.group === gr && x.method === m);
          if (!r || !r.h) return;
          const st = FIG.style(m);
          rows.push({ label: `${name[gr] || gr} · ${label[m] || st.label}`, colour: st.colour, v: r.h[0], lo: r.h[1], hi: r.h[2], sep: i === 0 && rows.length > 0, strong: m === 'ga_keys_p32_rndwin10',
            note: `${(100 * r.certified).toFixed(0)} % of runs certified optimal; median gap to the bound ${(100 * r.gap).toFixed(1)} %; ${r.withHeadroom} graphs` });
        });
        if (!rows.length) return '';
        const xmin = Math.max(-1, Math.floor(Math.min(0, ...rows.map(r => r.lo)) * 4) / 4);
        return PM.chartRows(rows, { xmin, xmax: 1, ticks: xmin < 0 ? [xmin, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1], labelWidth: 320, width: 720,
          xlabel: 'headroom closed against the certified bound (1 = proven optimal; a lower bound on the true share)', label: 'E8: search beyond the exact wall and on real networks' });
      },
      e2_census: () => {
        if (!D.census || !D.census.length) return '';
        const rows = [], fitName = { peak: 'peak only', lexi: 'leximax', peaksum: 'peak, then sum' };
        for (const state of ['random', 'local_opt']) for (const nb of ['swap', 'insert']) for (const fit of ['peak', 'lexi', 'peaksum']) {
          const r = D.census.find(x => x.n === 50 && x.state === state && x.nb === nb && x.fit === fit);
          if (r) rows.push({ label: `${state === 'random' ? 'random order' : 'good order'} · ${nb === 'swap' ? 'swap' : 'insertion'} · ${fitName[fit]}`, parts: r.parts, sep: fit === 'peak' && rows.length > 0 });
        }
        return PM.chartShares(rows, { names: ['neighbour is better', 'equal: the score cannot tell', 'worse'], labelWidth: 250, width: 700, label: 'E2: share of neighbouring orders that score better, equal or worse, under three scores (50 ops)' });
      },
      e2_local_search_50: () => FIG.rows(PM, D, 'e2', 50, ['ls_insert_lexi', 'ls_insert_equal', 'ls_insert_peaksum', 'ls_insert_strict', '|', 'ls_swap_lexi', 'ls_swap_equal', 'ls_swap_strict'], { bandMethod: 'ls_insert_equal', bandLabel: 'control', labelWidth: 250 }),
      e2_local_search_24: () => FIG.rows(PM, D, 'e2', 24, ['ls_insert_lexi', 'ls_insert_equal', 'ls_insert_peaksum', 'ls_insert_strict', '|', 'ls_swap_lexi', 'ls_swap_equal', 'ls_swap_strict'], { bandMethod: 'ls_insert_equal', bandLabel: 'control', labelWidth: 250 }),
      ...Object.fromEntries([24, 50, 100].map(n => ['e3_ladder_' + n, () => FIG.rows(PM, D, 'e3', n, ['random_search', 'greedy_multistart', 'ls_insert_equal', 'beam_search', '|', 'brkga_p32', 'brkga_p128', 'brkga_p32_seeded', '|', 'ga_keys_p32', 'ga_keys_p128', '|', 'ga_ppx_p32', 'ga_ppx_p128', 'ga_ppx_p32_seeded'])])),
      e3_anytime_50: () => lines(PM, D, 'e3_50', { label: 'E3: headroom closed against search effort, 50 operations' }),
      e4_gain_rate: () => {
        if (!D.px || !D.px.length) return '';
        // one line per family (sizes pooled, weighted by graphs); labels at the start, where the lines are apart
        const col = { layered: 's1', cells3: 's7', pumpkin: 's2', randwire: 's8', cells1: 's3' }, fams = [...new Set(D.px.map(r => r.family))];
        const pooled = (fm, src) => { const rs = D.px.filter(r => r.family === fm && r.source === src), w = rs.reduce((a, r) => a + r.instances, 0); return w ? 100 * rs.reduce((a, r) => a + r.gainShare * r.instances, 0) / w : 0; };
        const series = fams.map(fm => ({ label: fm === 'cells1' ? 'cells, one joint (decomposable)' : famName(fm).replace(/ \(.*\)/, ''), colour: col[fm] || 'neutral', marker: true, dash: fm === 'cells1', pts: ['random', 'local_opt', 'ga_pop'].map((src, k) => [k, pooled(fm, src)]) }));
        const ymax = Math.max(10, Math.ceil(Math.max(...series.flatMap(sr => sr.pts.map(p => p[1]))) / 10) * 10);
        return PM.chartLines(series, { labelStart: true, xmin: 0, xmax: 2, ymin: 0, ymax, yticks: [0, 5, ymax], yfmt: v => v + '%', xticks: [0, 1, 2], xfmt: v => ['random orders', 'local optima', 'GA population'][v], width: 700, height: 300,
          xlabel: 'where the two parents come from (quality rises to the right)', ylabel: 'parent pairs whose stitched child beats both parents', label: 'E4: how often PX-peak produces a child better than both parents, by parent quality' });
      },
      e4_ga_50: () => FIG.rows(PM, D, 'e4', 50, ['ga_px_p32', 'ga_px_p32_free', '|', 'ga_ppx_p32', 'ga_copybetter_p32', 'ga_randblock_p32'], { bandMethod: 'ga_ppx_p32', bandLabel: 'PPX' }),
      e4_ga_24: () => FIG.rows(PM, D, 'e4', 24, ['ga_px_p32', 'ga_px_p32_free', '|', 'ga_ppx_p32', 'ga_copybetter_p32', 'ga_randblock_p32'], { bandMethod: 'ga_ppx_p32', bandLabel: 'PPX' }),
      e6_window_50: () => FIG.rows(PM, D, 'e6', 50, ['ga_ppx_p32_lns6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_lns14', 'ga_ppx_p32_rndwin10', 'ga_ppx_p32', '|', 'lns_only_peak10', 'lns_only_rndwin10'], { bandMethod: 'ga_ppx_p32_rndwin10', bandLabel: 'random window' }),
      e6_window_100: () => FIG.rows(PM, D, 'e6', 100, ['ga_ppx_p32_lns6', 'ga_ppx_p32_lns10', 'ga_ppx_p32_rndwin10', 'ga_ppx_p32', '|', 'lns_only_peak10', 'lns_only_rndwin10'], { bandMethod: 'ga_ppx_p32_rndwin10', bandLabel: 'random window' }),
      e6_anytime_50: () => lines(PM, D, 'e6_50', { label: 'E6: headroom closed against search effort with and without the exact window, 50 operations' }),
      e6_anytime_100: () => lines(PM, D, 'e6_100', { label: 'E6: headroom closed against search effort with and without the exact window, 100 operations' }),
      ...Object.fromEntries([24, 50, 100].flatMap(n => [16, 32].map(p => [`e5_groups_${n}_pop${p}`, () => FIG.rows(PM, D, 'e5', n, [`gom_structural_p${p}`, `gom_random_struct_p${p}`, '|', `gom_learned_p${p}`, `gom_random_learned_p${p}`, '|', `gom_univariate_p${p}`], { labelWidth: 320 })]))),
      e5_linkage_toy: () => {
        const t = D.linkage && D.linkage.find(l => l.id === 'toy');
        if (!t) return '';
        const mx = Math.max(0.001, ...t.empirical.flat());
        return [PM.chartHeat(t.empirical.map(r => r.map(v => v / mx)), t.names, { title: 'measured linkage (direction-flip test)' }), PM.chartHeat(t.edge, t.names, { title: 'producer → consumer in the graph' }), PM.chartHeat(t.comparable, t.names, { title: 'fixed order (one must precede the other)' })];
      },
      e7_ablation_50: () => FIG.rows(PM, D, 'e7', 50, ['gom_full', 'gom_full_minus_lexi', 'gom_full_minus_px', 'gom_full_minus_lns', 'gom_full_minus_linkage', 'gom_full_random_linkage', '|', 'gom_base', 'gom_plus_lexi', 'gom_plus_px', 'gom_plus_lns', '|',
        'ga_full', 'ga_full_minus_lexi', 'ga_full_minus_px', 'ga_full_minus_lns', '|', 'ga_base', 'ga_plus_lexi', 'ga_plus_px', 'ga_plus_lns', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search'], { labelWidth: 330, strong: ['gom_full', 'brkga_p32'] }),
      e7_scale_100: () => FIG.rows(PM, D, 'e7', 100, ['gom_full', 'gom_base', '|', 'ga_full', 'ga_base', '|', 'brkga_p32', 'lns_only_peak10', 'beam_search'], { labelWidth: 330, strong: ['gom_full', 'brkga_p32'] }),
    };
  };
  FIG.famName = f => ({ cells1: 'cells, one joint', cells3: 'cells, three joints', pumpkin: 'pumpkin', layered: 'layered', randwire: 'randomly wired', chain: 'chain' }[f] || f);

  if (typeof module !== 'undefined' && module.exports) module.exports = FIG; else root.FIG = FIG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
