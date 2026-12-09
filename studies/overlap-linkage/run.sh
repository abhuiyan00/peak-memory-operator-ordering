#!/bin/sh
# Linkage from lifetime overlap. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | selftest | mech | run | analyse      (run: 1000 and 10000 evals/op, 3 seeds)
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o ol.exe ol.cpp ;;
  selftest) ./ol.exe selftest ;;
  mech) ./ol.exe mech res/mech.csv ;;
  run) for b in 1000 10000; do ./ol.exe run $b 3 res/ol_$b.csv 2>&1 | tee res/ol_${b}_log.txt; done ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | selftest | mech | run | analyse"; exit 2 ;;
esac
