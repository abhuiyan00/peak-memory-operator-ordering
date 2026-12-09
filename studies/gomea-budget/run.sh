#!/bin/sh
# GOMEA with enough generations. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | selftest | run | analyse      (run: 1000, 3000 and 10000 evals/op, 3 seeds)
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o gb.exe gb.cpp ;;
  selftest) ./gb.exe selftest ;;
  run) for b in 1000 3000 10000; do ./gb.exe run $b 3 res/gb_$b.csv 2>&1 | tee res/gb_${b}_log.txt; done ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | selftest | run | analyse"; exit 2 ;;
esac
