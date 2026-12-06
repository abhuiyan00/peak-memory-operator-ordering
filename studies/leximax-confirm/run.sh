#!/bin/sh
# usage (Git Bash, from anywhere, after building combo.exe here): sh run.sh pilot|list|primary|s1000|wc
# At most 3 processes at a time. Every phase appends its stdout to res/log.txt.
set -e
cd "$(dirname "$0")"
A=ga_keys_rndwin10_lexi   # candidate: leximax acceptance
B=ga_keys_p32_rndwin10    # control: peak-only acceptance, same skeleton
mkdir -p res
t0=$(date +%s)
case "$1" in
  pilot)   # timing pilot on the exploration graphs (not confirmatory)
    mkdir -p res/pilot
    printf '%s\n' "$B 100 0 2" "$A 100 0 2" "$B 1000 0 1" "$A 1000 0 1" |
      xargs -P 3 -L 1 sh -c './combo.exe run explore "$0" "$1" "res/pilot/${0}_${1}.csv" "$2" "$3"' >> res/log.txt ;;
  list)    # fresh-graph manifest (selection rule applied inside the harness)
    ./combo.exe list fresh res/fresh_graphs.csv ;;
  primary) # confirmatory: 20 fresh graphs x seeds 0..9, 100 evals/op
    mkdir -p res/primary
    printf '%s\n' "$B" "$A" | xargs -P 2 -L 1 sh -c './combo.exe run fresh "$0" 100 "res/primary/${0}_100.csv" 0 10' >> res/log.txt ;;
  s1000)   # secondary S1: 1000 evals/op, seeds split in two blocks per method
    mkdir -p res/s1000
    printf '%s\n' "$A 0" "$A 5" "$B 0" "$B 5" |
      xargs -P 3 -L 1 sh -c './combo.exe run fresh "$0" 1000 "res/s1000/${0}_1000_s${1}.csv" "$1" 5' >> res/log.txt ;;
  wc)      # secondary S2: control at the candidate's wall time (per-graph budget from the primary runs)
    mkdir -p res/wc
    python analyse.py wc-budgets > res/wc/budgets.txt
    xargs -P 3 -L 1 sh -c './combo.exe run fresh '"$B"' "$1" "res/wc/${0}.csv" 0 10 "$0"' < res/wc/budgets.txt >> res/log.txt ;;
  *) echo "usage: sh run.sh pilot|list|primary|s1000|wc" >&2; exit 2 ;;
esac
echo "$1: wall $(( $(date +%s) - t0 )) s" | tee -a res/log.txt
