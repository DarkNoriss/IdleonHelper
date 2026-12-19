# Should Auto cook lower Tiers so the Wind lifts them, or fill the Board before a Burst? (#260)

Research for map #205. Throwaway branch; never merged. Everything runs on the real rules module
(`src/shared/sushi/rules.ts`), planner (`planner.ts`) and optimizer (`optimizer.ts`) of
`feat/sushi-station-auto` at `3f1b8f8`.

## Short answer

Yes, and by a lot, but the big win is the **hold**, not the staircase. Together, holding and
cooking 4 Tiers lower make **290x** today's Progress per unit of fuel on the Sample Save, **177x**
on the late account and **3.1x** on the early one.

1. **Fill the Board, then Burst** (today's Cook tier) beats today's "merge as sushi arrive" by
   **45x** Progress per unit of fuel on the Sample Save, **41x** on the late account and **1.24x**
   on the early one. A full Board has no gaps, so Wind chains reach the high Tiers: lifts per
   Cook go from 1.3 to 5.1 (Sample).
2. **Cooking lower on top of the hold** adds another **6.4x** (Sample, 4 Tiers lower), **4.3x**
   (late) and **2.5x** (early). The win grows with every Tier down that was tried (k = 0..6). The
   limit is time on the Game window, not Progress: each Tier down is 1.83x more Cooks per hour and
   about 2.3 drags per Cook.
3. **The supervisor's staircase** (each Cook one Tier under its left neighbour) and **mixed
   Tiers within one fill** lose to a plain lower Tier: 0.6-1.8x the hold at c*, against 1.9-6.4x
   for c*-2..c*-4. The Parked layout already sorts the Board into staircases each Cycle, so
   steering single Cooks adds nothing.
4. **Merging as sushi arrive with a lower Cook tier** (the second quote, without the hold) also
   beats today's rule on every shape (Sample 13x at c*-4, late 8.5x, early 2.6x), but far less
   than with the hold.
5. **The 25-lift cap** binds only for the staircase policies (chains of 26-34 without it), and
   changes no result beyond seed noise. Every winning policy stays under 25.

Best Cook policy, with Heat of the East Wind owned: **hold every Burst until the Board is full,
and Cook `c* - k`**, where `c*` is today's Tier (highest under the fuel cap and the max Cook tier)
and `k` is as deep as the time budget allows: 4 on all three shapes at a budget of about 120
Cooks per hour (about 107 Cooks and 250 drags an hour, 6-7 minutes of the Game window).

## Does a lower Cook pay for itself? (the fuel claim)

A Cook `k` Tiers under `c*` costs `1.83^k` less fuel but is worth `2^k` less Progress, so per unit
of fuel it is worth `(1.83/2)^k` of a `c*` Cook (`breakeven.ts`, exact costs):

| k | Progress per fuel vs a c* Cook | extra Wind lifts it must receive to tie |
|---|---|---|
| 1 | 0.915 | +0.13 |
| 2 | 0.837 | +0.26 |
| 3 | 0.766 | +0.38 |
| 4 | 0.701 | +0.51 |
| 6 | 0.587 | +0.77 |
| 8 | 0.491 | +1.03 |

(Early, c* = 10: +0.10, +0.20, +0.29, +0.34, +0.59, +1.00.) One lift doubles any sushi, so "the
Wind tiers it up for free" is only a win when the cheap sushi gets lifted more often than a `c*`
sushi would have been in its place.

What they really get (lifts below `c*` per Cook, medians of 6 seeds, 24 h):

| shape | today (c*) | hold c* | hold c*-2 | hold c*-3 | hold c*-4 | hold c*-6 |
|---|---|---|---|---|---|---|
| Sample | 0.01 | 0.01 | 1.02 | 1.63 | 2.19 | 3.04 |
| late | 0.05 | 0.09 | 0.86 | 1.53 | 2.06 | |
| early | 0.00 | 0.00 | 0.83 | 1.07 | 1.21 | |

Every lower Tier clears its break-even by 3-4x on a held Board. So the supervisor is right about
the fuel: the Cooks and their lifts up to `c*` alone ("Cooks + low lifts / fuel" below, the
bounded part of Progress) give 7.2 bare `c*` Cooks of Progress per `c*` Cook's fuel at `c*-4` on
the Sample, against 1.64 today.

But that is the small part. Most Progress comes from lifts of sushi at or above `c*` (2^50 and up
against 2^35 for a Cook). Lower Cook tiers fill the Board in fewer units of fuel, so there are
more full-Board Bursts per unit of fuel, and each lifts the high Tiers: high lifts per hour go
48 -> 123 -> 311 -> 740 (Sample, hold c*, c*-2, c*-4, c*-6).

## Results

Medians of 6 seeds (the Cook bonus is the only randomness), 24 h each, beam width 16. Headline:
**Progress per unit of fuel generated**, in bare `c*` Cooks (1 = what a `c*` Cook with no bonus
and no lift turns its fuel into). Per hour is the same ratio: no policy wastes more than 0.1% of
its fuel at the cap, so Progress per hour = Progress per fuel x fuel generation. `log2 high-lift`
is the base-2 log of the Progress per hour from lifts at or above `c*`, the least noisy read of
the heavy tail (+1 = twice as much).

| shape | policy | Progress / fuel | 2nd 12 h / fuel | Cooks + low lifts / fuel | lifts / Cook | high lifts / h | log2 high-lift / h | Cooks / h | drags / h | best Burst Combo |
|---|---|---|---|---|---|---|---|---|---|---|
| Sample | (a) today: merge as they arrive, c* | 1.2e3 | 18.5 | 1.64 | 1.29 | 12 | 48.4 | 9.5 | 20 | 2,972 |
| Sample | (b) hold, c* | 5.5e4 | 7.0e3 | 1.64 | 5.07 | 48 | 54.0 | 9.5 | 28 | 22,265 |
| Sample | hold, c*-1 | 1.1e5 | 1.3e5 | 1.76 | 4.79 | 79 | 55.0 | 17.5 | 42 | 24,489 |
| Sample | hold, c*-2 | 1.5e5 | 1.6e5 | 2.82 | 4.87 | 123 | 55.4 | 32 | 76 | 25,441 |
| Sample | hold, c*-3 | 2.2e5 | 1.4e5 | 4.52 | 5.11 | 204 | 56.0 | 59 | 137 | 27,080 |
| Sample | **hold, c*-4** | **3.5e5** | 3.1e5 | 7.17 | 5.09 | 311 | 56.6 | 107 | 249 | 30,615 |
| Sample | hold, c*-6 | 7.4e5 | 5.1e5 | 17.8 | 5.10 | 740 | 57.7 | 359 | 797 | 32,738 |
| Sample | (c) hold, staircase to c*-8 | 6.5e4 | 1.2e4 | 2.80 | 5.97 | 96 | 54.2 | 24 | 24 | 29,289 |
| Sample | (c) hold, staircase to c*-16 | 1.0e5 | 4.1e4 | 3.15 | 7.30 | 114 | 54.9 | 28 | 28 | 33,360 |
| Sample | (d) hold, mixed [c*,c*,c*-1,c*-2,c*-3] | 3.2e4 | 5.4e3 | 1.95 | 3.16 | 40 | 53.2 | 16 | 16 | 18,736 |
| Sample | merge as they arrive, c*-2 | 2.0e4 | 10.6 | 2.16 | 1.18 | 20 | 52.5 | 32 | 54 | 10,168 |
| Sample | merge as they arrive, c*-4 | 1.6e4 | 16.4 | 3.19 | 1.17 | 29 | 52.2 | 107 | 211 | 16,522 |
| late | (a) today | 153 | 8.8 | 1.93 | 0.92 | 8 | 51.5 | 9.5 | 21 | 2,157 |
| late | (b) hold, c* | 6.3e3 | 7.7e3 | 1.94 | 4.84 | 45 | 56.9 | 9.5 | 37 | 24,636 |
| late | hold, c*-1 | 1.1e4 | 8.9e3 | 1.85 | 5.38 | 92 | 57.6 | 17.5 | 55 | 27,050 |
| late | hold, c*-2 | 1.6e4 | 1.2e4 | 2.98 | 5.26 | 140 | 58.2 | 32 | 93 | 27,328 |
| late | hold, c*-3 | 1.9e4 | 1.9e4 | 4.80 | 5.13 | 211 | 58.5 | 59 | 161 | 26,511 |
| late | **hold, c*-4** | **2.7e4** | 1.8e4 | 7.49 | 4.87 | 303 | 59.0 | 107 | 272 | 26,583 |
| late | (c) hold, staircase to c*-8 | 4.9e3 | 2.9e3 | 2.26 | 4.61 | 56 | 56.5 | 16 | 15 | 28,428 |
| late | (c) hold, staircase to c*-16 | 5.6e3 | 2.5e3 | 2.27 | 5.04 | 59 | 56.7 | 16 | 15 | 31,073 |
| late | (d) hold, mixed | 3.6e3 | 2.2e3 | 2.15 | 3.35 | 45 | 56.0 | 16 | 14 | 23,917 |
| late | merge as they arrive, c*-2 | 722 | 11.2 | 2.43 | 1.14 | 19 | 53.7 | 32 | 52 | 6,418 |
| late | merge as they arrive, c*-4 | 1.3e3 | 15.5 | 3.52 | 1.11 | 29 | 54.6 | 107 | 217 | 18,990 |
| early | (a) today | 2.69 | 3.06 | 1.06 | 0.83 | 7.8 | 12.9 | 9.5 | 16 | 320 |
| early | (b) hold, c* | 3.34 | 3.60 | 1.06 | 1.04 | 9.9 | 13.4 | 9.5 | 18 | 518 |
| early | hold, c*-1 | 4.03 | 3.33 | 1.43 | 1.13 | 11.9 | 13.6 | 17.8 | 32 | 619 |
| early | hold, c*-2 | 6.27 | 7.05 | 1.96 | 1.30 | 15.7 | 14.3 | 33 | 58 | 641 |
| early | hold, c*-3 | 7.05 | 7.72 | 2.64 | 1.36 | 18.1 | 14.4 | 62 | 102 | 594 |
| early | **hold, c*-4** | **8.28** | 9.46 | 3.53 | 1.38 | 19.9 | 14.5 | 121 | 194 | 642 |
| early | (c) hold, staircase to c*-8 | 3.62 | 3.10 | 1.29 | 1.43 | 9.4 | 13.5 | 12 | 12 | 882 |
| early | (c) hold, staircase to c*-16 | 3.76 | 3.33 | 1.31 | 1.60 | 9.6 | 13.5 | 13 | 12 | 854 |
| early | (d) hold, mixed | 4.40 | 4.79 | 1.29 | 1.35 | 11.3 | 13.9 | 13 | 13 | 707 |
| early | merge as they arrive, c*-2 | 3.41 | 3.17 | 1.79 | 0.96 | 7.8 | 12.9 | 33 | 53 | 350 |
| early | merge as they arrive, c*-4 | 6.89 | 7.72 | 3.01 | 1.22 | 15.2 | 14.2 | 121 | 189 | 600 |

All rows with the 25-lift cap. Without it (`runs/*-1000.json`) the (b), (c) and (d) rows are
the same to the digit except "staircase to c*-16" (Sample 9.0e4 against 1.0e5, late 5.6e3, both
within seed noise), whose longest chain grows from 25 to 34. No other policy ever makes a chain of
25. The full table, every column and the no-cap rows: `bun table.ts`.

Other checks:

- Parking every Cycle (as Auto does) or not changes little: hold c* without the park is 6.1e4
  (Sample), 4.2e3 (late), 3.41 (early).
- Beam width 64 (the live `DEFAULT_BUDGET`) against 16 on the Sample, 3 seeds (`runs-w64/`):
  today 1.16e3 vs 1.2e3, hold c* 5.6e4 vs 5.5e4, hold c*-2 1.7e5 vs 1.5e5. Same ranking.
- Progress is heavy-tailed (one lift of a Tier 55 is worth a million Tier-36 Cooks), so single
  seeds swing by up to 3x and the first-half / second-half split is noisy; the ranking by
  `log2 high-lift / h` and by lifts per Cook is the same as by the headline in every shape.
- Knowledge and the Combo record (ADR 0013) point the same way: every held policy plays Bursts
  of Combo 18,000-34,000 against 2,000-3,000 today (the Combo multi is x13 at 2,000, x24 at 5,000
  and grows toward x101 past that), and a lower Cook tier makes 3-11x more Creations per hour.

## The account shapes

- **Sample**: the Sample Save (`docs/game-data/sample-save.json`): 100 Slots, 61 empty, highest
  Tier ever 60 (Tier limit 54), max Cook tier 36 = `c*`, fuel cap 2.68 `c*` Cooks, fuel generation
  9.46 `c*` Cooks an hour, Cook bonus 62%, all Fires green (no Charcoal), Wind owned, no Combo
  Meter.
- **late**: the Sample's Slots and Plates with every sushi 3 Tiers higher (top 63), highest Tier
  ever 63 (limit 57), max Cook tier 42, Cook bonus 90%, the same fuel shape in `c*` Cooks.
- **early**: 30 Slots (two rows), 10 sushi of Tiers 9-18 left from before the Wind, highest Tier
  ever 18 (limit 12), max Cook tier 10, Cook bonus 5%, no Fires lit, Wind just bought, the same
  fuel shape.

## The model (`sim.ts`)

- One Cycle as Auto plays it (`src/bun/scripts/world7/sushi-station/auto.ts`): Cook into the
  first empty Slot row-major while the fuel covers the Cook (the Cook comes out one Tier higher
  with the Cook bonus), then plan and carry out Bursts with Priority Auto's objective
  (`objectiveFor("auto")`, which counts Wind lifts and Slots freed for Cooks) until a plan gains
  nothing, repeat while Merges happen, then park (`parkedLayout`). A hold policy skips the Bursts
  while a Slot is empty.
- The rules are the module's: the Wind walks right from the Merge target only and wraps rows,
  lifts a sushi strictly lower than its left neighbour before any lift, stops at the first that is
  not or at an empty Slot, the Tier limit (highest ever minus 6) on the merged pair, Top Tier 64,
  the 25-lift cap or none.
- Fuel accrues at the shape's generation (with the Board's Charcoal), stops at the cap, and what
  overflows is counted as wasted against the policy. The next Cycle comes when the fuel covers the
  next Cook (at least 1 min, at most 60 min).
- Not modelled: time per Cook and per drag (fuel limits every policy; the Cooks and drags per hour
  are reported instead), Combo Meter pacing (the Sample has none), Copper, Salt and the other
  Shakers, upgrades bought during the run, and the Fire rule.

## Files

- `sim.ts`: the simulator, shapes and policies. `bun docs/research/sushi-cook-tier-wind/sim.ts
  <shape> <policy index> <cap> [hours] [seeds] [width]` prints one JSON line.
- `breakeven.ts`: the break-even lifts.
- `table.ts`: the table from `runs/*.json`.
- `runs/`, `runs-w64/`: one JSON per run. Runs stopped unfinished, for time: hold at c*-6 on the
  late and early shapes, hold at c*-8 on all three, and merge-as-they-arrive at c*-8 (about 1,200
  Cooks an hour, far past any time budget).
- `sample-stats.ts`: the Sample Save's station numbers.
