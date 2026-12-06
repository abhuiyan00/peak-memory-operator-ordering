#!/bin/sh
# usage: sh run_mem.sh  (from WORK). Exact-DP RAM vs state cap, one beam pass RAM vs width, window cost vs k.
cd "$(dirname "$0")"
mkdir -p res
{
for id in randwire-n100-uniform-t00 randwire-n200-uniform-t00; do
  for cap in 10000 100000 500000 2000000; do echo "dp $id $cap"; done
  for w in 256 1024 4096 16384 65536; do echo "beam $id $w"; done
done
} | xargs -P 4 -L 1 ./combo.exe > res/mem_raw.txt
echo "kind,instance_id,cap_or_width,states,steps,max_layer_or_complete,exact_or_peak,opt_or_lb,x,time_s,ws_before_mb,peak_ws_mb,peak_commit_mb" > res/dp_beam_mem.csv
sort res/mem_raw.txt >> res/dp_beam_mem.csv
for k in 6 10 14 18 22 26 30; do echo $k; done | xargs -P 4 -I{} sh -c './combo.exe win {} res/win_k{}.csv' > res/win_log.txt
