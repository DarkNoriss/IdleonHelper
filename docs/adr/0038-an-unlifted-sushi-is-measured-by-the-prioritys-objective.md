# An unlifted sushi is measured by the Priority's objective at the station's realized Progress per hour

_Supersedes ADR 0032's yardstick ("one lift past every such stop, as a share of the **Burst**'s Progress"). Amends ADR 0013 on which Progress per hour a measurement uses. #330 of map #323._

Leaving a sushi unlifted in a held **Burst** "costs nothing" only when this yardstick says so:

- **The worth is Priority Auto's own objective** (ADR 0010, 0013): **Progress**, plus the **Knowledge** of every **Creation**, plus the best **Combo**'s gain, each permanent bonus at `Progress per hour x Bonus horizon`.
- **Progress per hour is the station's realized rate**: the Progress the **Cycle summaries** of the last 24 hours gained, per hour. Wind lifts dominate it. It is not `progressPerHour`, which counts the fuel's **Cooks** only.
- **One Unreached sushi of Tier `T` is worth one lift**: its Progress `2^(T-1)`, the Knowledge EXP of a **Creation** of Tier `T+1` (more in a Lithium column), and `T+1` Combo points, which count only when they take the **Burst**'s Combo past the best **Combo**.
- **Not waste**: a held **Burst**'s **Unreached sushi**, each counted as one lift, add under **1 %** of what the **Burst** gained under the same objective. 1 % is a named parameter.
- **Comparing options** (a bench of Auto variants) uses the same objective over an hour of held Cycles, as #333 did, not one **Burst**: an unlifted sushi stays on the **Board** for the next Cycle.

The planner keeps its own scale. Its per-plan objective still turns Knowledge and the **Combo** into Progress at the fuel-only `progressPerHour`. Measured below, the realized scale makes the **Bursts** worse by this yardstick.

## Why

ADR 0032 measured a chain stop as a share of a **Burst**'s Progress alone. That makes a Cook-band lift about 2^-25 of a T60 lift. But the **Priority** also counts Knowledge and the best **Combo**. A lift of any **Tier** adds `T+1` to the **Combo**, near what a T60 lift adds. ADR 0013 says "a bonus that adds 1% to bucks for good counts like 1% of a day's Progress". With the Wind, a day's Progress is the lifts, not the **Cooks**.

The two rates, on 2026-12-21:

| Progress per hour                                                     | value         |
| --------------------------------------------------------------------- | ------------- |
| `progressPerHour` (fuel x Cook tier worth), the 9 recorded **Boards** | 1.7e13-3.4e13 |
| realized, 24 Cycle summaries 12:00-19:20 UTC (2.2 h)                  | 4.33e18       |
| realized, soak 5 of #244                                              | about 7.3e18  |

The fuel-only rate is about 2e5 times too small. At it, Knowledge and the **Combo** weigh next to nothing in a held **Burst**.

## Measured

The tools are on the throwaway branch `research/unreached-yardstick` (12a08df), on the 9 complete recorded held **Bursts** of #324. Each **Burst** is replayed from the **Board** of its first **Merge** with main's objective (ADR 0035, no Charcoal charge). Benches run 2026-12-21, 1-1.5 min each.

**What one lift is worth**, at the realized 4.33e18/h x 24 h (`worth.ts`; Knowledge from the 14:44 and 21:44 Saves):

| sushi lifted | Progress | Knowledge (pink column x2.2) | Combo past the record 42,439 |
| ------------ | -------- | ---------------------------- | ---------------------------- |
| T35          | 1.7e10   | 3.5e13                       | 2.5e16                       |
| T36          | 3.4e10   | 5.7e14-7.9e14                | 2.6e16                       |
| T40          | 5.5e11   | 6e12-4e13                    | 2.9e16                       |
| T45          | 1.8e13   | 1.6e15                       | 3.2e16                       |
| T50          | 5.6e14   | 0.7e15-1.2e15                | 3.6e16                       |
| T55          | 1.8e16   | 0                            | 4.0e16                       |
| T60          | 5.8e17   | 1.1e17-2.0e17                | 4.3e16                       |

One **Combo** point past 42,439 is worth 7.1e14 (9.5e14 past 35,373). 2,000 points past 42,439 add 1.3 % to all bucks for good, worth 1.4e18, about 20 minutes of the station's Progress.

Under the record, the **Combo** of a lift is worth 0, and a Cook-band lift is worth 3e13-8e14, mostly Knowledge. A replayed held **Burst** that stays under the record gains 0.9e17-2.1e17. So one Cook-band **Unreached sushi** costs 0.02-0.9 % of the **Burst**. A few are not waste. The 44 a **Burst** left before ADR 0035 were. The 0-2 soak 5 saw are not.

Past the record, a Cook-band lift is worth 2.5e16 in **Combo**, between the Progress of a T55 and a T56 lift. The two replayed **Bursts** past the record gain 7.7e18 and 8.6e18, so one Cook-band **Unreached sushi** costs about 0.3 %.

**The planner at the realized scale** (`burst.ts`, one **Burst** each, record 35,373). Total is under this yardstick:

| scale of the planner's objective   | Combo, sum | lift Progress | Knowledge | record gain | total  | **Bursts** past the record |
| ---------------------------------- | ---------- | ------------- | --------- | ----------- | ------ | -------------------------- |
| fuel-only `progressPerHour` (main) | 210,151    | 3.2e18        | 2.6e18    | 1.2e19      | 1.7e19 | 2                          |
| realized 4.33e18/h                 | 185,850    | 1.7e18        | 1.5e18    | 1.3e18      | 4.5e18 | 1                          |

The realized scale loses 0.62x by geo-mean and wins on 2 of 9 **Boards**. It even earns less Knowledge, the term it raises. The 19-20 **Board** falls from a Combo of 43,995 to 25,628 and loses its record. At that scale an 8-deep beam chases the Knowledge of the next few **Creations**. It cannot see the record until the **Combo** is near it.

## Considered Options

- **Progress alone (ADR 0032).** Rejected. It prices the **Combo** and Knowledge, which the **Priority** counts, at 0.
- **The objective at the planner's fuel-only scale.** Rejected as a yardstick. It is a planning heuristic, 2e5 times under the rate ADR 0013 names.
- **Raise the planner's own scale to the realized rate.** Rejected: 0.62x by this yardstick, measured above. How the planner should reach for the **Combo** is #334's question ("Should every held Burst be played Combo first?"), judged with this yardstick.
- **A per-Tier cut-off (Cook band = worth nothing).** Rejected. Under the record a Cook-band lift is worth up to about 1 % of a **Burst** in Knowledge. Past it, a Cook-band lift is worth about what a T55-56 lift is. A count by band cannot tell those apart.

## Consequences

- ADR 0032's "chain stops at T34-36 cost nothing" holds only as "a few cost under 1 %". A **Burst** that leaves dozens is waste, as ADR 0035 found. Its rules for fills and **Path holes** stand. They were measured as within noise, and this yardstick prices their stops higher only by the Knowledge and the **Combo** past the record.
- The per-**Burst** report of **Unreached sushi** (#331) gives their worth as a share of the **Burst**'s, and says "not waste" under 1 %. It needs the realized Progress per hour, which the **Cycle summaries** hold (`progressBefore`, `progressAfter`).
- #334 compares Combo first with today's objective by this yardstick, over an hour of held Cycles. The yardstick values the **Combo** past the record and the Knowledge that Combo first leaves out.
- The planner, the **Arrangement**'s forecasts and the Advisor keep the fuel-only scale. Nothing in the app changes with this decision.
