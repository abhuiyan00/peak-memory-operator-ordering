import { Fragment } from 'react';
import { D } from '../data.js';
import { CopyButton, Icon } from '../ui.jsx';

const CLI = [
  ['Race the default methods on one pilot graph', 'node cli/peaklab.mjs run --graph randwire-n50-skewed-t00'],
  ['A mini E6 on ten graphs, with the pilot\'s statistics', 'node cli/peaklab.mjs run --cell layered-n24-skewed --methods ga_ppx_p32_lns10,ga_ppx_p32_rndwin10 --seeds 5 --compare ga_ppx_p32_lns10:ga_ppx_p32_rndwin10'],
  ['Change a setting before the run', 'node cli/peaklab.mjs run --graph toy --methods ga_ppx_p32 --set ga_ppx_p32.pm=0.2 --set ga_ppx_p32.window=4'],
  ['Replay a session saved in the lab and prove it matches', 'node cli/peaklab.mjs run --session session.json --check'],
  ['Write results for your own analysis', 'node cli/peaklab.mjs run --graph layered-n50-skewed-t00 --out run.json --csv run.csv'],
  ['Every method and setting, with live or restart', 'node cli/peaklab.mjs methods'],
];
const KEYS = [['1 to 5', 'switch views (Brief, Learn, Run, Evidence, Method)'], ['← →', 'step through the story in Learn'], ['Space', 'pause or resume the live run (in Run)'], ['Tab, Enter', 'every chart mark, row and control is reachable and shows its numbers on focus']];
const DESIGN = [
  ['Visibility of system status', 'NN/g heuristic 1', 'The run state sits in the header of every view; runs over 10 seconds show percent done, time left and Pause.'],
  ['Answers inside 400 ms', 'Doherty threshold (Laws of UX)', 'Searches run in a background thread and redraw ten times a second, so a slider never waits for a search.'],
  ['Evidence as A/B tests', 'GoodUI pattern pages', 'Each idea is scored by graphs won, tied and lost against its own control, with a plain verdict.'],
  ['One rating scale, then drill down', 'Baymard benchmarks', 'Every method chart shares the same headroom bands; any row opens the graph-by-graph view.'],
  ['Intervals with every number', 'MeasuringU', 'Gains always carry their 95 % interval; the planner turns pilot spread into a sample size.'],
  ['A story in steps', 'Growth.Design case studies', 'Learn tells the toy kitchen in nine steps with a pinned term of art each and small tasks.'],
  ['One level of hidden detail', 'IxDF progressive disclosure', 'Method settings, tables and per-graph views open one level deep and are labelled where they open.'],
  ['Learning by doing, tracking thought', 'NN/g complex applications', 'Every live change is logged and replayable; the notebook travels with the session file.'],
];

// Steps designed after the pilot; the last field says which have run since, and where the result is.
const NEXT = [
  ['Real networks', 'Same map, real graphs: NASNet-A, DARTS, RandWire, HRNet', 'Graph export from PyTorch or ONNX (operation, inputs, output bytes)', 'E1 and E7 on real graphs, beside HMCOS numbers', <>Ran in part: the E8 methods on GoogLeNet, DARTS and RandWire-WS. <a href="#experiments/e8">E8</a></>],
  ['Recompute (checkpointing)', 'Roads may be travelled twice: wash a bowl early, cook it again later', 'Recompute cost per operation', 'Pareto front: peak against extra compute', 'Not run yet'],
  ['Arena size', 'The height of a road becomes the size of the allocator arena, not the sum of bowls', 'An offset planner', 'Peak against arena scatter per order', <>Ran: <a href="#experiments/arena">Arena size</a></>],
  ['Incremental evaluation', 'A local change re-measures only the roads it moves', 'Nothing new', 'Evaluations per second against graph size', 'Not run yet'],
  ['Fourier surrogates', 'A cheap model predicts the height of unseen paths', 'Samples of the landscape', 'Prediction error against sample size', 'Not run yet'],
];
const GLOSSARY = [
  ['cooking step', 'operation (node of the graph)', 'v'], ['bowl', 'tensor, with its size', 's(v)'], ['state of the kitchen (dot)', 'done set, order ideal', 'D'],
  ['step from one state to the next (road)', 'transition, with its step memory', 'live(D) + s(v)'], ['most crowded moment', 'peak memory', 'max over steps'],
  ['rule of order', 'precedence constraint', 'edge u → v'], ['steps that must move together', 'linkage', 'group in the linkage tree'],
  ['meeting point of two orders', 'shared done set (cut point of PX-peak)', 'D on both paths'], ['share of the avoidable waste removed', 'headroom closed', 'H = (ref − peak) / (ref − opt)'],
];

export default function Notes() {
  const secs = (D.meta.seconds || []).reduce((a, s) => a + s[1], 0);
  return (
    <>
      <section className="view-head">
        <span className="eyebrow">Method · how to reproduce and how far to trust it</span>
        <h1>Run it headless, rebuild it, know its limits</h1>
        <p className="lede">Every experiment in the lab also runs from the command line on the same engine, so a session explored by hand becomes a script. Below: the commands, what the main study adds, what this pilot cannot claim, and how every number was produced and checked.</p>
      </section>
      <section aria-labelledby="cli-t">
        <div className="sec-head"><span className="eyebrow">Headless</span><h2 id="cli-t">The same experiments from the command line</h2>
          <p>Run these from the <code>lab</code> folder with Node 20 or newer; no install is needed. <code>peaklab</code> uses the code of the Run view itself (<code>src/core/engine.js</code>), so a session saved in the lab replays run for run, live setting changes included, and <code>--check</code> proves it. The full grid of seven experiments, GOMEA included, stays with the C++ program <code>peakmem</code>.</p></div>
        <div className="tablebox"><table>
          <thead><tr><th>To do this</th><th>Run</th></tr></thead>
          <tbody>{CLI.map(([what, cmd]) => <tr key={cmd}><td style={{ minWidth: 220 }}>{what}</td><td><div className="codebox"><code>{cmd}</code><CopyButton text={cmd} /></div></td></tr>)}</tbody>
        </table></div>
        <div className="two">
          <div className="panel">
            <h3>The session file</h3>
            <p className="note">JSON, format <code>peak-memory-lab/session@1</code>: the graphs, the budget per run, the seeds, each method with its settings at its last start, every live change as "at yield y of the run on graph g with seed s, set p to v", your notes, and every run's result. A job's random stream depends only on the graph and the seed index, so methods are compared on common random numbers.</p>
          </div>
          <div className="panel">
            <h3>Keys</h3>
            <dl className="facts">{KEYS.map(([k, v]) => <Fragment key={k}><dt><code>{k}</code></dt><dd style={{ fontWeight: 400 }}>{v}</dd></Fragment>)}</dl>
          </div>
        </div>
      </section>
      <section aria-labelledby="next-t">
        <h2 id="next-t">Next steps, and which have run</h2>
        <div className="tablebox"><table>
          <thead><tr><th>Step</th><th>What changes on the map</th><th>Data needed</th><th>The picture it gives</th><th>Status</th></tr></thead>
          <tbody>{NEXT.map(r => <tr key={r[0]}>{r.map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody>
        </table></div>
      </section>
      <div className="two">
        <section aria-labelledby="lim-t">
          <h2 id="lim-t">Limits of this pilot</h2>
          <ul>
            <li>Generated graphs only, with abstract tensor sizes. Narrow graphs are cheap for the exact solver, so on them a search method can only match something far cheaper.</li>
            <li>Simulated peak, not allocator arena size. One output per operation, no in-place operations.</li>
            <li>The pilot generates hypotheses. Confirmation needs fresh graphs in the main study.</li>
            <li>Algorithm parameters are literature defaults as recalled, not yet checked against the papers.</li>
            <li>At 50 operations with 25,000 evaluations most strong methods end above 0.95, so full-budget contrasts compress. The budget slider shows how they look earlier; the main study needs tighter budgets or time-to-target as its primary metric.</li>
          </ul>
        </section>
        <section aria-labelledby="prior-t">
          <h2 id="prior-t">What prior work already settled</h2>
          <ul>
            <li>REGAL (ICLR 2020) already used a random-key genetic algorithm with a topological decoder for peak memory. That is the baseline here, not the contribution.</li>
            <li>qGOMEA (2022) found random linkage often as good as learned linkage on real permutation problems. Hence the random controls in E5.</li>
            <li>An October 2026 preprint finds stock orders already optimal on most standard networks. Hence E1 comes first, and benchmarks must be branchy.</li>
          </ul>
        </section>
      </div>
      <section aria-labelledby="glo-t">
        <h2 id="glo-t">Kitchen word, technical term, symbol</h2>
        <div className="tablebox"><table>
          <thead><tr><th>Kitchen</th><th>Technical term</th><th>Symbol</th></tr></thead>
          <tbody>{GLOSSARY.map(r => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td><code>{r[2]}</code></td></tr>)}</tbody>
        </table></div>
      </section>
      <section aria-labelledby="design-t">
        <div className="sec-head"><span className="eyebrow">Design rationale</span><h2 id="design-t">Why the lab looks and behaves the way it does</h2>
          <p>Each choice below comes from published usability research; the right-hand column says where it shows up here.</p></div>
        <div className="tablebox"><table>
          <thead><tr><th>Principle</th><th>Source</th><th>In this lab</th></tr></thead>
          <tbody>{DESIGN.map(r => <tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section aria-labelledby="prov-t">
        <h2 id="prov-t">Where the numbers come from</h2>
        <ul>
          <li>The C++ program <code>peakmem</code> produced every recorded number: {D.meta.instances} graphs{secs ? `, a full run of ${Math.round(secs / 60)} minutes` : ''}. Seeds derive from names, so <code>peakmem run all --seed 1</code> regenerates every file byte for byte.</li>
          <li><code>guide/build.mjs</code> aggregates the CSV files (unit of analysis: the graph; seeds averaged first) and writes the data behind this page. Its toy simulator is checked against the C++ output each time it runs.</li>
          <li>The JavaScript port in the lab rebuilds every one of the 936 graphs with the identical hash, reproduces every heuristic peak and the exact solver's optimum, state count and work on 744 graphs, and its aggregation reproduces the thesis contrasts exactly at the full budget. These checks run with <code>npm test</code> in <code>lab/</code>.</li>
          <li>The live races use the pilot's methods and parameters but their own random seeds, so their digits differ from the recorded runs. GOMEA (E5, E7) is not ported; its recorded runs are shown.</li>
        </ul>
        <p className="note">Rebuild, from the project folder: <code>.\build.ps1</code>, <code>.\peakmem.exe selftest</code>, <code>.\peakmem.exe run all</code>, <code>node guide\build.mjs</code>, then in <code>lab</code>: <code>npm install</code>, <code>npm test</code> (port, engine, CLI), <code>npm run e2e</code> (the lab in a real browser), <code>npm run build</code>.</p>
      </section>
    </>
  );
}
