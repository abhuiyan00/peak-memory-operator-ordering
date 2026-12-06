// node xcheck.mjs e8_cpsat.csv [e8_cpsat_long.csv]   (run from studies/cpsat)
// Independent check of the CP-SAT orders: rebuilds each graph from its id with the lab's generator and re-simulates
// cpsat_orders/<id>[.long].txt with the lab's simulator (not the Python one in cpsat_peak.py). Exits 1 on any mismatch.
import { readFileSync } from 'node:fs';
import { graphFromId, isLegal, simulate } from '../../lab/src/core/graph.js';

const lines = f => readFileSync(f, 'utf8').trim().split(/\r?\n/);
let bad = 0;
for (const csv of process.argv.slice(2)) {
  const rows = lines(csv).slice(1).map(l => l.split(',')), col = lines(csv)[0].split(',').indexOf('peak');
  for (const r of rows) {
    const g = graphFromId(r[0]), index = new Map(g.name.map((nm, v) => [nm, v]));
    const order = lines(`cpsat_orders/${r[0]}${csv.includes('long') ? '.long' : ''}.txt`).map(nm => index.get(nm));
    const peak = isLegal(g, order) ? simulate(g, order) : -1;
    if (peak !== +r[col]) { bad++; console.log(`MISMATCH ${r[0]}: simulated ${peak}, reported ${r[col]}`); }
  }
  console.log(`${csv}: ${rows.length} orders checked`);
}
process.exit(bad ? 1 : 0);
