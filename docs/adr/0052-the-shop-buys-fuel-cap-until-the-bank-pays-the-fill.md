# The shop buys fuel cap until the bank pays the fill

_Amended by ADR 0119: one held Burst a Cycle stands, and the Cook Script does not shop. The fuel cap term is part of the Upgrade Script's pick._

_Adds a term to ADR 0012's shop pick, and bounds a **Cycle** under the **Fill hold** (ADR 0015, 0018) to one held **Burst**. #361 of map #323, from the #244 soak 12._

With Heat of the East Wind owned and no **Cook rate budget**, **Auto** is always under the **Fill hold**. For this case:

- **The shop values the fuel cap by the fill it shortens.** A **Fuel bank** (the fuel on hand when a fill starts) that covers the whole fill leaves nothing to wait for. A level of any Fuel Capacity row is worth the `Δln` of the Cycles an hour it adds:
  - fuel a fill needs: `need = N * fuelCost(Cook tier)`, `N` the **Cooks** of a held Cycle;
  - fuel banked: `bank = min(cap, g * R)`, `g` the fill's generation (ADR 0040) and `R` the Cycle's seconds outside the fill;
  - seconds a Cycle: `R + max(0, need - bank) / g`.

  `N` and `R` are the medians of the last 10 held Cycles in the recent **Cycle summaries**, else (under 3 of them) 60 **Cooks** and 110 s. A summary keeps how long its fill waited on fuel (`fillWaitMs`), and `R` is the rest of the Cycle. The term is 0 once the bank covers the need, so the shop stops there by itself. It is 0 without the Wind and in the limited mode.

- **One held Burst a Cycle.** The **Cooks** right after a held **Burst** still go in, as far as the fuel pays for them. When they fill the **Board**, the Cycle goes on to its park and shop, and the next Cycle starts at once and plays the next **Burst**, arranged and with its stop (ADR 0018, 0048).
- **Fuel stays the Bottleneck under the Fill hold,** for the Fires and the shop's terms, also when a Cycle ends on a full **Board**: the next **Burst** frees about 60 **Slots**.
- **The rest stands:** the **Cook tier** pick (ADR 0050), no **Cook** inside a **Burst**, and the two-Burst stop (ADR 0048).

## Why

**The cap is nearly free, and nothing buys it.** Soak 12's account makes about 2.4e36 bucks an hour. It holds Fuel Capacity V at Lv 4, and the next level costs 1.15e25. Six times the cap costs 2.1e34, about 30 seconds of bucks. The shop scores Progress an hour by the fuel generated (`cookProgressPerHour`), which counts no loss at the cap, so every Fuel Capacity level gains 0 and is never picked.

**The loss is most of the fuel.** 13 of soak 12's 14 Cycles started at the 44.8B cap. On the bench a Cycle generates about 6.4e11 fuel, Cooks 2.9e11 and loses 3.5e11. The fuel is at the cap 53 % of the hour.

**The fill waits on fuel alone.** Live, **Auto** makes a **Cook** in 0.08 s when the fuel is there: 11-13 **Cooks** in 0.5-1.1 s, in all 14 rounds after soak 12's **Bursts**. The 0.75-0.9 s that ADR 0050 took for the **Game window**'s pace was the fuel's pace. So a fill that the bank pays for in full takes seconds, against 45 s in soak 12.

**A bigger cap alone gives half the gain.** Two of today's rules never see a **Board** that is full right after a **Burst**:

- **The Cycle's loop would Burst again at once.** Only a Cycle's first full-**Board** **Burst** is arranged, and only that one gets a stop. With 6x the cap and today's loop, the bench makes 1.19x today instead of 1.41x, with 20 low **Bursts** on 3 **Boards** against 2.
- **The Bottleneck would read Slots,** and the Fire rule would turn the orange Fires pink. The orange Fires' Charcoal makes most of the generation the bank fills from. This part follows from the code (`bottleneck`, `defaultOtherFire`) and was not benched. The build (#374) ran the Fire rule on the Saves of four recordings, their **Boards** cooked full at Tier 34: with fuel the Bottleneck it lays one green and 14 orange Fires and the **Board** generates 3.4e9 to 5.3e9 fuel a second; with **Slots** it lays the 14 pink (one purple in one Save) and the **Board** generates 0.8e8 to 1.2e8, 41 to 43 times less, and the **Cook tier** pick falls to 31.

## Measured

The tools are on the throwaway branch `research/fuel-at-cap`: `research/fuel-cap/cycle.ts`, `summary.ts` and `cap-price.ts`. They run an hour of arranged held Cycles from the recorded **Boards** of #324, forked from #359's bench: each **Burst** Combo first (ADR 0039), stopped by the shipped stop (ADR 0048), scored by ADR 0038's yardstick at 4.33e18/h, against a best **Combo** of 42,772.

The time model is new, and fitted to soak 12's phases: 10.1 s to arrange, 0.27 s a drag plus 80 ms a lift, 1 s after the **Burst**, 23.2 s for the park, the shop and the next Cycle's start, and 0.09 s a **Cook**. Fuel accrues at the **Board**'s generation throughout. Today's Auto comes out at 163 s a Cycle, a 51 s fill and 2.53e19 Progress/h. Soak 12 made 154 s, 45 s and 2.50e19.

**Every option, 3 Boards** (14-44, 15-06, 19-20), against today (Tier 34, the 44.8B cap):

| option                            | s a Cycle | fill s | Cooks a Cycle | fuel lost a Cycle | Progress/h | yardstick/h | vs today | without the record | Boards won | low Bursts |
| --------------------------------- | --------- | ------ | ------------- | ----------------- | ---------- | ----------- | -------- | ------------------ | ---------- | ---------- |
| **today**: Tier 34, 44.8B cap     | 163       | 51     | 64            | 3.48e11           | 2.53e19    | 7.51e19     | 1.00x    | 1.00x              | –          | 2          |
| no cap (the bound)                | 118       | 0      | 63            | 0.00e0            | 3.61e19    | 1.05e20     | 1.41x    | 1.41x              | 3 of 3     | 2          |
| **6x the cap**                    | 118       | 0      | 63            | 2.31e11           | 3.61e19    | 1.05e20     | 1.41x    | 1.41x              | 3 of 3     | 2          |
| 4x the cap                        | 121       | 5      | 64            | 2.29e11           | 3.52e19    | 1.04e20     | 1.39x    | 1.39x              | 3 of 3     | 2          |
| 8x the cap, Tier 35               | 139       | 20     | 66            | 4.69e10           | 3.34e19    | 9.91e19     | 1.32x    | 1.33x              | 3 of 3     | 1          |
| Tier 33, 44.8B cap                | 136       | 17     | 66            | 3.71e11           | 2.85e19    | 9.27e19     | 1.22x    | 1.19x              | 3 of 3     | 1          |
| 2x the cap                        | 142       | 29     | 64            | 2.91e11           | 2.93e19    | 9.26e19     | 1.21x    | 1.20x              | 3 of 3     | 2          |
| 6x the cap, today's Cycle loop    | 103       | 1      | 68            | 1.16e11           | 2.90e19    | 9.15e19     | 1.19x    | 1.20x              | 3 of 3     | 20         |
| the stop one plan earlier         | 149       | 44     | 59            | 3.28e11           | 2.49e19    | 7.49e19     | 1.00x    | 0.99x              | 1 of 3     | 2          |
| Cook while the Burst plays        | 149       | 16     | 104           | 2.69e11           | 2.22e19    | 7.03e19     | 0.93x    | 0.92x              | 1 of 3     | 11         |
| the bank at Tier 35, then Tier 34 | 181       | 68     | 65            | 3.46e11           | 2.19e19    | 6.93e19     | 0.90x    | 0.90x              | 0 of 3     | 0          |

**Today against 6x the cap, all 9 Boards:**

| option                        | s a Cycle | fill s | Cooks a Cycle | fuel lost a Cycle | Progress/h | yardstick/h | vs today | without the record | Boards won | low Bursts |
| ----------------------------- | --------- | ------ | ------------- | ----------------- | ---------- | ----------- | -------- | ------------------ | ---------- | ---------- |
| **today**: Tier 34, 44.8B cap | 164       | 52     | 65            | 3.57e11           | 2.49e19    | 5.70e19     | 1.00x    | 1.00x              | –          | 5          |
| **6x the cap**                | 118       | 0      | 64            | 2.40e11           | 3.58e19    | 8.02e19     | 1.41x    | 1.42x              | 9 of 9     | 5          |

The noise is 3-7 % on 3 **Boards** (#359's reseeded runs). The runs with **Cooks** at 0.3 s, over three times the live time, still give no cap 1.31x (3 of 3).

- **What the lost fuel costs: about 1.4x,** the gap to no cap at all. 6x the cap gets all of it at Tier 34, and 4x nearly all.
- **Tier 34 is the best Tier for the bigger bank here.** Tier 35 needs 5.5e11 a fill, more than the generation leaves once the Cycles are short, so its fills wait again.

## Considered Options

- **Cook into the Slots a Burst frees while it plays.** Rejected. The game allows it: a **Cook** has no cooldown and leaves a running **Wind chain** running. But it ends the **Combo**, so the bench did it only in **Bursts** that were not forecast to beat the record. It makes 104 **Cooks** a Cycle and shorter fills, and still loses, 0.93x (1 of 3). A Cycle gains 0.8x the Progress and there are 11 low **Bursts** against 2. The likely reason (`guess`): the Cook-band sushi that land in the staircase break it up.
- **Spend the bank one Tier up, then drop to the paced Tier.** Rejected: 0.90x, 0 of 3. The bank pays half as many **Cooks** at Tier 35, so the fill waits longer (68 s against 51 s), and the bar wraps for about 3 s.
- **A shorter Burst.** Rejected. The stop one plan earlier makes 1.00x (1 of 3): it saves 14 s a Cycle and gives up as much Progress.
- **Cook Tier 33 instead.** 1.22x today, on 3 of 3 **Boards**: with **Cooks** at 0.08 s, ADR 0050's bench overcharged a lower Tier's fill. The bigger cap beats it for almost nothing, and at that cap Tier 33 only makes each **Cook** worth less. Whether the pick should count the bank and the 0.08 s is a ticket of its own.
- **A fixed target for the cap,** for example 6x. Rejected: the need moves with the **Cook tier**, the generation and the **Slots**, and the term follows it.
- **Skip the park and the shop, and arrange every held Burst.** Not measured. It would save up to 23 s of a 118 s Cycle, but the park is where the green Fires earn the bucks and where the Fires are laid. Left on the map.

## Consequences

- **On this account** the first shop visit buys about 140 levels of Fuel Capacity rows, mostly V, at 0.6 s a buy: about 1.5 minutes, once, for about 2e34 bucks. The visit's 5-minute bound holds.
- **Live check:** Cycles of about 110-120 s against soak 12's 154 s, no fill past a few seconds once the cap is up, one arranged **Burst** a Cycle, and the orange Fires stay.
- **About 2.3e11 fuel a Cycle is still lost** at 6x the cap. That is generation the **Slots** cannot use at Tier 34, not a cap too small. When upgrades raise the generation, the pick moves to Tier 35, the need doubles, and the term buys on.
- **Nothing heavy is added** (ADR 0014): the term is a closed formula per candidate. The first visit makes about 175 decisions instead of about 8, each on the Bun main thread, and the Sparks term (ADR 0022) took 118 ms of one: it now runs the Fire rule once per model, with the same picks, so a decision takes about 4 ms, and about 30 ms after a cap level.
- **A Cycle now starts on a full Board,** so a Slot move that needs an empty **Slot** stays deferred until one is there. Once the Plates are in bands nothing moves, and a **Slot** bought comes empty.
