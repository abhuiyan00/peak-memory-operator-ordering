#!/bin/sh
# sh make_hints.sh SEED [graphs/<id>.txt ...]   (run from studies/cpsat; default: every graph in graphs/)
# Runs `peakmem solve` on each graph: heuristics, certified bounds, the exact DP up to 500,000 done sets (the E8 cap),
# else its 4-method search portfolio at 100,000 evaluations per op and method, with the given seed. Keeps the best
# order over all seeds run so far as orders/<id>.csv (the CP-SAT hint); logs in solve_logs/<id>.txt (seed 1) or
# solve_logs/<id>.s<SEED>.txt.
set -e
seed=$1; shift
mkdir -p orders solve_logs
for f in ${@:-graphs/*.txt}; do
  id=$(basename "$f" .txt)
  log=solve_logs/$id$([ "$seed" = 1 ] || echo ".s$seed").txt
  ./peakmem.exe solve "$f" --cap 500000 --evals 100000 --seed "$seed" --out "orders/$id.tmp.csv" > "$log"
  new=$(sed -n 's/^best order: peak \([0-9]*\).*/\1/p' "$log")
  old=$([ -f "orders/$id.csv" ] && awk -F, 'NR > 1 && $4 > m { m = $4 } END { print m }' "orders/$id.csv" || echo 2000000000)
  if [ "$new" -lt "$old" ]; then mv "orders/$id.tmp.csv" "orders/$id.csv"; echo "$id: seed $seed improves the hint $old -> $new"; else rm "orders/$id.tmp.csv"; fi
done
