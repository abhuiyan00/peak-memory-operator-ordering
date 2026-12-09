#!/bin/sh
# Permutation screen. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3 (standard library only).
#   sh run.sh build      compile perm.exe (about 10 s)
#   sh run.sh selftest   rule port, every config on a small graph, determinism
#   sh run.sh screen     stage 1: all configs, 8 graphs x 3 seeds, 100 evaluations per op (about 6 min on 8 threads)
#   sh run.sh confirm    stage 2: the picked configs, 8 graphs x 3 seeds, 1000 evaluations per op
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o perm.exe perm.cpp ;;
  selftest) ./perm.exe selftest ;;
  screen)
    ./perm.exe run 100 3 res/screen_100.csv 2>&1 | tee res/screen_100_log.txt
    python analyse.py res/screen_100.csv res/screen_100 --pick 15 ;;
  confirm)
    ./perm.exe run 1000 3 res/confirm_1000.csv res/screen_100_pick.txt 2>&1 | tee res/confirm_1000_log.txt
    python analyse.py res/confirm_1000.csv res/confirm_1000 ;;
  *) echo "usage: sh run.sh build | selftest | screen | confirm"; exit 2 ;;
esac
