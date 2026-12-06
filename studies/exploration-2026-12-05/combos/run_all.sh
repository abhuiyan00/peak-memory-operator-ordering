#!/bin/sh
# usage: sh run_all.sh  (from WORK). 4 processes at a time; one process per (config, budget) so each has its own peak RAM.
cd "$(dirname "$0")"
mkdir -p res
CFGS="beam_search brkga_p32 lns_only_rndwin10 ga_keys_p32_rndwin10 ga_keys_rndwin10_seedheur ga_keys_rndwin10_seedbeam25 beam25_then_lns10 beam50_then_lns10 ga_keys_rndwin6 ga_keys_rndwin14 ga_keys_rndwin18 ga_keys_rndwin10_lexi lns_only_rndwin10_lexi brkga_p32_rndwin10"
for b in 1000 100; do for c in $CFGS; do echo "$c $b"; done; done |
  xargs -P 4 -L 1 sh -c './combo.exe run "$0" "$1" "res/${0}_${1}.csv" >> res/log.txt 2>&1'
echo ALLDONE >> res/log.txt
