"""Exact peak-memory operator ordering with OR-Tools CP-SAT (a cumulative model).

usage: python cpsat_peak.py <graph.txt> [--time S] [--workers 3] [--hint order.csv] [--lb N] [--out order.txt]

Memory model (docs/experiment-design.md section 1): op v runs at step pos[v] (one op per step) and outputs one tensor of
size s(v); the tensor is live from pos[v] through the step of its last consumer (graph outputs stay live to the last
step); step memory = sum of live tensors; peak = max step memory. Model:
  pos[v] in [#ancestors, n-1-#descendants], AllDifferent(pos), pos[u] < pos[v] for every edge u -> v
  end[v] = max(pos[w] : w consumer of v), or n-1 for a graph output
  tensor v = interval [pos[v], end[v]] with demand s(v); Cumulative(tensors) <= peak; minimise peak
  peak >= --lb (a certified lower bound) and <= the peak of the --hint order, which is also given as a solution hint.
The returned order is re-simulated in plain Python: it must be legal and its peak must equal the reported peak.
"""
import argparse
import csv
import sys

from ortools.sat.python import cp_model


def read_graph(path):
    """The project's text format: '<name> <size> <input> ...' per line, inputs defined above, '#' starts a comment."""
    names, size, pred, index = [], [], [], {}
    with open(path) as f:
        for ln, line in enumerate(f, 1):
            tok = line.split('#', 1)[0].split()
            if not tok:
                continue
            if len(tok) < 2 or not tok[1].isdigit() or tok[0] in index or any(t not in index for t in tok[2:]):
                sys.exit(f'{path}:{ln}: bad line {line.strip()!r}')
            index[tok[0]] = len(names)
            names.append(tok[0])
            size.append(int(tok[1]))
            pred.append(list(dict.fromkeys(index[t] for t in tok[2:])))
    return names, size, pred


def simulate(size, pred, order):
    """Peak of an order (memory while a step runs = live tensors + the new output); raises on an illegal order."""
    n = len(size)
    if sorted(order) != list(range(n)):
        raise ValueError('order is not a permutation of the ops')
    left = [0] * n
    for p in pred:
        for u in p:
            left[u] += 1
    done, cur, peak = [False] * n, 0, 0
    for v in order:
        cur += size[v]
        peak = max(peak, cur)
        for u in pred[v]:
            if not done[u]:
                raise ValueError('illegal order')
            left[u] -= 1
            if left[u] == 0:
                cur -= size[u]
        done[v] = True
    return peak


def read_order(path, names):
    """An order written by `peakmem solve --out` (columns step,op,...)."""
    index = {nm: i for i, nm in enumerate(names)}
    with open(path) as f:
        rows = sorted(csv.DictReader(f), key=lambda r: int(r['step']))
    return [index[r['op']] for r in rows]


def solve(size, pred, time_limit=120.0, workers=3, hint=None, lb=0, log=False):
    n = len(size)
    succ = [[] for _ in range(n)]
    for v, p in enumerate(pred):
        for u in p:
            succ[u].append(v)
    anc = [0] * n  # ancestor sets as bitmasks (ops are not assumed to be listed in a legal order: files are)
    for v in range(n):
        for u in pred[v]:
            anc[v] |= anc[u] | (1 << u)
    n_desc = [0] * n
    for v in range(n):
        a = anc[v]
        while a:
            low = a & -a
            n_desc[low.bit_length() - 1] += 1
            a ^= low
    simple_lb = max(max(size[v] + sum(size[u] for u in pred[v]) for v in range(n)), sum(size[v] for v in range(n) if not succ[v]))

    m = cp_model.CpModel()
    lo = [anc[v].bit_count() for v in range(n)]
    pos = [m.new_int_var(lo[v], n - 1 - n_desc[v], f'pos{v}') for v in range(n)]
    m.add_all_different(pos)
    for v in range(n):
        for u in pred[v]:
            m.add(pos[u] < pos[v])
    ends, intervals = [], []
    for v in range(n):
        if succ[v]:
            e = m.new_int_var(max(lo[w] for w in succ[v]), n - 1, f'end{v}')
            m.add_max_equality(e, [pos[w] for w in succ[v]])
        else:
            e = n - 1  # graph output: live to the end
        ends.append(e)
        length = m.new_int_var(1, n, f'len{v}')  # interval sizes must be affine: the interval links start + size = end
        intervals.append(m.new_interval_var(pos[v], length, e + 1, f't{v}'))
    hint_peak = simulate(size, pred, hint) if hint else sum(size)
    peak = m.new_int_var(max(lb, simple_lb), hint_peak, 'peak')
    m.add_cumulative(intervals, size, peak)
    m.minimize(peak)
    if hint:
        step = {v: t for t, v in enumerate(hint)}
        for v in range(n):
            m.add_hint(pos[v], step[v])
            if succ[v]:
                m.add_hint(ends[v], max(step[w] for w in succ[v]))
        m.add_hint(peak, hint_peak)

    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = time_limit
    s.parameters.num_workers = workers
    s.parameters.log_search_progress = log
    status = s.solve(m)
    res = {'status': s.status_name(status), 'time_s': round(s.wall_time, 3), 'hint_peak': hint_peak if hint else -1,
           'simple_lb': simple_lb, 'lb_given': lb}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        order = sorted(range(n), key=lambda v: s.value(pos[v]))
        sim = simulate(size, pred, order)  # raises if the order is illegal
        obj = int(s.objective_value)
        assert sim == obj, f'recomputed peak {sim} != reported peak {obj}'
        res.update(peak=obj, bound=int(round(s.best_objective_bound)), order=order)
    else:
        res.update(peak=-1, bound=int(round(s.best_objective_bound)), order=[])
    return res


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('graph')
    ap.add_argument('--time', type=float, default=120.0, help='time limit in seconds (default 120)')
    ap.add_argument('--workers', type=int, default=3)
    ap.add_argument('--hint', help='order.csv from `peakmem solve --out`: solution hint and upper bound')
    ap.add_argument('--lb', type=int, default=0, help='certified lower bound on the peak (e.g. lb_trap)')
    ap.add_argument('--out', help='write the best order here, one op name per line')
    ap.add_argument('--log', action='store_true', help='print the CP-SAT search log')
    a = ap.parse_args()
    names, size, pred = read_graph(a.graph)
    hint = read_order(a.hint, names) if a.hint else None
    r = solve(size, pred, a.time, a.workers, hint, a.lb, a.log)
    print(f"{a.graph}: {len(size)} ops; status {r['status']}, best peak {r['peak']}, best bound {r['bound']}, "
          f"time {r['time_s']} s (hint peak {r['hint_peak']}, lower bound given {r['lb_given']}, simple {r['simple_lb']})")
    if r['order']:
        print('order (re-simulated: legal, same peak):', ' '.join(names[v] for v in r['order']))
        if a.out:
            with open(a.out, 'w') as f:
                f.write('\n'.join(names[v] for v in r['order']) + '\n')


if __name__ == '__main__':
    main()
