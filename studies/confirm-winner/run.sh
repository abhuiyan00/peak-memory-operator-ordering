#!/bin/sh
# Confirmation of the permutation-screen winner. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | graphs | primary | s1 | s2 | s3 | analyse
set -e
cd "$(dirname "$0")"
mkdir -p res
A=gakeys.sum.wr.s6
B=gakeys.peak.wr.s0
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o cw.exe cw.cpp ;;
  graphs) ./cw.exe graphs ;;
  primary) ./cw.exe run 1000 paid res/primary_1000.csv $A $B 2>&1 | tee res/primary_log.txt ;;
  s1) ./cw.exe run 100 paid res/s1_100.csv $A $B 2>&1 | tee res/s1_log.txt ;;
  s2) ./cw.exe run 1000 free res/s2_free_1000.csv $A $B 2>&1 | tee res/s2_log.txt ;;
  s3) ./cw.exe run 1000 paid res/s3_ablation_1000.csv gakeys.sum.wr.s5 gakeys.sum.wr.s0 gakeys.peak.wr.s6 gakeys.sum.w0.s6 2>&1 | tee res/s3_log.txt ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | graphs | primary | s1 | s2 | s3 | analyse"; exit 2 ;;
esac
