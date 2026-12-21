# A held Burst charges no Charcoal for the Slots its Merges free

_Amends ADR 0010 ("Merges in an orange column lose fuel, and the objective counts that loss") for held **Bursts**; #333 of map #323. The first decision of ADR 0035: the rest of map #323 (what an **Unreached sushi** costs, and how **Auto** reports it) adds to it._

Under the **Fill hold**, **Priority** Auto's objective counts no Charcoal loss for a **Merge**. This covers the held **Burst**, the **Arrangement**'s forecasts for it and the **Fill hold**'s own forecast. Everything else stays: the Wind lifts, the **Knowledge** term and the best **Combo** at the **Bonus horizon**, and a freed **Slot** worth a **Cook** when the fuel covers one. A **Burst** that is not held (no Heat of the East Wind) keeps ADR 0010's charge.

## Why

The charge billed each **Merge** in an orange column for the whole **Tier** its source took out of the Charcoal, at one hour of fuel generation. On the recorded **Boards** that is about 2e11 Progress, as much as 12 Wind lifts in the Cook band. A Cook-band staircase pays only from its 7th **Merge**, so the beam never held one long enough, and the live planner ended every held **Burst** about 40 **Merges** in, with 20-55 Cook-band sushi left unlifted (#327). That is the supervisor's "many merges while leaving sushis outside of HOTEW range".

Under the **Fill hold** that hour of fuel is not lost:

- **The fuel cap holds about 5 Cooks**: 4.3e10 of fuel, against 8.4e9 a Cook at Tier 35. A full **Board** makes that in about 15 s. While the **Board** is full, the fuel past the cap is lost whatever the Charcoal.
- **The freed Slots are cooked full by the next Cycle**, which starts within seconds. 54 of the 64 held Cycles of 2026-12-20/21 that made a **Burst** ended with the **Bottleneck** "none". So did 13 of the 14 that made 70 or more **Merges**, and those took 300 s on average.
- **The low Charcoal after a long Burst costs minutes, not an hour.** After the real 85-**Merge** **Burst** of 19:53:38, the fuel model gives 157 s to cook 85 **Slots** at Tier 33. **Auto** cooked 101 at Tier 33 in its 192 s Cycle.

So a held **Burst**'s Charcoal costs at most a lower **Cook tier** or a short wait in the next Cycle. The charge billed it as an hour of lost **Cooks**.

## Measured

The 9 complete recorded held **Bursts** (#324, `research/burst-corpus`), replayed from the **Board** of their first **Merge** with the real Fires. The tools are on the throwaway branch `research/charcoal-charge`.

**One Burst each** (`measure.ts`, 8 x 64, sums of 9):

| option                                                     | Combo   | Merges | Wind lifts | Progress of the lifts | Cook-band sushi left | fuel lost to the refill, as Progress |
| ---------------------------------------------------------- | ------- | ------ | ---------- | --------------------- | -------------------- | ------------------------------------ |
| today: charge per **Merge**, 1 h                           | 103,159 | 343    | 2,067      | 1.20e18               | 223                  | 3.8e12                               |
| keep the charge, beam 8 x 256                              | 138,184 | 451    | 2,753      | 2.00e18               | 187                  | 7.6e12                               |
| search with no charge, cut each plan where the charge says | 196,130 | 684    | 3,887      | 3.19e18               | 95                   | 3.2e13                               |
| **no charge**                                              | 209,260 | 781    | 4,127      | 3.19e18               | 7                    | 5.3e13                               |
| Combo first (reference)                                    | 255,987 | 746    | 5,208      | 3.27e18               | 2                    | 3.2e13                               |

The fuel lost counts the generation the refill makes below a full **Board**'s, Cooked from fuel 0. Even with no charge it is 1.7e-5 of the Progress gained. Bucks per hour of the parked **Board** move under 2% between options.

**An hour of held Cycles each** (`cycle.ts`, `ARRANGE=1`). Each Cycle runs the **Arrangement** by forecast, the **Burst**, the **Consolidation**, the park, then **Cooks** every empty **Slot**. Time is fitted to the 64 real Cycles: 64 s a Cycle, 1.76 s a **Cook**, 0.82 s a **Merge**, rms 62 s. Fuel is never waited for, as the real Cycles show.

| option        | Cycles | Merges | Progress/h | geo-mean Progress/h vs today | mean Combo of a Cycle | best Combo, mean of 9 | **Boards** past the record 35,373 | bucks multiplier for good, mean | Cook-band sushi left per **Burst** | sushi at or under the **Tier limit** left per **Burst** |
| ------------- | ------ | ------ | ---------- | ---------------------------- | --------------------- | --------------------- | --------------------------------- | ------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| today         | 218    | 6,787  | 3.0e18     | 1.00x                        | 8,086                 | 24,001                | 1                                 | 1.002x                          | 44.4                               | 63.0                                                    |
| **no charge** | 117    | 10,036 | 5.4e18     | 2.12x                        | 25,228                | 37,323                | 6                                 | 1.029x                          | 0.4                                | 10.8                                                    |
| Combo first   | 120    | 10,030 | 7.7e18     | 2.93x                        | 29,314                | 41,815                | 8                                 | 1.051x                          | 0.4                                | 12.8                                                    |

No charge wins on 7 of the 9 **Boards** and ties on 1 (21-07). The 19-53 **Board** loses 0.58x: its first **Burst** already made 60 **Merges** today.

**A bound against the decision.** The same hour was also run on 4 **Boards** with the **Cook tier** held at 35 and every **Cook** waiting for the **Board**'s own fuel, a fuel cost **Auto** does not pay because it lowers the **Cook tier**. No charge then makes 4-7 Cycles an hour against 31-44. Its Progress/h is 1.23x today's summed but 0.62x by geo-mean, because one **Board** (14-57) falls to 0.03x. It still reaches the record on 3 of the 4 **Boards**, against none today.

## Considered Options

- **Charge the Charcoal once per plan, on the Board the plan leaves.** Each plan was searched with no charge, then cut to the prefix the charged objective scores best. Rejected. When no prefix scores above zero, the **Burst** stops with the **Board** full. The next Cycle finds the same full **Board**, so it makes no **Burst** either: 8 of the 9 hours ended after 1-2 Cycles. The cut also still bills a cost that does not exist.
- **Keep the charge and let the beam carry negative Merge prefixes** (a 4x wider beam). Rejected. It reaches 66% of the no-charge Combo, still leaves 187 Cook-band sushi, and costs 4x the plan time. A quota of **Merges** or a deeper horizon would still score the staircase against a cost that does not exist.
- **Worth a freed Slot at one Cook as well.** That is the `slotsWanted` term with the fuel to cover it. Measured equal to no charge (209,217 Combo, 780 **Merges**), so it is left as ADR 0010 has it.
- **Combo first in every held Burst.** It scores higher still (2.93x Progress/h, 8 records). Whether **Auto** should play every held **Burst** for its **Combo** is its own question on map #323, not this decision.

## Consequences

- A held **Burst** makes about twice the **Merges** (about 85 on a 100-**Slot** **Board**) and leaves almost no Cook-band sushi unlifted. A Cycle takes about 5 minutes instead of 2-3, and Cooks about twice as many **Slots**.
- **The Parked layout** is chosen without the planner's objective, so it is unchanged. After the next fill the Charcoal is the same: 1,244 against 1,242 **Cooks** an hour of fuel.
- **The next Cycle's fill** has more **Slots** to Cook, at the low Charcoal a long **Burst** leaves. **Auto**'s **Cook tier** rule already lowers the **Cook tier** for that (Tier 33 after 19:53:38). With a **Cook rate budget** on (off by default), the fill takes longer, within the budget.
- The charge stays in ADR 0010 for **Bursts** that are not held, where fuel can still be the **Bottleneck**.
