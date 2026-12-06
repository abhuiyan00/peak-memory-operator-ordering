Validation: 127/127 checks equal (memmodel A/D/Dpool; stock vs project simulate; none vs project exactOpt; all vs project exactOpt).

## Real graphs: peak as % of the stock peak (unfused, creation order)

| graph | alpha | stock | none | fuse-all | epilogue-only | joint LS | enum opt | fused edges (best) |
|---|---|---|---|---|---|---|---|---|
| googlenet | 0 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 |  | 3/36 |
| googlenet | 0.1 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 |  | 3/36 |
| googlenet | 0.25 | 3920 | 100.0 | 57.5 | 47.5 | 47.5 |  | 3/36 |
| googlenet | 0.5 | 3920 | 100.0 | 70.0 | 47.5 | 47.5 |  | 3/36 |
| darts_imagenet | 0 | 1764 | 100.0 | 75.1 | 100.0 | 75.1 | 75.1 | 1/4 |
| darts_imagenet | 0.1 | 1764 | 100.0 | 75.1 | 100.0 | 75.1 | 75.1 | 1/4 |
| darts_imagenet | 0.25 | 1764 | 100.0 | 83.3 | 100.0 | 83.3 | 83.3 | 1/4 |
| darts_imagenet | 0.5 | 1764 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0/4 |
| randwire_ws_small | 0 | 4541 | 73.7 | 73.7 | 73.7 | 73.7 | 73.7 | 0/8 |
| randwire_ws_small | 0.1 | 4541 | 73.7 | 73.7 | 73.7 | 73.7 | 73.7 | 0/8 |
| randwire_ws_small | 0.25 | 4541 | 73.7 | 73.7 | 73.7 | 73.7 | 73.7 | 0/8 |
| randwire_ws_small | 0.5 | 4541 | 73.7 | 73.7 | 73.7 | 73.7 | 73.7 | 0/8 |

## Synthetic groups: mean peak as % of stock; counts over the graphs of the group

| group | alpha | graphs | none | fuse-all | joint (best) | fuse-all > none | fuse-all > joint | joint < min(none, all) | LS = enum opt | mean fused / fusible |
|---|---|---|---|---|---|---|---|---|---|---|
| randwire-n50-skewed | 0 | 5 | 68.0 | 69.7 | 68.0 | 1 | 1 | 0 | 5/5 | 0.00 |
| randwire-n50-skewed | 0.1 | 5 | 68.0 | 69.9 | 68.0 | 1 | 1 | 0 | 5/5 | 0.00 |
| randwire-n50-skewed | 0.25 | 5 | 68.0 | 70.2 | 68.0 | 1 | 1 | 0 | 5/5 | 0.00 |
| randwire-n50-skewed | 0.5 | 5 | 68.0 | 70.6 | 68.0 | 1 | 1 | 0 | 5/5 | 0.00 |
| layered-n50-skewed | 0 | 5 | 73.6 | 73.8 | 73.6 | 1 | 1 | 0 | 5/5 | 0.00 |
| layered-n50-skewed | 0.1 | 5 | 73.6 | 74.0 | 73.6 | 2 | 2 | 0 | 5/5 | 0.00 |
| layered-n50-skewed | 0.25 | 5 | 73.6 | 74.4 | 73.6 | 2 | 2 | 0 | 5/5 | 0.00 |
| layered-n50-skewed | 0.5 | 5 | 73.6 | 75.0 | 73.6 | 2 | 2 | 0 | 5/5 | 0.00 |
| randwire-n100-skewed | 0 | 3 | 57.3 | 57.3 | 57.3 | 0 | 0 | 0 | 3/3 | 0.00 |
| randwire-n100-skewed | 0.1 | 3 | 57.3 | 57.3 | 57.3 | 0 | 0 | 0 | 3/3 | 0.00 |
| randwire-n100-skewed | 0.25 | 3 | 57.3 | 57.3 | 57.3 | 0 | 0 | 0 | 3/3 | 0.00 |
| randwire-n100-skewed | 0.5 | 3 | 57.3 | 57.3 | 57.3 | 0 | 0 | 0 | 3/3 | 0.00 |
| cells3-n50-uniform | 0 | 5 | 78.6 | 80.4 | 78.6 | 1 | 1 | 0 | 5/5 | 0.00 |
| cells3-n50-uniform | 0.1 | 5 | 78.6 | 80.4 | 78.6 | 1 | 1 | 0 | 5/5 | 0.00 |
| cells3-n50-uniform | 0.25 | 5 | 78.6 | 80.8 | 78.6 | 2 | 2 | 0 | 5/5 | 0.00 |
| cells3-n50-uniform | 0.5 | 5 | 78.6 | 82.3 | 78.6 | 3 | 3 | 0 | 5/5 | 0.00 |
| pumpkin-n50-uniform | 0 | 5 | 81.4 | 80.3 | 75.0 | 1 | 3 | 2 | n/a | 0.38 |
| pumpkin-n50-uniform | 0.1 | 5 | 81.4 | 81.8 | 75.0 | 1 | 3 | 2 | n/a | 0.37 |
| pumpkin-n50-uniform | 0.25 | 5 | 81.4 | 84.1 | 76.5 | 2 | 3 | 2 | n/a | 0.19 |
| pumpkin-n50-uniform | 0.5 | 5 | 81.4 | 88.8 | 78.1 | 4 | 4 | 2 | n/a | 0.37 |

## All graphs, by alpha: gain of the joint decision in percentage points of stock

| alpha | graphs with E > 0 | mean (none - joint) | mean (fuse-all - joint) | max (fuse-all - joint) | fuse-all > none | fuse-all > joint | LS = enum opt |
|---|---|---|---|---|---|---|---|
| 0 | 24 | 4.57 | 2.28 | 20.7 | 4 | 7 | 18/18 |
| 0.1 | 24 | 4.57 | 2.69 | 23.8 | 5 | 8 | 18/18 |
| 0.25 | 24 | 3.91 | 3.07 | 24.1 | 7 | 9 | 18/18 |
| 0.5 | 24 | 2.89 | 4.79 | 27.6 | 10 | 11 | 18/18 |

## Real graphs: edges in the best decision, and edges whose fusion would raise the peak

- **googlenet a=0** fused: conv1->pool1 [epilogue, stem]; conv2->pool2 [epilogue, stem]; 3b_concat->pool3 [epilogue, inception>transition]
  - adding one raises the peak: 3b_3x3_reduce->3b_3x3 +196 (peak at 3b_3x3_reduce..3b_3x3; live 3a_concat:784 3b_3x3_reduce..3b_3x3:588 3b_1x1:392); 3b_5x5_reduce->3b_5x5 +196 (peak at 3b_5x5_reduce..3b_5x5; live 3a_concat:784 3b_1x1:392 3b_3x3_reduce:392)
- **googlenet a=0.1** fused: conv1->pool1 [epilogue, stem]; conv2->pool2 [epilogue, stem]; 3b_concat->pool3 [epilogue, inception>transition]
  - adding one raises the peak: 3b_3x3_reduce->3b_3x3 +196 (peak at 3b_5x5_reduce; live 3a_concat:784 3b_3x3_reduce..3b_3x3:588 3b_1x1:392); 3b_5x5_reduce->3b_5x5 +196 (peak at 3b_3x3_reduce; live 3a_concat:784 3b_1x1:392 3b_3x3_reduce:392)
- **googlenet a=0.25** fused: conv1->pool1 [epilogue, stem]; conv2->pool2 [epilogue, stem]; 3b_concat->pool3 [epilogue, inception>transition]
  - adding one raises the peak: pool1->conv2_reduce +294 (peak at conv1..conv2_reduce; live conv1..conv2_reduce:784 input:588; scratch 784); conv2_reduce->conv2 +98 (peak at conv2_reduce..pool2; live conv1..pool1:784 conv2_reduce..pool2:588; scratch 588); 3b_3x3_reduce->3b_3x3 +196 (peak at 3b_5x5_reduce; live 3a_concat:784 3b_3x3_reduce..3b_3x3:588 3b_1x1:392); 3b_5x5_reduce->3b_5x5 +196 (peak at 3b_3x3_reduce; live 3a_concat:784 3b_1x1:392 3b_3x3_reduce:392)
- **googlenet a=0.5** fused: conv1->pool1 [epilogue, stem]; conv2->pool2 [epilogue, stem]; 3b_concat->pool3 [epilogue, inception>transition]
  - adding one raises the peak: pool1->conv2_reduce +1078 (peak at conv1..conv2_reduce; live conv1..conv2_reduce:784 input:588; scratch 1568); conv2_reduce->conv2 +686 (peak at conv2_reduce..pool2; live conv1..pool1:784 conv2_reduce..pool2:588; scratch 1176); 3b_3x3_reduce->3b_3x3 +196 (peak at 3b_5x5_reduce; live 3a_concat:784 3b_3x3_reduce..3b_3x3:588 3b_1x1:392); 3b_5x5_reduce->3b_5x5 +196 (peak at 3b_3x3_reduce; live 3a_concat:784 3b_1x1:392 3b_3x3_reduce:392)
- **darts_imagenet a=0** fused: stem0_conv1->stem0_conv2 [conv-conv, stem]
- **darts_imagenet a=0.1** fused: stem0_conv1->stem0_conv2 [conv-conv, stem]
- **darts_imagenet a=0.25** fused: stem0_conv1->stem0_conv2 [conv-conv, stem]
- **darts_imagenet a=0.5** fused: none
- **randwire_ws_small a=0** fused: none
- **randwire_ws_small a=0.1** fused: none
- **randwire_ws_small a=0.25** fused: none
- **randwire_ws_small a=0.5** fused: none

## Synthetic graphs where fuse-all is worse than the best decision: the edges that hurt

- randwire-n50-skewed-t03 a=0: all 315 vs best 283 (0/2 fused). v29->v30 (sizes 32->64) +32: peak at v29..v30, live v27:64 v29..v30:64 v9:32
- randwire-n50-skewed-t03 a=0.1: all 318.2 vs best 283 (0/2 fused). v29->v30 (sizes 32->64) +35.2: peak at v29..v30, live v27:64 v29..v30:64 v9:32, scratch 3.2
- randwire-n50-skewed-t03 a=0.25: all 323 vs best 283 (0/2 fused). v29->v30 (sizes 32->64) +40: peak at v29..v30, live v27:64 v29..v30:64 v9:32, scratch 8
- randwire-n50-skewed-t03 a=0.5: all 331 vs best 283 (0/2 fused). v29->v30 (sizes 32->64) +48: peak at v29..v30, live v27:64 v29..v30:64 v9:32, scratch 16
- layered-n50-skewed-t03 a=0: all 151 vs best 149 (0/4 fused). v43->v48 (sizes 1->8) +2: peak at v43..v48, live v36:64 v37:64 v40:8
- layered-n50-skewed-t03 a=0.1: all 151.1 vs best 149 (0/4 fused). v43->v48 (sizes 1->8) +2.1: peak at v43..v48, live v36:64 v37:64 v40:8, scratch 0.1
- layered-n50-skewed-t03 a=0.25: all 151.25 vs best 149 (0/4 fused). v43->v48 (sizes 1->8) +2.25: peak at v43..v48, live v36:64 v37:64 v40:8, scratch 0.25
- layered-n50-skewed-t03 a=0.5: all 151.5 vs best 149 (0/4 fused). v43->v48 (sizes 1->8) +2.5: peak at v43..v48, live v36:64 v37:64 v40:8, scratch 0.5
- layered-n50-skewed-t04 a=0.1: all 176.2 vs best 173 (0/5 fused). v29->v35 (sizes 32->32) +3.2: peak at v29..v35, live v28:64 v26:64 v29..v35:32, scratch 3.2
- layered-n50-skewed-t04 a=0.25: all 181 vs best 173 (0/5 fused). v29->v35 (sizes 32->32) +8: peak at v29..v35, live v28:64 v26:64 v29..v35:32, scratch 8
- layered-n50-skewed-t04 a=0.5: all 189 vs best 173 (0/5 fused). v29->v35 (sizes 32->32) +16: peak at v29..v35, live v28:64 v26:64 v29..v35:32, scratch 16
- cells3-n50-uniform-t00 a=0.5: all 35 vs best 34 (0/11 fused). no single edge hurts alone (only combinations do)
- cells3-n50-uniform-t01 a=0: all 32 vs best 28 (0/11 fused). v17->v22 (sizes 2->3) +1: peak at v20, live v10:8 v20:7 v13:5; v40->v44 (sizes 3->9) +4: peak at v43, live v34:7 v39:7 v35:6
- cells3-n50-uniform-t01 a=0.1: all 32 vs best 28 (0/11 fused). v17->v22 (sizes 2->3) +1: peak at v20, live v10:8 v20:7 v13:5; v40->v44 (sizes 3->9) +4: peak at v43, live v34:7 v39:7 v35:6
- cells3-n50-uniform-t01 a=0.25: all 32 vs best 28 (0/11 fused). v17->v22 (sizes 2->3) +1: peak at v20, live v10:8 v20:7 v13:5; v40->v44 (sizes 3->9) +4: peak at v43, live v34:7 v39:7 v35:6
- cells3-n50-uniform-t01 a=0.5: all 32 vs best 28 (0/11 fused). v17->v22 (sizes 2->3) +1: peak at v20, live v10:8 v20:7 v13:5; v40->v44 (sizes 3->9) +4: peak at v43, live v34:7 v39:7 v35:6
- cells3-n50-uniform-t03 a=0.25: all 25.75 vs best 25 (0/16 fused). v27->v32 (sizes 2->7) +0.5: peak at v27..v32, live v25:8 v27..v32:7 v21:4, scratch 0.5
- cells3-n50-uniform-t03 a=0.5: all 27.5 vs best 25 (0/16 fused). v27->v32 (sizes 2->7) +1: peak at v27..v32, live v25:8 v27..v32:7 v21:4, scratch 1
- pumpkin-n50-uniform-t00 a=0: all 31 vs best 30 (43/44 fused). v9->v10 (sizes 2->3) +1: peak at v37..v48, live v25..v36:8 v37..v48:8 v1..v12:6
- pumpkin-n50-uniform-t00 a=0.1: all 31.8 vs best 30 (42/44 fused). v40->v41 (sizes 1->8) +0.5: peak at v10..v12, live v37..v48:8 v25..v36:8 v13..v24:6, scratch 0.5
- pumpkin-n50-uniform-t00 a=0.25: all 33 vs best 31.25 (2/44 fused). v9->v10 (sizes 2->3) +3: peak at v9..v12, live v48:8 v36:8 v24:6, scratch 1.25
- pumpkin-n50-uniform-t00 a=0.5: all 35 vs best 32.5 (43/44 fused). v9->v10 (sizes 2->3) +2.5: peak at v25..v36, live v37..v48:8 v25..v36:8 v1..v12:6, scratch 4
- pumpkin-n50-uniform-t02 a=0.5: all 27.5 vs best 26 (0/44 fused). no single edge hurts alone (only combinations do)
- pumpkin-n50-uniform-t03 a=0: all 27 vs best 26 (0/44 fused). v47->v48 (sizes 1->3) +2: peak at v34, live v24:7 v33:7 v12:6
- pumpkin-n50-uniform-t03 a=0.1: all 27.8 vs best 26 (0/44 fused). v34->v35 (sizes 5->5) +0.5: peak at v34..v35, live v24:7 v33:7 v12:6, scratch 0.5; v47->v48 (sizes 1->3) +2: peak at v34, live v24:7 v33:7 v12:6
- pumpkin-n50-uniform-t03 a=0.25: all 29 vs best 26 (0/44 fused). v34->v35 (sizes 5->5) +1: peak at v24, live v23:8 v24:7 v12:6; v47->v48 (sizes 1->3) +2: peak at v34, live v24:7 v33:7 v12:6
- pumpkin-n50-uniform-t03 a=0.5: all 31 vs best 26 (0/44 fused). v34->v35 (sizes 5->5) +1: peak at v24, live v23:8 v24:7 v12:6; v35->v36 (sizes 5->5) +0.5: peak at v35..v36, live v24:7 v12:6 v34:5, scratch 2.5; v47->v48 (sizes 1->3) +2: peak at v34, live v24:7 v33:7 v12:6
- pumpkin-n50-uniform-t04 a=0: all 20 vs best 14 (40/44 fused). v2->v3 (sizes 1->4) +1: peak at v25, live v0:8 v1..v12:3 v38:2; v38->v39 (sizes 2->7) +1: peak at v37, live v0:8 v37:4 v1..v2:1
- pumpkin-n50-uniform-t04 a=0.1: all 20.9 vs best 14 (40/44 fused). v2->v3 (sizes 1->4) +1: peak at v25, live v0:8 v1..v12:3 v38:2; v25->v26 (sizes 1->7) +0.5: peak at v1..v2, live v0:8 v38:2 v25..v36:2, scratch 0.5; v38->v39 (sizes 2->7) +1: peak at v37, live v0:8 v37:4 v13..v24:1
- pumpkin-n50-uniform-t04 a=0.25: all 22.25 vs best 15.25 (40/44 fused). v2->v3 (sizes 1->4) +3: peak at v2..v12, live v0:8 v1:5 v2..v12:3, scratch 2.25; v25->v26 (sizes 1->7) +1: peak at v38..v48, live v38..v48:6 v37:4 v25..v36:2, scratch 2.25; v37->v38 (sizes 4->2) +3: peak at v37..v48, live v0:8 v37..v48:6 v2:1, scratch 2.25
- pumpkin-n50-uniform-t04 a=0.5: all 24.5 vs best 16.5 (38/44 fused). v10->v11 (sizes 2->4) +1: peak at v42..v48, live v42..v48:6 v2..v12:3 v26..v36:2, scratch 4.5; v25->v26 (sizes 1->7) +0.5: peak at v1, live v0:8 v1:5 v25..v36:2; v41->v42 (sizes 1->2) +0.5: peak at v1, live v0:8 v1:5 v38:2
