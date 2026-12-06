"""Drives the CP-SAT study; run from studies/cpsat with the venv's python.

  python run_study.py check                   # exporter check: solve_logs/*.txt vs results/instances.csv -> export_check.csv
  python run_study.py validate [--time 60]    # graphs with a known optimum, no hint            -> validation.csv
  python run_study.py main [--time 120]       # synthetic E8 graphs, hint = orders/<id>.csv      -> e8_cpsat.csv
  python run_study.py long ID... [--time 600] # longer runs on chosen E8 graphs                  -> e8_cpsat_long.csv
Graphs come from `node export.mjs graphs <id>...`, hints and logs from `peakmem solve graphs/<id>.txt --out orders/<id>.csv`.
"""
import argparse
import csv
import os
import re

from cpsat_peak import read_graph, read_order, solve

RES = '../../results'
VALIDATION = ['randwire-n50-uniform-t02', 'randwire-n50-skewed-t05', 'randwire-n50-shapes-t08', 'randwire-n50-skewed-t01',
              'layered-n100-skewed-t05', 'layered-n100-uniform-t05', 'layered-n200-shapes-t07', 'layered-n200-uniform-t00',
              'pumpkin-n100-shapes-t05', 'pumpkin-n100-uniform-t05', 'cells3-n100-skewed-t01', 'cells3-n200-uniform-t07',
              'cells3-n200-shapes-t02', 'cells3-n50-shapes-t02']


def table(path, key='instance_id'):
    with open(path) as f:
        return {r[key]: r for r in csv.DictReader(f)}


def e8_best():
    best = {}
    with open(f'{RES}/e8_runs.csv') as f:
        for r in csv.DictReader(f):
            p = int(r['best_peak'])
            if r['instance_id'] not in best or p < best[r['instance_id']][0]:
                best[r['instance_id']] = (p, r['method'])
    return best


class Out:
    """Appends one row per graph and flushes, so an interrupted run keeps what it finished."""
    def __init__(self, path, cols):
        self.f = open(path, 'w', newline='')
        self.w = csv.DictWriter(self.f, cols)
        self.w.writeheader()

    def row(self, r):
        self.w.writerow(r)
        self.f.flush()
        print(' '.join(f'{k}={v}' for k, v in r.items()), flush=True)


def check():
    inst = table(f'{RES}/instances.csv')
    out = Out('export_check.csv', ['instance_id', 'graph_hash_csv', 'graph_hash_export', 'ref_csv', 'ref_solve', 'opt_csv', 'opt_solve',
                                   'lb_trap_csv', 'lb_trap_solve', 'match'])
    for fn in sorted(f for f in os.listdir("solve_logs") if ".s" not in f):  # seed-1 logs only
        i, log = fn[:-4], open(os.path.join('solve_logs', fn)).read()
        heur = [int(x) for x in re.findall(r'^\s+(?:stock|bfs|dfs_rpo|post_sinks|greedy_delta|greedy_small)\s+peak (\d+)', log, re.M)]
        ref = min(heur[:5])  # best of all but greedy_small, as results/*.csv define ref
        opt = re.search(r'exact optimum (\d+)', log)
        opt = int(opt.group(1)) if opt else -1
        lbt = int(re.search(r'best certified (\d+)', log).group(1))
        h = re.search(r'graph_hash (\d+)', open(f'graphs/{i}.txt').readline()).group(1)  # written by export.mjs
        r = inst[i]
        match = (r['graph_hash'], int(r['ref']), int(r['opt']), int(r['lb_trap'])) == (h, ref, opt, lbt)
        out.row(dict(instance_id=i, graph_hash_csv=r['graph_hash'], graph_hash_export=h, ref_csv=r['ref'], ref_solve=ref, opt_csv=r['opt'], opt_solve=opt, lb_trap_csv=r['lb_trap'],
                     lb_trap_solve=lbt, match=match))


def validate(t):
    inst = table(f'{RES}/instances.csv')
    out = Out('validation.csv', ['instance_id', 'n', 'edges', 'opt', 'lb_trap', 'dp_states', 'status', 'peak', 'bound', 'time_s', 'same_opt'])
    for i in VALIDATION:
        r = inst[i]
        _, size, pred = read_graph(f'graphs/{i}.txt')
        s = solve(size, pred, t, 3, None, int(r['lb_trap']))
        out.row(dict(instance_id=i, n=r['n'], edges=r['edges'], opt=r['opt'], lb_trap=r['lb_trap'], dp_states=r['dp_states'], status=s['status'],
                     peak=s['peak'], bound=s['bound'], time_s=s['time_s'], same_opt=s['peak'] == int(r['opt'])))


def e8(ids, t, path):
    g8, best = table(f'{RES}/e8_graphs.csv'), e8_best()
    out = Out(path, ['instance_id', 'n', 'ref', 'lb_trap', 'e8_best', 'e8_best_method', 'hint_peak', 'status', 'peak', 'bound', 'time_s',
                     'gap_e8_pct', 'gap_cpsat_pct', 'bound_gain', 'new_best'])
    os.makedirs('cpsat_orders', exist_ok=True)
    for i in ids:
        r = g8[i]
        names, size, pred = read_graph(f'graphs/{i}.txt')
        s = solve(size, pred, t, 3, read_order(f'orders/{i}.csv', names), int(r['lb_trap']))
        with open(f'cpsat_orders/{i}.txt', 'w') as f:
            f.write('\n'.join(names[v] for v in s['order']) + '\n')
        lbt, b8 = int(r['lb_trap']), best[i][0]
        out.row(dict(instance_id=i, n=r['n'], ref=r['ref'], lb_trap=lbt, e8_best=b8, e8_best_method=best[i][1], hint_peak=s['hint_peak'],
                     status=s['status'], peak=s['peak'], bound=s['bound'], time_s=s['time_s'],
                     gap_e8_pct=round(100 * (b8 - lbt) / lbt, 1), gap_cpsat_pct=round(100 * (s['peak'] - s['bound']) / s['bound'], 1),
                     bound_gain=s['bound'] - lbt, new_best=s['peak'] < b8))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['check', 'validate', 'main', 'long'])
    ap.add_argument('ids', nargs='*')
    ap.add_argument('--time', type=float)
    a = ap.parse_args()
    if a.mode == 'check':
        check()
    elif a.mode == 'validate':
        validate(a.time or 60)
    elif a.mode == 'main':
        e8([i for i, r in table(f'{RES}/e8_graphs.csv').items() if r['family'] != 'net'], a.time or 120, 'e8_cpsat.csv')
    else:
        e8(a.ids, a.time or 600, 'e8_cpsat_long.csv')
