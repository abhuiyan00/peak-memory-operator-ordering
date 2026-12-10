#!/bin/sh
# Pre-registered confirmation of round 2. Git Bash, from anywhere. Needs g++ (WinLibs, as build.ps1) and Python 3.
#   sh run.sh build | selftest | graphs | primary | secondary | analyse
set -e
cd "$(dirname "$0")"
mkdir -p res
case "$1" in
  build) g++ -std=c++20 -O2 -fopenmp -static -D_GLIBCXX_ASSERTIONS -Wall -Wextra -Wshadow -Wconversion -pedantic -o ci.exe ci.cpp ;;
  selftest) ./ci.exe selftest ;;
  graphs) ./ci.exe graphs ;;
  primary)
    ./ci.exe run 1000 res/p1000.csv gaW.f32 gaW.rs32 2>&1 | tee res/p1000_log.txt
    ./ci.exe run 10000 res/p10000.csv gomL.f32 gomL.ims gomLc.ims gomRc.ims gaW.rs32 2>&1 | tee res/p10000_log.txt ;;
  secondary)
    ./ci.exe run 100 res/s100.csv gaW.f32 gaW.rs32 2>&1 | tee res/s100_log.txt
    ./ci.exe run 10000 res/s10000.csv gaW.f32 gaW.ims.s0 gomUc.ims 2>&1 | tee res/s10000_log.txt ;;
  analyse) python analyse.py ;;
  *) echo "usage: sh run.sh build | selftest | graphs | primary | secondary | analyse"; exit 2 ;;
esac
