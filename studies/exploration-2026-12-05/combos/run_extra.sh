#!/bin/sh
# usage: sh run_extra.sh  (from WORK). Seeds 3..7 for the closest contenders, into res/s38/.
cd "$(dirname "$0")"
mkdir -p res/s38
for b in 1000 100; do for c in ga_keys_rndwin10_lexi ga_keys_p32_rndwin10 brkga_p32_rndwin10 ga_keys_rndwin14; do echo "$c $b"; done; done |
  xargs -P 4 -L 1 sh -c './combo.exe run "$0" "$1" "res/s38/${0}_${1}.csv" 3 5'
