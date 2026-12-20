#!/usr/bin/env bash
# Every run of the #274 write-up: 24 h, cap 25, beam width 16. Runs of policies 6, 16 and 19 on the sample and late shapes, and policy 19 on the early shape,
# are copied from #271's runs/ (same code path).
cd "$(dirname "$0")/../../.."
D=docs/research/sushi-sawtooth-early-274
# 1. What fixes the early shape (6 seeds).
for pi in 6 16 22 23 24 25 26 27 28; do
  bun $D/sim.ts early $pi 25 24 6 16 > $D/runs/early-$pi.json &
done
# 2. Does the fix hold on the big Boards (6 seeds).
for s in sample late; do for pi in 24 25; do
  bun $D/sim.ts $s $pi 25 24 6 16 > $D/runs/$s-$pi.json &
done; done
wait
# 3. How far it reaches: owned Slots x highest Tier ever, max Cook tier 10 (4 seeds; policy 25 on 15 and 30 Slots only).
for n in 15 30 60 100; do for h in 14 18 26; do for pi in 6 16 24 $([ $n -le 30 ] && echo 25); do
  bun $D/sim.ts early:$n:$h:10 $pi 25 24 4 16 > $D/runs/early_${n}_${h}_10-$pi.json &
done; done; wait; done
# 4. Forecasts over 2 and 3 Bursts, short (2 seeds, 12 h).
for pi in 6 16 22 23; do
  bun $D/sim.ts early $pi 25 12 2 16 > $D/runs-12h/early-$pi.json &
done
wait
