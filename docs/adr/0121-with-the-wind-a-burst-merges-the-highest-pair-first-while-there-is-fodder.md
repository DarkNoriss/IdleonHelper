# With the Wind a Burst Merges the highest pair first, while there is Fodder

_#828. Supersedes ADR 0039 (a held **Burst** is played Combo first) and ADR 0060 (the start of its second **Staircase**) for every **Burst** with Heat of the East Wind. Amends ADR 0048 (the stop stays, but both **Bursts** it weighs are played by this rule) and ADR 0119 (the loop may end with pairs on the **Board**)._

The user's two rules, for a **Burst** with Heat of the East Wind owned:

1. **The highest pair first.** Every **Merge** is of the pair with the highest **Tier** at or under the **Tier limit**, so a climb goes on with the pair it has just made, and the next one starts at the highest pair left. The target is the second sushi of that **Tier** along the **Wind chain**'s path, the source the first. It holds under every **Priority**. No planner search picks a **Merge**.
2. **No Fodder, no Merge.** **Fodder** is the sushi at or under the **Cook band**. A **Burst** ends with the **Merge** that lifts the last of it. A round whose **Board** holds none after its Cooks makes no **Merge** at all: no sort, no **Burst**, no **Consolidation**. The pairs are kept, the loop waits for fuel as before, or ends and says how many pairs are left and why.

A pair above the **Tier limit** starts no **Wind chain**, so it is not "the highest pair"; it is left to **Consolidation**, as before. Without the Wind nothing changes.

The drags are planned 8 at a time, each time from the **Board** as read, so a lost drag or a cut chain does not change the order.

## Why

Each **Merge** spends one sweep of the Wind. A sweep is worth what it lifts, and most of the station's **Progress** is the lifts near the **Tier limit** (ADR 0048). The user saw a **Burst** climb from a T35 pair at the end of the **Board** while a long run of T36 lay under a whole **Staircase** T58 to T37, and saw 13 **Merges** go to a **Board** with one Cook on it and 51 empty **Slots**.

## Measured

### Whole Bursts

Forecasts, in lift **Progress**. "Two **Bursts**" is this one to its ADR 0048 stop plus the next. The **Board** is the user's shape: a **Staircase** T58 to T37, then T36 and T35, 95 sushi in all.

| T36 / T35 | **Cook tier** | before: Burst, two **Bursts** | rule 1 alone     | rules 1 and 2    |
| --------- | ------------- | ----------------------------- | ---------------- | ---------------- |
| 60 / 13   | 35            | 1.15e18, 2.31e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |
| 60 / 13   | 34            | 1.15e18, 2.02e18              | 1.73e18, 3.42e18 | 1.23e18, 2.88e18 |
| 50 / 23   | 35            | 1.73e18, 3.42e18              | 1.73e18, 3.45e18 | 1.23e18, 2.88e18 |
| 65 / 8    | 35            | 5.75e17, 1.73e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |
| 65 / 8    | 34            | 5.75e17, 1.44e18              | 1.73e18, 3.42e18 | 1.23e18, 2.88e18 |
| 70 / 3    | 35            | 1.73e18, 3.42e18              | 1.73e18, 3.45e18 | 1.30e18, 2.88e18 |

- Rule 1 alone gains or ties on every one of them, up to 2.4x.
- Rule 2 costs about 16 % of the two-**Burst** forecast here: sweeps with no **Fodder** still lift the **Staircase**. Against the play before, both rules together gain on the 60 / 13 and 65 / 8 **Boards** (1.25x to 2.0x) and lose up to 16 % on the other two.
- The planner opened these **Boards** with a T36 pair too, but one further along the row, so its first chain left T36 behind it.

### An hour of held Cycles

The bench of ADR 0060 (branch `research/staircase-start`), from its 9 complete recorded **Boards**: **Cook tier** 34, one seed, its noise 3-7 % a **Board**. It differs from that run in using only the descending **Arrangement**, as the **Cook Script** does now.

| Bursts                       | Progress/h, geo-mean vs before | wins | range         | yardstick/h, geo-mean | wins | best **Combo**, mean |
| ---------------------------- | ------------------------------ | ---- | ------------- | --------------------- | ---- | -------------------- |
| before (ADR 0039, 0060)      | 1.00x (2.15e19)                | -    | -             | 1.00x                 | -    | 44,484               |
| rule 1                       | 1.022x                         | 8    | 0.97x - 1.15x | 0.989x                | 4    | 43,357               |
| **rules 1 and 2** (as built) | **1.036x**                     | 8    | 0.96x - 1.17x | 0.985x                | 3    | 42,675               |
| only the opening by rule 1   | 1.021x                         | 7    | 0.97x - 1.08x | 0.997x                | 4    | 43,812               |

So on these **Boards** it is close to a tie: 4 % more **Progress**, 1.5 % less by the yardstick, which also counts **Knowledge** and the record, and a 4 % lower best **Combo**. All of it is inside the noise of one **Board**; without the **Board** that gained most, the **Progress** gain is about 2 %.

### How little Fodder is little

The same **Staircase** with spare T37 and only so much **Fodder** (T35), **Cook tier** 35, lift **Progress** of the whole **Burst**:

| **Fodder**        | 0   | 1      | 2      | 3      | 5      | 8      | 13     | 20     | 30     |
| ----------------- | --- | ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ |
| with 6 spare T37  | 0   | 8.2e12 | 1.7e13 | 3.4e13 | 1.4e14 | 1.1e15 | 3.6e16 | 5.7e17 | 5.7e17 |
| with 20 spare T37 | 0   | 1.4e17 | 2.9e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 5.8e17 | 8.7e17 |

With one **Fodder** sushi the **Burst** on the first **Board** makes 6 **Merges** and lifts 22 sushi, of them 2 **Fodder**; on the second 20 **Merges** and 211 lifts. So one sushi of **Fodder** is enough to spend all the pairs. The rule as built is "none at all". It does **not** stop the case the user saw, where the one Cook was **Fodder**.

**Proposed, not built:** begin a **Burst** only with 20 **Fodder** sushi or more, and wait for Cooks until then. With 6 spare T37 that puts off only **Bursts** worth under a tenth of a full one. With 20 spare it also puts off one worth a full one at 3 **Fodder** sushi. So the number is a trade for the user to pick.

## Considered Options

- **Only the opening is the highest pair, the planner plays the rest.** Equal to rule 1 or worse on the two-**Burst** forecast of the user's **Boards**, and no better in the hour bench.
- **Rule 1 without rule 2.** Better on the forecasts above, no better in the hour bench. Rejected: the user asked for both.
- **Keep the planner for the Combo record and Push tier Priorities.** Rejected: "always start with highest".
- **A Fodder threshold above none.** Left to the user, see above.

## Consequences

- A **Burst**'s **Combo** is lower than the planner's, also under the Combo record **Priority**. The **Priority** still picks nothing else in a **Burst** with the Wind.
- A whole **Burst** is planned in about 1 ms, where the planner took about 1 s and the stop's forecasts several. It still runs in the planning workers (ADR 0014).
- A full **Board** with pairs and no **Fodder** can neither Cook nor Merge, so the loop ends there with the pairs kept.
- **Fodder** is told by the **Cook tier** now on the fuel bar: at **Cook tier** 34 a T36 is not **Fodder**.
- The Advisor plans its **Burst** by the same rules, on the **Board** after its Cooks.
- The code of ADR 0060 is gone (`src/shared/sushi/staircase.ts`).
