#!/bin/bash
# Rerun everything (3 processes), then summarize. Usage: bash run.sh
cd "$(dirname "$0")"
S="layered-n50-skewed pumpkin-n50-uniform cells3-n50-uniform"
P2=""; for f in $S; do for t in 00 01 02 03 04; do P2="$P2 $f-t$t"; done; done
P1="file:googlenet.txt file:darts_imagenet.txt file:randwire_ws_small.txt"; for t in 00 01 02 03 04; do P1="$P1 randwire-n50-skewed-t$t"; done
node memmodel.mjs out_p1.csv reg_p1.csv $P1 2> log_p1.txt &
node memmodel.mjs out_p2.csv reg_p2.csv $P2 2> log_p2.txt &
LS=6000 node memmodel.mjs out_p3.csv reg_p3.csv randwire-n100-skewed-t00 randwire-n100-skewed-t01 randwire-n100-skewed-t02 2> log_p3.txt &
wait
node summarize.mjs > summary.txt
