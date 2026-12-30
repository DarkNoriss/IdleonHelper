# With the Wind a Burst Merges the highest pair first, while there is Fodder

_#828. Supersedes ADR 0039 (a held **Burst** is played Combo first) and ADR 0060 (the start of its second **Staircase**) for every **Burst** with Heat of the East Wind. Amends ADR 0048 (the stop stays, but both **Bursts** it weighs are played by this rule), ADR 0019 (a **Consolidation** may come before a **Burst**, and under Push tier) and ADR 0119 (the loop may end with pairs on a **Board** that is not full)._

The user's rules, for a **Burst** with Heat of the East Wind owned:

1. **The highest pair first.** Every **Merge** is of the pair with the highest **Tier** at or under the **Tier limit**, so a climb goes on with the pair it has just made, and the next one starts at the highest pair left. The target is the second sushi of that **Tier** along the **Wind chain**'s path, the source the first. It holds under every **Priority**. No planner search picks a **Merge**.
2. **The start.** A round Cooks until the **Board** is full or the fuel is out. Then its **Burst** starts when either holds:
   - **The Board is full**, however little **Fodder** that is. Only a **Merge** can free a **Slot** there, so a small **Board** that is mostly **Staircase** is not locked out.
   - **It is worth it**: a **Burst** on the **Board** now is worth at least 75 % of a **Burst** on the same **Board** cooked full. Both are forecast, sorted, in lift **Progress**.

   Else there is no sort and no **Burst**. The pairs are kept, the loop waits for fuel as before, or ends and says how many pairs are left.

   **When no Cook can ever be paid**, as one of the **Cook tier** set by hand costs more than the fuel cap, there is nothing to wait for. The **Burst** starts with any **Fodder** at all.

3. **The end.** **Fodder** is the sushi at or under the **Cook band**. A **Burst** ends with the **Merge** that lifts the last of it. On a full **Board** with none it makes one **Merge**, of the highest pair, and the round Cooks into the **Slot**.

**A pair above the Tier limit** starts no **Wind chain**, so its **Merge** spends no sweep and needs no **Fodder**. It is merged by a **Consolidation** under every **Priority**:

- before anything else, where no **Burst** starts and on a full **Board** with no **Fodder**. The **Slots** it frees are Cooked into, and the start is weighed again;
- before each **Burst** under Push tier, and before the **Merges** of a refused **Priority**, as those have no **Fill hold**;
- after the held **Burst** otherwise (ADR 0019).

Without the Wind nothing changes.

A full **Board** with no pair under the Top Tier has nothing to **Merge**. The loop ends, and its last line says that the **Board** is one full **Staircase** and that a **Slot** is to be bought. A lower **Cook tier** does not help, as no **Slot** is empty for it. On a small **Board** this comes soon, see Consequences.

**Lost presses are not a Board with nothing to do.** When the game took none of a round's last presses of the Cook button, with a **Slot** empty and fuel counted for a **Cook**, and the round made no **Cook** and no **Merge**, the loop plays another round. After 5 such rounds in a row (a `guess`; up to 15 presses, 3 a round) it ends, and its line names the presses. Without this rule 3 lost presses would end the **Run** with the pairs kept and the bar full.

The drags are planned 8 at a time, each time from the **Board** as read, so a lost drag or a cut chain does not change the order.

## Why

Each **Merge** spends one sweep of the Wind. A sweep is worth what it lifts, and most of the station's **Progress** is the lifts near the **Tier limit** (ADR 0048). The user saw a **Burst** climb from a T35 pair at the end of the **Board** while a long run of T36 lay under a whole **Staircase** T58 to T37, and saw 13 **Merges** go to a **Board** with one Cook on it and 51 empty **Slots**.

## Measured

### Whole Bursts

Forecasts, in lift **Progress**. "Two **Bursts**" is this one to its ADR 0048 stop plus the next. The **Board** is the user's shape: a **Staircase** T58 to T37, then T36 and T35, 95 sushi in all.

| T36 / T35 | **Cook tier** | before: Burst, two **Bursts** | rule 1 alone     | rules 1 and 3    |
| --------- | ------------- | ----------------------------- | ---------------- | ---------------- |
| 60 / 13   | 35            | 1.15e18, 2.31e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |
| 60 / 13   | 34            | 1.15e18, 2.02e18              | 1.73e18, 3.42e18 | 1.23e18, 2.88e18 |
| 50 / 23   | 35            | 1.73e18, 3.42e18              | 1.73e18, 3.45e18 | 1.23e18, 2.88e18 |
| 65 / 8    | 35            | 5.75e17, 1.73e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |
| 65 / 8    | 34            | 5.75e17, 1.44e18              | 1.73e18, 3.42e18 | 1.23e18, 2.88e18 |
| 70 / 3    | 35            | 1.73e18, 3.42e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |

- Rule 1 alone gains or ties on every one of them, up to 2.4x.
- Rule 3 costs about 16 % of the two-**Burst** forecast here: sweeps with no **Fodder** still lift the **Staircase**. Against the play before, both together gain on the 60 / 13 and 65 / 8 **Boards** (1.25x to 2.0x) and lose up to 16 % on the other two.
- The planner opened these **Boards** with a T36 pair too, but one further along the row, so its first chain left T36 behind it.

### An hour of held Cycles

The bench of ADR 0060 (branch `research/staircase-start`), from its 9 complete recorded **Boards**: **Cook tier** 34, one seed, its noise 3-7 % a **Board**. It differs from that run in using only the descending **Arrangement**, as the **Cook Script** does now.

| Bursts                       | Progress/h, geo-mean vs before | wins | range         | yardstick/h, geo-mean | wins | best **Combo**, mean |
| ---------------------------- | ------------------------------ | ---- | ------------- | --------------------- | ---- | -------------------- |
| before (ADR 0039, 0060)      | 1.00x (2.15e19)                | -    | -             | 1.00x                 | -    | 44,484               |
| rule 1                       | 1.022x                         | 8    | 0.97x - 1.15x | 0.989x                | 4    | 43,357               |
| **rules 1 and 3** (as built) | **1.036x**                     | 8    | 0.96x - 1.17x | 0.985x                | 3    | 42,675               |
| only the opening by rule 1   | 1.021x                         | 7    | 0.97x - 1.08x | 0.997x                | 4    | 43,812               |

So on these **Boards** it is close to a tie: 4 % more **Progress**, 1.5 % less by the yardstick, which also counts **Knowledge** and the record, and a 4 % lower best **Combo**. All of it is inside the noise of one **Board**; without the **Board** that gained most, the **Progress** gain is about 2 %.

### The start

Three benches, all with rules 1 and 3 and the ADR 0048 stop. "Any" is a **Burst** with any **Fodder** at all, as first built. "Count N" is **Fodder** of at least the smaller of N and half of the **Slots** the **Staircase** does not hold. "Ratio" is the rule built, at several shares. "Full only" never starts with a **Slot** empty.

**While the fuel keeps up, the start does not matter.** In the hour bench at the live station's pace (a Cook's fuel in 1.07 s, 5 seeds, 9 **Boards**) every fill ended on a full **Board**, so all rules played the same hour.

**With scarce fuel**, the same 9 recorded **Boards** and Saves, 48 h, a Run every 10 or 60 minutes, 5 seeds. The fuel is scaled to 120 s a Cook, so that it runs out (that pace is a `guess` of a station short of fuel, not a measured one). **Progress** an hour against the ratio 75 %; the noise is the standard error over the 45 pairs of runs. The yardstick of ADR 0038 differs by at most 0.03.

| start          | a Run every 10 min | a Run every 60 min |
| -------------- | ------------------ | ------------------ |
| any            | 0.03x              | 0.43x ± 0.03       |
| count 10       | 0.66x ± 0.01       | 0.64x ± 0.01       |
| count 20       | 0.74x ± 0.01       | 0.71x ± 0.01       |
| count 30       | 0.83x ± 0.01       | 0.79x ± 0.01       |
| ratio 50 %     | 0.90x ± 0.01       | 0.87x ± 0.01       |
| **ratio 75 %** | **1.00x**          | **1.00x**          |
| ratio 90 %     | 1.00x ± 0.01       | 1.02x ± 0.01       |
| full only      | 1.15x ± 0.01       | 1.18x ± 0.01       |

**Small Boards**, simulated: **Staircase** first, then **Cook band** sushi, 600 Cooks after a warm-up, 20 seeds, **Progress** a Cook against "any". A Run brings about 2, 8 or 25 Cooks. Generation is not modelled here, so waiting gains nothing by it.

| **Slots**, **Cook tier**, highest | Cooks a Run | count 20           | ratio 50 %         | ratio 75 %         | full only          | noise              |
| --------------------------------- | ----------- | ------------------ | ------------------ | ------------------ | ------------------ | ------------------ |
| 100, T34, T64                     | 2 / 8 / 25  | 6.05 / 1.14 / 1.03 | 6.14 / 1.17 / 1.03 | 6.14 / 1.16 / 1.04 | 6.32 / 1.17 / 1.01 | 0.06 / 0.02 / 0.01 |
| 60, T34, T64                      | 2 / 8 / 25  | 6.42 / 1.11 / 1.05 | 6.89 / 1.16 / 1.05 | 6.90 / 1.16 / 1.05 | 6.89 / 1.14 / 1.04 | 0.09 / 0.01 / 0.01 |
| 45, T34, T64                      | 2 / 8 / 25  | 5.73 / 1.06 / 1.00 | 6.42 / 1.07 / 1.01 | 6.42 / 1.07 / 1.01 | 6.07 / 1.08 / 1.02 | 0.05 / 0.01 / 0.01 |
| 34, T34, T64                      | 2 / 8 / 25  | 5.01 / 1.20 / 1.10 | 6.21 / 1.28 / 1.12 | 6.15 / 1.28 / 1.12 | 6.20 / 1.27 / 1.11 | 0.06 / 0.02 / 0.02 |
| 30, T34, T64                      | 2 / 8 / 25  | 3.12 / 1.15 / 1.06 | 3.71 / 1.17 / 1.08 | 3.70 / 1.17 / 1.09 | 3.68 / 1.18 / 1.08 | 0.08 / 0.02 / 0.02 |
| 30, T25, T45                      | 2 / 8 / 25  | 3.12 / 1.05 / 1.03 | 3.30 / 1.02 / 1.03 | 3.31 / 1.02 / 1.03 | 3.34 / 1.04 / 1.02 | 0.04 / 0.02 / 0.02 |
| 20, T20, T40                      | 2 / 8 / 25  | 1.59 / 1.11 / 1.04 | 1.94 / 1.15 / 1.06 | 1.91 / 1.16 / 1.05 | 1.89 / 1.15 / 1.06 | 0.04 / 0.03 / 0.03 |

- A ratio beats every count, or ties with it inside the noise. On a small **Board** all counts of 17 and up are the same rule, half of the **Slots**.
- "Full only" is best on the recorded **Boards** with scarce fuel. The gain there is likely the fuel the kept sushi make on the orange Fires (`guess`: it does not show where generation is not modelled). It is not built: the user asked for both starts.
- **How many Merges a full Board with no Fodder gets** (1, 2, 3, 5 or all) made no difference in play, as such a **Board** hardly comes up after its first **Burst**. On made-up ones of 7 to 30 **Slots** one **Merge** gives more **Progress** a Cook, and all pairs give more Cooks before the **Board** is one **Staircase**; the **Progress** in all is about the same.

**The live case of the issue**, the **Board** rebuilt from the Run log (20 T64, T60 to T37, three T36, a T35 and the Cook's T33, 51 **Slots** empty, **Cook tier** 34): 3.9e11 now against 1.15e18 on the full **Board**. No **Burst**. With 20 more Cooks it is 25 %, with 25 to 40 more 50 %, with 50 more 100 %.

**A count is a poor measure.** The **Staircase** T58 to T37 with spare T37 and **Fodder** T35 on a **Board** of 100 **Slots**, **Cook tier** 35; full is 1.44e18:

| **Fodder**        | 1      | 3      | 8      | 13     | 14     | 15     | 16     | 17     | 20     | 30     |
| ----------------- | ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ |
| with 6 spare T37  | 8.2e12 | 3.4e13 | 1.1e15 | 3.6e16 | 7.1e16 | 1.4e17 | 2.8e17 | 5.7e17 | 5.7e17 | 5.7e17 |
| with 20 spare T37 | 1.4e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 8.7e17 |
| with 40 spare T37 | 5.9e17 | 6.1e17 | 1.2e18 | 1.2e18 | 1.2e18 | 1.2e18 | 1.2e18 | 1.2e18 | 1.2e18 | 1.2e18 |

### What Fodder does not promise

**Fodder** is counted, not checked for a **Wind chain**'s reach. One stray T2 behind a **Staircase** T58 to T37 and many T37 counts, so a **Burst** can go on though none of its sweeps lifts it. Those sweeps still lift the **Staircase**, so they are not forbidden. The start covers a part of this: the ratio weighs what the sweeps lift, so with 20 T37 before the stray T2 a **Burst** is worth 40 % and waits. On a **Board** with 2 **Slots** empty and 75 more T37 it is worth 98 % and starts, and on a full **Board** it always starts.

## Considered Options

- **Only the opening is the highest pair, the planner plays the rest.** Equal to rule 1 or worse on the two-**Burst** forecast of the user's **Boards**, and no better in the hour bench.
- **Rule 1 without rule 3.** Better on the forecasts above, no better in the hour bench. Rejected: the user asked for both.
- **Keep the planner for the Combo record and Push tier Priorities.** Rejected: "always start with highest".
- **Start at a count of Fodder.** Rejected: see above.
- **Start with any Fodder**, as first built. Rejected: it played the live case.
- **Start on a full Board only.** Better with scarce fuel, see above. Left to the user.
- **Forbid a sweep that lifts no Fodder.** Rejected: it still lifts the **Staircase**.

## Consequences

- **A small Board becomes one full Staircase within minutes, and then Cooks stop until a Slot is bought.** Highest first turns a **Board** with no more **Slots** than there are **Tiers** from the **Cook tier** to T64 (about 31 at **Cook tier** 34) into one with no pair left. The play before this ADR left pairs, so it went on. It is more **Progress** sooner, and then none by **Cooks**. Simulated in the review of PR 832, one **Board** each:

  | **Board**                             | play     | rounds | Cooks | Progress |                |
  | ------------------------------------- | -------- | ------ | ----- | -------- | -------------- |
  | 20 **Slots**, **Staircase** of 18 + 2 | before   | 300    | 2,085 | 8.09e6   | still going    |
  |                                       | this ADR | 19     | 18    | 8.39e6   | ended, no pair |
  | 30 **Slots**, all pairs               | before   | 200    | 1,803 | 2.08e9   | still going    |
  |                                       | this ADR | 60     | 171   | 8.59e9   | ended, no pair |

  What more rounds of the play before would reach was not measured, and neither were the **Knowledge** and the bucks of the **Cooks** not made.

- A **Burst**'s **Combo** is lower than the planner's, also under the Combo record **Priority**, which with the Wind plays as Auto does. Push tier **Merges** the pairs above the **Tier limit** before each **Burst**, has no two-**Burst** stop, and else plays as Auto too.
- A whole **Burst** is planned in about 1 ms, where the planner took about 1 s and the stop's forecasts several. It still runs in the planning workers (ADR 0014).
- Both forecasts of the start take about 1 ms each, in the planning worker.
- In the **Limited mode** Cook does not wait for fuel, so a Run may end with its pairs kept. The next one goes on from there.
- **Fodder** is told by the **Cook tier** now on the fuel bar and the station's own Cook bonus: at **Cook tier** 34 a T36 is not **Fodder**, unless the bonus is over 100 %. With no Cook bonus only the **Cook tier** itself and lower is.
- The Advisor plans its **Burst** by the same rules, on the **Board** after its Cooks.
- The code of ADR 0060 is gone (`src/shared/sushi/staircase.ts`).
