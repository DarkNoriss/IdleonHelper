# A held Burst's second Staircase starts where the whole Burst gains the most Progress

_Superseded by ADR 0121 for every **Burst** with Heat of the East Wind: the highest pair goes first, and no start is picked._

_Amends ADR 0039: under **Priority** Auto the **Combo** no longer decides where a held **Burst**'s second **Staircase** starts. #397 of map #323._

Under **Priority** Auto, the forecast that picked the **Arrangement** gets one more look before the **Burst** starts. The second **Staircase** is the first **Merge** onto a **Cook band** sushi other than the first one's target. Its start is compared with two others:

- the first **Cook band** pair after the first **Staircase**;
- the start whose longest **Wind chain** (the Wind cap, 25 lifts) ends at the **Board**'s last sushi.

From each, the **Staircase** is climbed to the **Tier limit** and the planner plays the rest of the **Burst**. The start whose whole **Burst** lifts the most Progress wins. The **Combo** is not weighed, and the planner's own start wins a tie. When another start wins, **Auto** plays that forecast's steps instead of planning its own.

The planner still scores each 8-**Merge** plan Combo first (ADR 0039), and the stop is still ADR 0048's, weighed on the forecast that is played. The Combo record **Priority**, Push tier and the **Bursts** that are not held stay as they were.

## Why

A plan is 8 **Merges** deep. In a run of equal **Cook band** sushi a **Merge** lifts one; at the step between the two **Cook band** Tiers it lifts two. So the planner starts the second **Staircase** at that step, wherever it lies. Soak 13's lay 20 **Slots** before the end of the **Board**: the chain ran out of sushi at 18 lifts, and 35 T35 lay before it, out of the Wind's reach. The higher start only pays about 25 **Merges** later, and a wider or deeper beam does not find it (#397).

The user's ruling on what "best" means: the **Combo** gives nothing in regular pushing unless the record is the target, so it must not decide there. ADR 0039 took Combo first as a stand-in for long chains. Over a whole **Burst** the lifts can be counted themselves, so the stand-in is not needed for the start. Inside a plan it still is, as measured below.

## Measured

The tools are on the throwaway branch `research/staircase-start`: `cycle.ts`, `summary.ts` and `family2.ts`. They run an hour of arranged held Cycles from each of the 9 complete recorded **Boards** of #324 on main 8a562ed, with the two-**Burst** stop, **Cook tier** 34 and the fuel cap of soak 11, scored by ADR 0038's yardstick at 4.33e18/h. One seed; its noise is 3-7 % a **Board**.

| start picked by              | plans scored | **Boards** | Progress/h | geo-mean vs main | wins | yardstick/h, geo-mean vs main | wins | best **Combo**, mean |
| ---------------------------- | ------------ | ---------- | ---------- | ---------------- | ---- | ----------------------------- | ---- | -------------------- |
| the planner (main)           | Combo first  | 9          | 1.93e19    | 1.00x            | –    | 1.00x                         | –    | 44,592               |
| **whole-Burst Progress**     | Combo first  | 9          | 2.13e19    | **1.105x**       | 8    | **1.078x**                    | 9    | 44,609               |
| whole-Burst **Combo**        | Combo first  | 9          | 2.08e19    | 1.080x           | 8    | 1.059x                        | 8    | 44,672               |
| the planner                  | no **Combo** | 9          | 1.95e19    | 1.016x           | 4    | 0.988x                        | 2    | 42,843               |
| whole-Burst Progress         | no **Combo** | 9          | 1.87e19    | 0.966x           | 3    | 0.942x                        | 3    | 43,690               |
| this **Burst** plus the next | Combo first  | 2          | 2.15e19    | 1.057x           | 2    | 1.056x                        | 2    | 46,242               |

- **Does the Combo cost Progress?** At the start, yes: picking by Progress beats picking by **Combo**. Inside a plan, no: with no **Combo** anywhere the station makes 13 % less Progress than with the rule chosen. "No **Combo**" is Priority Auto's held objective (ADR 0035) without its **Combo** record term.
- **How often it moves the start:** in 72 of about 147 arranged **Bursts**.
- **Following the forecast only while it climbs, or to the end of the Burst,** gave the same **Bursts** on the 3 **Boards** run both ways.

On soak 13's **Board**, whole-**Burst** forecasts, with only the number of T34 changed:

| T34       | start: planner → picked | lift Progress        | **Combo**       | this **Burst** plus the next |
| --------- | ----------------------- | -------------------- | --------------- | ---------------------------- |
| 0         | r3c0 → r3c1             | 1.44e18 → 1.73e18    | 43,450 → 40,049 | 2.59e18 → 3.10e18            |
| 8         | r6c0 → r4c14            | 8.60e17 → 1.73e18    | 26,376 → 40,329 | 1.15e18 → 3.10e18            |
| 17 (live) | r5c6 → r4c14            | 1.42e18 → 1.73e18    | 34,185 → 40,644 | 2.02e18 → 3.10e18            |
| 25        | r4c13 → r3c1            | 1.44e18 → 1.59e18    | 44,325 → 40,682 | 2.59e18 → 2.85e18            |
| 33        | r4c5 → r3c1             | 1.44e18, a hair more | 42,755 → 39,787 | 2.59e18 → 3.10e18            |
| 41        | r3c12 → r3c1            | 1.44e18, a hair more | 38,582 → 40,067 | 2.56e18 → 3.10e18            |
| 49        | r3c4 → r3c1             | 1.30e18 → 1.44e18    | 42,486 → 40,347 | 2.31e18 → 3.10e18            |
| 57        | r3c1 → r3c2             | 1.44e18, a hair more | 43,442 → 40,592 | 2.59e18 → 2.86e18            |

## Considered Options

- **Pick the start by the whole Burst's Combo**, as #397 first asked. Rejected by the user's ruling, and it gains less.
- **Drop the Combo from the plans too.** Rejected: 0.97x main's Progress an hour with the moved start, 1.02x without.
- **Pick by this Burst plus the next** (ADR 0048's sum). Rejected: no better on 2 **Boards**, for about 25 times the planning.
- **Try every start.** Not needed: on soak 13's **Board** the two starts tried were within 3 % of the best **Combo** of about 40.
- **Always start high.** Rejected: which of the two starts wins depends on where the **Cook band** step falls.
- **A wider or deeper beam.** Rejected: it does not find the start (#397).

## Consequences

- A held **Burst**'s **Combo** can be lower than the planner's own would be: 40,682 against 44,325 with 25 T34. A player who wants the record picks the Combo record **Priority**.
- Two more whole-**Burst** forecasts per held Cycle, about 0.4 s on soak 13's **Board** and 1 s on the Sample **Save**'s, in the planning worker with the **Arrangement**'s (ADR 0014).
- **Auto** replays the forecast's drags on the **Board** as read, so a cut chain or a dropped drag does not end the line. When a drag is no longer the **Merge** it was, the planner plays the rest of the **Burst**, and the log says so. The log also names the start picked, the planner's, and both **Bursts**' Progress.
- The Advisor still shows the planner's own **Burst**, and ADR 0048's forecast of the next **Burst** does not move its **Staircase**.
- Only the **Arrangement** picked gets the look; the pick itself still weighs the planner's own **Bursts**.
