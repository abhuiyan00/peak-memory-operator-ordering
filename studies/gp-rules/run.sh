#!/bin/sh
# usage (Git Bash, from anywhere): sh run.sh build|selftest|sets|evolve|select|test|anchor|analyse
# Phases in this order; PREREGISTRATION.md fixes everything they do. Each phase appends its stdout to res/log.txt.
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
  *) echo "usage: sh run.sh build|selftest|sets|evolve|select|test|anchor|analyse" >&2; exit 2 ;;
esac
echo "$1: wall $(( $(date +%s) - t0 )) s" | tee -a res/log.txt
