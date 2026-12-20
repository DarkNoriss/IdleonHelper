# Why does a sawtooth Arrangement win on a small early Board, and how can Auto see it? (#274)

Research for map #205. Throwaway branch; never merged. It runs the #271 simulator (`sim.ts` here is
`docs/research/sushi-arrange-burst-271/sim.ts` with a per-Burst trace hook, a few new policies and
parametrised early shapes). Everything else is as in #271: Auto's Cycle on the real rules module,
planner and optimizer of `feat/sushi-station-auto`, ADR 0015's Fill hold at `c* - 4`, cap 25,
beam width 16, 24 h.

## Short answer

**Sawtooth wins on the early Board by accident: it gets the planner to Merge Stranded sushi.** A
sushi above the Tier limit (highest Tier ever minus 6) is never lifted by a Wind chain (a chain
only lifts sushi below its merged Tier, at most limit + 1), and a pair of them starts no chain. A
Merge on its own adds no Progress (`2^(t+1) = 2 * 2^t`). So Priority Auto's objective sees nothing
in Merging two of them, and they sit on the Board for good. Every chain makes sushi of at most
limit + 1, so they pile up exactly there. On the 30-Slot early Board 20 of 30 Slots are Stranded
after 2 h (a wall of Tier 13, then 14, then 15), each Burst has about 8 Slots to work in, and
makes 3.8 Merges. Sawtooth interleaves the Stranded sushi with the low ones, where Merging them
opens chains the planner can see within its depth. It merges them away, the highest Tier climbs,
and the Tier limit climbs with it.

**Auto sees it with a rule, not a longer forecast: after each held Burst, Merge every pair of
Stranded sushi, lowest Tier first (a Consolidation).** That alone beats sawtooth on the early Board
(13.9x against 7.1x), helps on every shape tried, and never loses. With ADR 0018's Arrangement by
forecast it is best everywhere:

| Progress per unit of fuel, against "hold, Cook c\*-4" (no arranging) | Sample | late  | early |
| --------------------------------------------------------------------- | ------ | ----- | ----- |
| sawtooth, always (#271)                                               | 0.77x  | 0.47x | 7.1x  |
| by forecast (ADR 0018)                                                | 1.59x  | 1.09x | 1.04x |
| **Consolidation**                                                     | 1.50x  | 1.20x | 13.9x |
| **by forecast + Consolidation**                                       | 3.35x  | 2.12x | 20.8x |

Medians of 6 seeds, 24 h (`runs/`, `table.md`). A Consolidation is 1-3 Merges a held Burst on the
Sample and late shapes, 1.3 on the early one. Its Merges also pay outside Progress: bucks per sushi
are `2.31^t` from Tier 16, so a Merge raises bucks by 15%; each is a Creation (Knowledge EXP).

## What causes it

Traced with `trace.ts` (seed 1, every 2 h; `trace-early-6.txt`, `trace-early-16.txt`, and 6 h of the big shapes in `trace-sample-6.txt`, `trace-late-6.txt`):

- **No arranging, early shape.** At 0 h the first Burst makes 16 Merges and leaves a row of 13s.
  At 2 h the Board is `18 17 14`, then 20 Tier-13 sushi, then `11 9 8 7 6 6 6` (limit 12), and the Burst
  makes 4 Merges with 1 lift each. At 14 h the limit is 14 and the wall is 19 Tier-15 sushi; it
  stays to 24 h. The highest Tier goes 18 -> 20 in 24 h.
- **Sawtooth, early shape.** The same wall forms, but the Arrangement puts it as `15 14 6 14 6 14 6
  ...`. At 4 h the planner Merges `15 16 14 14 15 14 14 15 16 17` (no lifts) to free the gaps the
  low runs need, which merges the wall up. The Board keeps 20+ working Slots, Bursts make 13.5
  Merges, and the highest Tier goes 18 -> 23.
- **The big Boards have it too.** On the Sample shape six Tier-60 sushi and a growing group at 58
  (limit 57) sit through every Burst; on the late shape twelve Tier-63 and up to 15 Tier-59 (limit
  58, highest 64 so the limit cannot rise). On 100 Slots they cost 10-30% of the Board, not 70%,
  which is why the gain is smaller there.

Two things in the objective hide it:

1. **A freed Slot is worth nothing under the Fill hold.** `autoProgress` counts a Merge's freed Slot
   only up to the Cooks the fuel on hand buys now. At a held Burst the fuel was just spent filling
   the Board, so it is about 0.
2. **The Tier limit is not in the objective.** A Merge that makes a new highest Tier raises the limit
   for every later Burst, and nothing values that.

## How far it reaches

Early shapes `early:<owned Slots>:<highest Tier ever>:<max Cook tier>`, `c* = 10`, Cook `c* - 4`, 4
seeds of 24 h (the 30:18 row is the #271 early shape with 4 seeds):

| owned Slots, highest | sawtooth | Consolidation | by forecast + Consolidation |
| -------------------- | -------- | ------------- | --------------------------- |
| 15, 14               | 1.30x    | 1.95x         | 2.58x                       |
| 15, 18               | 1.09x    | 1.18x         | 1.54x                       |
| 15, 26               | 1.45x    | 1.00x         | 1.45x                       |
| 30, 14               | 4.3x     | 10.8x         | 19.3x                       |
| 30, 18               | 6.5x     | 13.7x         | 23.2x                       |
| 30, 26               | 3.9x     | 4.8x          | 6.1x                        |
| 60, 14               | 0.84x    | 28.8x         |                             |
| 60, 18               | 0.93x    | 28.3x         |                             |
| 60, 26               | 0.59x    | 5.0x          |                             |
| 100, 14              | (stopped) | 34.9x        |                             |
| 100, 18              | 0.76x    | 34.8x         |                             |
| 100, 26              | 0.63x    | 7.9x          |                             |

- **Sawtooth's own gain is a small-Board effect.** It helps on 15-30 Slots and loses from 60 Slots
  up, as on the Sample and late shapes.
- **Consolidation's gain is a Tier-limit effect.** It is largest where the highest Tier sits close
  to the Cook tier (gap 4-8), because there the Stranded sushi are cheap Tiers that a few Bursts
  make, and each Consolidation Merge soon raises the limit. With the highest Tier 16 above the Cook
  tier, nothing reaches the limit for hours, so there is little to Consolidate (1.00x on 15 Slots,
  5-8x on 30-100 Slots as the Board grows into it). It grows with the Board, not against it: a big
  Board has more Stranded sushi to Merge and more chains that the higher limit opens.
- **Where the limit cannot rise** (highest Tier 64, the late shape) Consolidation still frees Slots:
  1.20x alone, 2.12x with the forecast.

## Can a forecast over more Bursts see sawtooth?

No, not at two or three Bursts. `forecastBursts: 2` forecasts each candidate's Burst, parks, Cooks the Board
full at the Cook tier and forecasts a second Burst on the same Arrangement. On the early shape (2
seeds, 12 h, `runs-12h/`): 1.60x against no arranging, against sawtooth's 4.35x, and it still picks
"as it is" in 95% of Bursts. The wall forms over several hours of Bursts, and two Bursts with the
objective's Progress cannot show it. Over three Bursts (`forecastBursts: 3`) it is 1.24x and picks
"as it is" in 97% of Bursts. The 24 h, 6-seed runs of both were stopped unfinished: at 23 Bursts an
hour with 6-9 Burst forecasts each they ran for hours, and the 12 h runs had already settled it.

Valuing a freed Slot as a Cook whatever the fuel (`slotWorth`) gets 8.2x on the early shape: it
fixes blind spot 1 but Merges every pair, cheap ones too, and does not aim at the limit. A Push tier
objective for the Burst gets 1.04x: Stranded pairs below the highest Tier do not change the highest
Tier, so it does not Merge them either.

## Method

- `sim.ts`: the #271 simulator with `onBurst` (the trace hook), `consolidate` (after each held
  Burst, before the park: repeatedly Merge the two leftmost sushi of the lowest Tier above the
  limit and below the Top Tier, with the rules module's `drag`, until none is left; each Merge may
  raise the highest Tier ever and so the limit), `forecastBursts`, `slotWorth`, `pushTier`, and
  `early:<slots>:<highest>:<maxCook>` shapes. Policies 22-28.
- `trace.ts`: prints every 1/12 of the run the Board as a Burst starts, each Merge with its pair
  Tier and lifts, and the Board it leaves.
- Runs of policies 6, 16 and 19 on the Sample and late shapes, and 19 on the early shape, are
  #271's (same code path).

Run everything: `bash docs/research/sushi-sawtooth-early-274/run-all.sh` (several hours on 12
cores; the 3-Burst forecast is the slowest), then `bun docs/research/sushi-sawtooth-early-274/table.ts`.

## Not modelled

As in #271: time per drag, Combo Meter pacing (whether the Consolidation Merges fall inside the
Burst's Combo window), Copper, Shakers, upgrades bought during a run and the Fire rule. Bucks and
Knowledge are not in the headline number; the Consolidation only adds to both.

## Left open

- **Live.** The rule rests on the Tier limit being checked on the merged pair (#207, game code) and
  on a pair above it starting no chain; both are confirmed. One Consolidation is still to be seen on
  the real Board in live pass 4 of #244.
- The 24 h, 6-seed runs of the 2- and 3-Burst forecasts, and sawtooth on `early:100:14:10`
  (stopped unfinished).
