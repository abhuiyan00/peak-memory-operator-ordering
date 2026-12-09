#!/bin/sh
# GP rule + beam search on 200-op graphs. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | selftest | run | analyse      (run: 100 and 1000 evals/op, 3 seeds)
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o gpb.exe gpb.cpp ;;
  selftest) ./gpb.exe selftest ;;
  run) for b in 100 1000; do ./gpb.exe run $b 3 res/gpb_$b.csv 2>&1 | tee res/gpb_${b}_log.txt; done ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | selftest | run | analyse"; exit 2 ;;
esac
