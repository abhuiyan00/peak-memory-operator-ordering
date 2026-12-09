#!/bin/sh
# Population sizing for GOMEA and the GA. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | selftest | run | analyse      (run: 1000 and 10000 evals/op, 3 seeds)
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o ims.exe ims.cpp ;;
  selftest) ./ims.exe selftest ;;
  run) for b in 1000 10000; do ./ims.exe run $b 3 res/ims_$b.csv 2>&1 | tee res/ims_${b}_log.txt; done ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | selftest | run | analyse"; exit 2 ;;
esac
