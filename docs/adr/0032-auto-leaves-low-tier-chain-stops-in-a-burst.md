# Auto leaves low-Tier chain stops in a Burst: tail Path holes and equal-Tier rows

_Confirms ADR 0028's rule for keeping a fill; #317, soak 3 of #244._

_Amended by ADR 0038: a chain stop is measured by the Priority's objective at the station's realized Progress per hour, not as a share of Progress. A Cook-band stop costs up to about 1 % of a Burst, so a few cost nothing and dozens are waste. The rules below stand._

In soak 3, 691 simulated **Wind chains** stopped like this:

- 349 at a sushi of equal **Tier**, mostly in rows of T34/T35 **Cooks**;
- 228 at an empty **Slot**, 14 of them **Path holes** at chain-end **Tier** 35-37, 11 of those with a donor and no fill;
- 112 at a higher **Tier**.

The supervisor saw sushi the Wind could lift left out of chains, twice. The planner keeps doing what ADR 0028 says:

- **A fill is kept only when the plan with it beats the plan without it.** A tie or a near-tie does not win, at the end of a **Burst** or anywhere else.
- **One fill is tried per plan**, the first **Path hole** with a donor.
- **The Arrangement's candidates stay as ADR 0018 has them.** Nothing new is added against equal-**Tier** stops.

## Why

A chain stop costs at most what the chain would have lifted past it. At the Cook band that is almost nothing next to a **Burst**'s Progress, which comes from the high **Tiers**. A sushi of **Tier** `T` is worth `2^(T-1)`, so one T35 lift is about 2^-25 of one T60 lift.

## Measured

Whole held **Bursts** on 160 full 8-row **Boards** (Fill-hold shape, a guess):

- **The Board:** 20-40 parked sushi of T37-64, 5-20 of T35-36, the rest T34 **Cooks**. Sorted descending, then mixed by 40 short Swaps.
- **The Arrangement:** picked by forecast, as ADR 0018 does it. The picks were 80 descending, 52 sawtooth and 28 as it is.
- **The plans:** `HOLD_BUDGET`, with Priority Auto's Progress: the lifts plus each **Merge**'s freed **Slot** worth one T34 **Cook**.

Of 15,757 chains on main:

| stop                                                 | chains | one lift past every such stop, mean share of the **Burst**'s Progress |
| ---------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| equal **Tier**                                       | 12,051 | 0.94 % (max 10 %)                                                     |
| of which above T36                                   | 551    | 0.94 %: the T34-36 rows are worth nothing                             |
| empty **Slot**                                       | 2,726  |                                                                       |
| of which a **Path hole** with a liftable sushi after | 103    | 0.003 %                                                               |
| higher **Tier**                                      | 845    |                                                                       |

Variants against main. Geometric mean of the ratio of each **Burst**'s Progress, with the standard error:

| variant                                                         | **Boards**      | Progress       | **Bursts** better / worse / same |
| --------------------------------------------------------------- | --------------- | -------------- | -------------------------------- |
| a fill wins a tie                                               | 160, unarranged | 1.004x ± 0.042 | 22 / 25 / 113                    |
| up to 3 **Path holes** tried per plan, best kept                | 160, unarranged | 1.057x ± 0.028 | 8 / 1 / 151                      |
| up to 3 **Path holes** tried, the first fill that beats is kept | 160, arranged   | 1.003x ± 0.004 | 2 / 1 / 157                      |

Ties are common: 594 of the 1,121 fills found in these runs (the Arrangement forecasts included) were dropped on a tie, because the fill adds no lift within the plan. Taking them changes nothing measurable. Trying more holes gains on unarranged **Boards**. On an arranged **Board**, which is what a held **Burst** plays on, the gain is within noise. Each extra try is a beam search of up to about 1 s on a full **Board**, inside the **Combo** window. The bench does not count plan time, so it cannot see that cost.

## Considered Options

- **A fill wins a tie or a near-tie at the end of a Burst** (#317's question). Rejected: a tail **Path hole** at T34-36 is worth one low lift, 0.003 % of a **Burst**, and taking ties scored as noise.
- **Try more Path holes per plan.** Rejected for now: 1.003x on arranged **Boards** does not pay for up to two more searches in the **Combo** window. ADR 0028 rejected trying every hole for the same reason.
- **Break equal-Tier rows in the Arrangement or the planner.** Rejected: 95 % of equal-**Tier** stops are in the Cook band and worth nothing. The rest are bounded at 0.94 % of a **Burst**, and sawtooth, which already splits duplicates, is a candidate the forecast picks when it pays. An equal pair is also a **Merge** the beam already weighs.

## Consequences

- A soak will still see chains stop at T34-36 **Path holes** and rows of equal **Cooks** at the end of a **Burst**. That is this decision, not a bug. A chain stop worth reopening is one above the Cook band: a **Path hole** or equal pair above T36 that stays through two plans while a donor sits off every chain.
- Planning time per plan is unchanged: at most two beam searches.
