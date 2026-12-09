#!/bin/sh
# usage (Git Bash, from anywhere): sh run.sh build|selftest|sets|evolve|select|test|anchor|analyse
#                                  then par-evolve|par-simplify|par-select|par-test|par-analyse (parsimony follow-up)
# Phases in this order; PREREGISTRATION.md and PREREGISTRATION-parsimony.md fix everything they do. Each phase appends its stdout to res/log.txt.
set -e
cd "$(dirname "$0")"
mkdir -p res
t0=$(date +%s)
case "$1" in
  build)    g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o gp.exe gp.cpp ;;
  selftest) ./gp.exe selftest | tee -a res/log.txt; python analyse.py selftest | tee -a res/log.txt ;;
  sets)     ./gp.exe sets res/evolve | tee -a res/log.txt ;;
  evolve)   # 30 GP runs and 30 random-search runs, population 500, 50 generations (RS: the same evaluation count)
    ./gp.exe evolve gp 0 30 res/evolve 500 50 | tee -a res/log.txt
    ./gp.exe evolve rs 0 30 res/evolve 500 50 | tee -a res/log.txt ;;
  select)   python analyse.py select | tee -a res/log.txt ;;  # writes res/rules.txt: commit it before `test`
  test)     ./gp.exe test res/rules.txt res/test | tee -a res/log.txt ;;
  anchor)   ./gp.exe anchor res/test 100 3 | tee -a res/log.txt ;;
  analyse)  python analyse.py ;;
  par-evolve)   # 30 runs at alpha 0.001 (confirmatory), 10 runs at each other alpha (exploratory sweep)
    ./gp.exe evolve gpp 0 30 res/parsimony/evolve 500 50 0.001 | tee -a res/log.txt
    for a in 0.0001 0.0003 0.003; do ./gp.exe evolve gpp 0 10 res/parsimony/evolve 500 50 $a | tee -a res/log.txt; done ;;
  par-simplify) ./gp.exe simplify res/rules.txt GP res/parsimony/gp_simplified.txt | tee -a res/log.txt ;;
  par-select)   python analyse.py select-parsimony | tee -a res/log.txt ;;  # writes res/parsimony/rules.txt: commit it before `par-test`
  par-test)     # test set 2 (confirmatory, fresh) and test set 1 regenerated (comparison)
    ./gp.exe test res/parsimony/rules.txt res/parsimony/test2 20261210 h | tee -a res/log.txt
    ./gp.exe test res/parsimony/rules.txt res/parsimony/test1 20261209 g | tee -a res/log.txt ;;
  par-analyse)  python analyse.py parsimony ;;
  *) echo "usage: sh run.sh build|selftest|sets|evolve|select|test|anchor|analyse|par-evolve|par-simplify|par-select|par-test|par-analyse" >&2; exit 2 ;;
esac
echo "$1: wall $(( $(date +%s) - t0 )) s" | tee -a res/log.txt
