# A held Burst is played Combo first

_Amends ADR 0010 and 0013 on which objective plays a held **Burst** under **Priority** Auto, and ADR 0035, which left this question to map #323. Supersedes the `forRecord` switch of #252 for held **Bursts**. #334 of map #323._

_Superseded by ADR 0121 for every **Burst** with Heat of the East Wind: the highest pair goes first, not the **Combo**._

_Amended by ADR 0060: where a held **Burst**'s second **Staircase** starts is picked by the whole **Burst**'s Progress, not by the **Combo**. Inside each plan Combo first stands._

Under the **Fill hold**, **Priority** Auto plays every held **Burst** Combo first: each plan is searched with the Combo record **Priority**'s objective, the **Burst**'s **Combo** score first and Priority Auto's objective (ADR 0035, no Charcoal charge) as the tie-break. The held **Burst**'s **Arrangement** forecasts with the same objective (ADR 0018). Everything else about the Cycle stays:

- the **Consolidation**, the park and the Cooks;
- a **Burst** that is not held (Record hold or no hold), which keeps Priority Auto's objective and its record switch;
- Push tier, which holds no **Burst**;
- the Combo record **Priority**, which already plays Combo first.

The yardstick is still Priority Auto's own objective at the station's realized Progress per hour (ADR 0038). Combo first is how the planner reaches for that objective in a held **Burst**, not a new goal.

## Why

The planner scores the **Combo** and **Knowledge** at the fuel-only `progressPerHour`, about 2e5 times under the realized rate. Raising that scale made **Bursts** worse (ADR 0038), because the 8-deep beam cannot see the record step. A **Combo** point is `T+1` for every **Tier** created, lifts included. So a plan that scores the **Combo** first is a plan that builds long **Wind chains**. The station's **Progress** comes from those chains: a Cycle whose **Burst** lifts nothing above about T51 adds almost no **Progress**. Combo first is the whole-**Burst** view ADR 0038 asked for, and it is already in the code.

## Measured

The tools are on the throwaway branch `research/combo-first` (2f00574): `cycle.ts` and `summary.ts`. They run an hour of arranged held Cycles from each of the 9 complete recorded **Boards** of #324, on main 8f8eea6, as #333 did (`ARRANGE=1`, `TIME_MODEL=actions`: 64 s a Cycle, 0.82 s a **Merge**, 1.76 s a **Cook**). Two things change from #333:

- each plan in a **Burst** gets the **Combo** made so far, as **Auto** passes it;
- the best **Combo** moves up when a **Burst** passes it.

Scoring uses ADR 0038 at 4.33e18/h: **Progress**, plus the **Knowledge** of every **Creation** (**Cooks** included), plus the best **Combo**'s gain over the hour.

**At the recorded Cook tier** (34-36):

| option                                          | Merges | Progress/h | Knowledge/h | record gain/h | yardstick/h | geo-mean vs main | wins/losses | best Combo, mean | **Boards** past 35,373 | **Bursts** past 26k |
| ----------------------------------------------- | ------ | ---------- | ----------- | ------------- | ----------- | ---------------- | ----------- | ---------------- | ---------------------- | ------------------- |
| main (Priority Auto, record switch)             | 10,018 | 5.68e18    | 8.51e18     | 3.42e18       | 1.76e19     | 1.00x            | –           | 37,834           | 6                      | 42 of 117 (36 %)    |
| Priority Auto, no record switch                 | 10,023 | 5.55e18    | 8.45e18     | 3.16e18       | 1.72e19     | 0.98x            | 0/1         | 37,422           | 6                      | –                   |
| `comboObjective` (Combo, then lift Progress)    | 10,030 | 7.74e18    | 1.08e19     | 5.18e18       | 2.37e19     | 1.38x            | 8/1         | 41,815           | 8                      | 77 of 120 (64 %)    |
| **Combo record's objective** (Combo, then Auto) | 9,990  | 7.87e18    | 1.10e19     | 4.58e18       | 2.34e19     | 1.36x            | 8/1         | 40,934           | 7                      | –                   |

The two Combo-first objectives play the same **Burst**s on 8 of the 9 **Boards**. On 19-53 the bare `comboObjective` reached a better record. At the soak-5 rate of 7.3e18/h, Combo first is 1.39x and 1.36x.

**At Cook tier 33**, the tier the fuel set in 5 of soak 6's 10 Cycles. Every refill Cooks Tier 33, at the same time per **Cook**:

| option               | Progress/h | yardstick/h | geo-mean vs main at Tier 33 | wins/losses | **Bursts** past 26k |
| -------------------- | ---------- | ----------- | --------------------------- | ----------- | ------------------- |
| main at Tier 33      | 4.74e18    | 1.80e19     | 1.00x                       | –           | about 37 %          |
| Combo first, Tier 33 | 5.58e18    | 2.13e19     | 1.40x                       | 7/2         | 59 of 119 (50 %)    |

**The three questions of #334:**

- **Under-count or luck?** It is an under-count. Combo first wins on 8 of 9 **Boards**, and on 7 of 9 at Tier 33. Across about 120 **Bursts**, the share that passes 26k goes from about 36 % to 64 %. Soak 6 on main had 3 of 10 such **Bursts**, about what the bench predicts for main. Single **Boards** still swing both ways: 21-44 loses (0.60x) at the recorded tier and wins at Tier 33, while 14-44 and 20-15 do the reverse. That is which staircases a given hour forms, and the geo-mean holds at 1.38-1.40x either way.
- **Knowledge.** Combo first does not score **Knowledge**, yet it earns 27 % more of it, 1.08e19 against 8.5e18 an hour. Longer chains make more **Creations**. With the **Combo** first, the Knowledge-scoring tie-break changes nothing measurable.
- **Push tier and Progress.** Push tier holds no **Burst**, so nothing changes for it. A player who picked Auto for **Progress** gets 1.36x the **Progress** per hour from the lifts alone (7.74e18 against 5.68e18), and more of every other term in Auto's objective.

**The fuel shortfall of soak 6 does not change the answer.**

- Combo first makes the same **Merges** (10,030 against 10,018 an hour). So it frees and refills the same **Slots** and draws the same fuel.
- Soak 6's Cycles took 295 s on average. The time model predicts 282 s, so the fuel lowered the **Cook tier** but did not lengthen the Cycles.
- At the same Cycle time, Tier 33 instead of the recorded tier costs **Progress**: 0.83x for main and 0.72x for Combo first. By the yardstick it costs 0.94x and 0.90x.
- In soak 6, 4 of the 5 Cycles that Cooked Tier 33 lifted nothing above T51.

Whether **Auto** should Cook lower when the fuel runs short is a question for the **Cook tier** rule (ADR 0015, #298, #307). That rule was measured as **Progress** per unit of fuel, before held **Bursts** made the lifts the station's **Progress**. It is its own ticket on map #323.

## Considered Options

- **Keep Priority Auto's objective** (main). Rejected: 1.38x under its own yardstick.
- **Raise the planner's scale to the realized rate.** Rejected in ADR 0038 (0.62x).
- **`comboObjective` (Combo, then lift Progress)**, as #333 measured it. It is equal to the choice within 2 %, and the same on 8 of 9 **Boards**. The Combo record **Priority**'s objective is chosen because it is already how **Auto** plays a record **Burst**. It also keeps Priority Auto's objective, Knowledge included, as the tie-break.
- **Combo first only when the forecast beats the record** (the `forRecord` switch, main). It fires rarely: on 1 of 9 **Boards** in the bench, never in soak 6, where the forecast was 13-20k against 42,439. Where it fires it helps, which is this decision in small.

## Consequences

- A held **Burst** is played with the record **Burst**'s objective. It still keeps going until a plan makes no **Merge**, as the held **Burst** does today. It is not cut to the record **Burst**'s "one **Burst**". The log line names the objective as Combo first.
- The `forRecord` switch has nothing left to do for held **Bursts**. It stays for the Record hold (no Wind).
- The **Fill hold**'s forecast already plans Combo first, so its planned **Combo** is now a forecast of the objective the **Burst** is played with. It still forecasts on a **Board** before the **Arrangement**: in soak 6 it gave 13-20k where the **Bursts** reached 16-42k.
- **Unreached sushi** (#331) are judged by ADR 0038 as before. Combo first leaves 0.3-0.4 Cook-band sushi per **Burst**, the same as main, and 12.8-13.0 sushi at or under the **Tier limit** against 10.9.
