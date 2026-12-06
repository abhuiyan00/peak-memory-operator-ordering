// node studies/cpsat/export.mjs <outdir> <graph id>...
// Writes each synthetic graph id (e.g. randwire-n100-skewed-t03) as <outdir>/<id>.txt in the format `peakmem solve`
// reads: one op per line, "<name> <size> <input> ...". Uses the lab's port of the C++ generators, so the graph is the
// same one results/instances.csv and results/e8_graphs.csv describe (their graph_hash is printed for checking).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { graphFromId } from '../../lab/src/core/graph.js';

const [outdir, ...ids] = process.argv.slice(2);
if (!outdir || !ids.length) { console.error('usage: node export.mjs <outdir> <graph id>...'); process.exit(2); }
mkdirSync(outdir, { recursive: true });
for (const id of ids) {
  const g = graphFromId(id);
  const lines = [`# ${id}: ${g.n} ops, ${g.edges()} edges, graph_hash ${g.hash()}`, '# exported by studies/cpsat/export.mjs from lab/src/core/graph.js'];
  for (let v = 0; v < g.n; v++) lines.push([g.name[v], g.size[v], ...g.pred[v].map(u => g.name[u])].join(' '));
  writeFileSync(join(outdir, id + '.txt'), lines.join('\n') + '\n');
  console.log(`${id}\t${g.n}\t${g.edges()}\t${g.hash()}`);
}
