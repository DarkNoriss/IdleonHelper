#!/usr/bin/env bash
# Every run of the write-up: 24 h, 6 seeds, cap 25, beam width 16.
cd "$(dirname "$0")/../../.."
for shape in sample late early; do
  for pi in 1 17 18 20 6 15 16 19 21; do
    bun docs/research/sushi-arrange-burst-271/sim.ts $shape $pi 25 24 6 16 > docs/research/sushi-arrange-burst-271/runs/$shape-$pi.json &
  done
done
wait
