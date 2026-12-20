# Should Auto arrange the held full Board along the Wind's path before its Burst? (#271)

Research for map #205. Throwaway branch; never merged. It runs the #260 simulator
(`research/sushi-cook-tier-wind`, Auto's Cycle on the real rules module, planner and optimizer of
`feat/sushi-station-auto` at `d415532`), with one new step: between the last Cook of a Fill hold
and its Burst, the full Board is rearranged with Swaps (the park sort, `planPark`, so never a
Merge), then the Burst is played as before and Auto parks.

## Short answer

Yes, but by forecast, not by one fixed layout. No single arrangement wins on every account:

| Progress per unit of fuel, Fill hold at `c* - 4` (ADR 0015), against no arranging | Sample | late | early |
| --- | --- | --- | --- |
| descending along the Wind's path (one staircase, row-major) | **1.57x** | 0.96x | 1.04x |
| sawtooth (strictly descending runs, one sushi of each Tier per run) | 0.77x | 0.48x | **7.1x** |
| **by forecast**: forecast the Burst on {as is, descending, sawtooth}, play the best | **1.57x** | **1.07x** | 1.04x |

Medians of 6 seeds, 24 h, cap 25, beam width 16 (`runs/`, `table.md`). Arranging by forecast
never loses on any shape, costs 4-8 Swaps a Burst (descending alone 17-18, sawtooth 38-43) and
three Burst forecasts of about 1 s each on a full Board.

1. **Why the Parked layout cuts chains.** It puts the highest sushi on the Hot Plates of the
   green (leftmost) columns, row by row, and the rest after. So every row starts high and ends
   low, and the next row starts high again: a chain that reaches column 14 stops at the next
   row's column 0. This is what live pass 3 of #244 saw (4.1 lifts per Merge, longest chain 8).
2. **Descending wins where the high sushi are many distinct Tiers** (the Sample Save: Tiers
   45-58 one of each). Sorted along the Wind's path they form one long strictly descending run,
   and held lifts per Merge go from 5.2 to 5.8 (at `c*`: 5.0 to 7.1). On the late shape the
   high Tiers sit at the Tier limit (highest 63, limit 57), where a pair starts no chain, and
   descending gains nothing.
3. **Sawtooth wins on a small early Board** and loses elsewhere. On the early shape (30 Slots,
   highest 18, Cook tier 6) it makes 3x the Merges per Burst (12 against 4). The highest Tier
   climbs 20 -> 23 in 24 h, which raises the Tier limit, so more pairs start chains. The gain
   builds up over many Bursts (1.5x at 2 h, 2.3x at 6 h, 4x at 12 h). On the big Boards
   sawtooth splits the high run into short ones and halves Progress on the late shape.
4. **The forecast misses the early sawtooth gain.** One Burst's forecast ranks "as is" first on
   the early shape nearly every time (about 600 picks a run against 0-6 for sawtooth), and
   ranking by the highest Tier first does not change that. The gain is in the Bursts after.
   This is the open part: see "Left open".
5. **The Combo moves little.** Held Combos per Burst stay within 10% of no arranging under
   Priority Auto. A Combo-record Burst would rank its candidates by its own objective, Combo
   first.

## Method

`sim.ts` is the #260 simulator plus:

- `arrange` (a fixed layout): before each held Burst the full Board's Tiers, row-major over the
  owned Slots, are rearranged into `descending` or `sawtooth`, and the Swaps are `planPark` with
  an order whose i-th Slot wants the i-th highest Tier. Their count is `arrange drags / Burst`.
- `arrangeBest` (by forecast): each candidate (as is, descending, sawtooth) gets `planBurst`, the
  Burst forecast Auto already makes for the Fill hold, with Priority Auto's objective; the
  candidate whose forecast leaves the most Progress is played. `arrangeByHighest` ranks by the
  highest Tier left first.
- Per held Burst: Merges, lifts, Combo.

`timing.ts` times one forecast per candidate on each shape cooked full at `c* - 4`: 0.86-1.05 s
on the 100-Slot Boards, 80-90 ms on the early one; 13 Swaps for descending, 29-31 for sawtooth.

Run everything: `bash docs/research/sushi-arrange-burst-271/run-all.sh` (about 40 minutes on 12
cores), then `bun docs/research/sushi-arrange-burst-271/table.ts`.

## Not modelled

As in #260: time per drag, Combo Meter pacing, Copper, Shakers (Salt goes right before the
Burst, so the arrangement comes after it), upgrades bought during a run and the Fire rule. The
arrangement leaves the Hot Plates and green columns for the length of one Burst; the park after
it puts the bucks layout back, so bucks are not modelled as lost.

## Left open

- **What the early sawtooth gain is, and how Auto could see it.** The one-Burst forecast cannot,
  and ranking by the highest Tier did not help. A forecast over two or more Bursts (with the
  Cooks between them) may, or a rule keyed on the Board's size and the Tier limit. Only
  simulated on one early shape.
- **Live.** The rules module predicts every chain live (#265, #266), so the gain should hold. A
  held Burst after an arrangement is still to be seen in live pass 4 of #244.
