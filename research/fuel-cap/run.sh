#!/bin/sh
# One run per option and Board, 4 at once: run.sh "<kinds>" "<boards>" [seed]
cd "$(dirname "$0")/../.."
mkdir -p research/fuel-cap/logs-w0.09
for k in $1; do for b in $2; do echo "$k $b"; done; done | SEED=$3 xargs -P 4 -L 1 sh -c 'f=research/fuel-cap/logs-w0.09/$0${SEED:+@$SEED}-$1.log; [ -s "$f" ] && grep -q "cycles" "$f" && exit 0; [ -z "$SEED" ] && unset SEED; bun research/fuel-cap/cycle.ts $0 $1 > "$f" 2>&1'
echo done
