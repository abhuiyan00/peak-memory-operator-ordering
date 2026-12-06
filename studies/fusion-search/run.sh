#!/bin/bash
# Rerun everything (Git Bash, about 8 min, at most 2 processes): bash run.sh
cd "$(dirname "$0")"
# 1. memmodel itself on five graphs (validation reference next to its stored out_p*.csv; fsearch checks both)
node ../exploration-2026-12-05/memmodel/memmodel.mjs memmodel_rerun.csv memmodel_rerun_regions.csv \
  file:googlenet.txt file:darts_imagenet.txt randwire-n50-skewed-t03 cells3-n50-uniform-t01 pumpkin-n50-uniform-t03 2> log_memmodel.txt
# 2. joint fusion search
P1="file:googlenet.txt file:darts_imagenet.txt file:randwire_ws_small.txt"
for f in randwire-n50-skewed layered-n50-skewed; do for t in 00 01 02 03 04; do P1="$P1 $f-t$t"; done; done
P1="$P1 randwire-n100-skewed-t00 randwire-n100-skewed-t01 randwire-n100-skewed-t02"
P2=""; for f in cells3-n50-uniform pumpkin-n50-uniform; do for t in 00 01 02 03 04; do P2="$P2 $f-t$t"; done; done
node fsearch.mjs 1 $P1 2> log_1.txt &
node fsearch.mjs 2 $P2 2> log_2.txt &
wait
node summarize.mjs > summary.md
