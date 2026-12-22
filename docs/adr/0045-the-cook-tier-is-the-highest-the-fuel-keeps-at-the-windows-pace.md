# The Cook tier is the highest the fuel keeps at the Game window's pace, read on the Fires on screen

_Amended by ADR 0050: the pick's pace is a Cook every 1.25 s, not 2 s, and a higher bar is kept within 1.1x of it, not 1.25x; the Cooks an hour the pick reports keep the 2 s._

_Amends ADR 0040 (and ADR 0015's no-budget pick, which it amended) on which Tier the fill's pace picks, and #298 / #307 on which way the fuel bar's Tier is kept. #348, from the #244 soak 7._

With Heat of the East Wind owned and no **Cook rate budget**, **Auto** is always under the **Fill hold**. For this case:

- **The pick is the highest Tier whose fuel keeps the fill at the Game window's pace.** At the fill's fuel generation (ADR 0040's log mean, unchanged), the **Cook tier** is the highest Tier, at most 6 below `c*`, whose fuel pays for a **Cook** every 2 s or faster. When no Tier does, `c* - 6`. ADR 0040 picked the lowest Tier whose fuel came slower than that, one Tier higher.
- **The bar's Tier is kept on the way down, not on the way up.** A Tier on the fuel bar above the pick stays while its fuel comes within 1.25x of the pace (a **Cook** every 2.5 s). A Tier below the pick follows it up. `COOK_TIER_KEEP_MARGIN` goes from 1.5 to 1.25.
- **The pick reads the Fires on screen.** **Auto** picks again after the park, on the **Board** with the Fires the park left, and sets the fuel bar from that pick. The first pick, on the **Save**'s Fires, only feeds the park's **Bottleneck**.
- **Progress from the Cooks counts all the fuel.** Under a window-paced pick, `cookProgressPerHour` counts the fuel at the pick's Tier, not capped at the window. The Fire rule and the shop keep pricing Charcoal and fuel as they did.

The limited mode, the 2 s window, `MAX_COOK_OFFSET` and the no-Wind pick are unchanged.

## Why

**The 2.4x jump in soak 7 was the Save's Fires.** The pick's **Board** takes its Fires from the **Save** (`board-reader.ts`), and the **Save** trails the **Game window** by minutes.

- Cycle 1 set the Fires of columns 3-14 from purple (Potassium) to orange (Charcoal), green under column 1. Its pick ran before the park, on the old Fires: 1.10e9 fuel a second.
- Cycle 2 began 2.5 min later. Its "screen and Save disagree" line shows a **Save** from before Cycle 1's Cooks, purple Fires included: 1.16e9.
- From Cycle 3 the **Save** had the orange Fires: 2.44e9-3.27e9.
- The pick feeding itself (`cookedFull` at the bar's Tier) moves the generation by about 3 % for two Tiers, not 2.4x.

So the bar went 33, 33, 35: Cycles 1-2 picked from Fires that were no longer on screen, and Cycle 3 jumped past Tier 34's band from a bar at 33.

**Under the Fill hold the Cycle's time is short, not its fuel.** ADR 0015 picked the Tier as Progress per unit of fuel: each Tier down is more Progress per fuel, until the **Game window** cannot cook it. That holds when the fuel is what is short. Under the **Fill hold** the fuel stops at the cap while the **Burst** plays (soak 7's Burst Frames; 40-75 % of the hour at Tiers 35-33 in the bench below). A Tier whose fuel comes slower than the window makes the fill, and the Cycle, wait on fuel. A Tier lower whose fuel the window keeps up with makes the same **Cooks** in the same time, each worth less.

## Measured

The tools are on the throwaway branch `research/cook-tier-band` (810edd3), `research/cook-tier-band/cycle.ts` and `summary.ts`. They run `research/combo-first/cycle.ts`'s arranged held Cycles, every **Burst** Combo first (ADR 0039, main), with one change: the fill is paced by fuel. A **Cook** takes the window's 1.76 s, or longer when its fuel has not come. Fuel accrues at the generation of the **Board** as it stands, through the Cycle's 64 s, the **Burst** and the fill, and stops at the cap. Scored by ADR 0038's yardstick at 7.3e18 Progress/h (soak 5 and 7). Each Tier is set for the whole run.

**At soak 7's fuel.** The Save's generation is scaled 2.3x so the fill generations come out at 1.3e9-5.9e9 a second, median 2.0e9-4.2e9 per **Board** (soak 7: 2.44e9-3.27e9). Each of the 9 complete recorded **Boards** (#324) is run for 2 h:

| Tier | Cycles/h | s a Cycle | s a Cook | Progress/h | Knowledge/h | record/h | yardstick/h | geo-mean vs 34 | without the record | **Bursts** past 26k |
| ---- | -------- | --------- | -------- | ---------- | ----------- | -------- | ----------- | -------------- | ------------------ | ------------------- |
| 33   | 12.9     | 279       | 1.76     | 5.49e18    | 1.30e19     | 6.94e18  | 2.54e19     | 1.11x          | 1.02x              | 105 of 238 (44 %)   |
| 34   | 12.5     | 287       | 1.85     | 5.77e18    | 1.50e19     | 4.96e18  | 2.57e19     | 1.00x          | 1.00x              | 114 of 229 (50 %)   |
| 35   | 10.4     | 351       | 2.62     | 6.36e18    | 1.25e19     | 4.59e18  | 2.34e19     | 1.00x          | 1.03x              | 114 of 193 (59 %)   |

The three Tiers are within noise of each other: single **Boards** swing 0.5x-2x between them, more than the gap. Tier 35 makes 11 % more Progress (geo-mean) and longer **Bursts**, and loses it in **Knowledge** and Cycles. The yardstick does not prefer 33, 34 or 35 at this fuel.

**At soak 6's fuel** (the Save's own generation, fills 6.5e8-1.7e9 a second; 3 **Boards**, 1 h each), where the fill waits on fuel at the higher Tiers:

| Tier | s a Cook | Cycles/h | yardstick/h | geo-mean vs 34 | without the record |
| ---- | -------- | -------- | ----------- | -------------- | ------------------ |
| 33   | 1.79     | 12.8     | 4.06e19     | 1.62x          | 1.60x              |
| 34   | 3.11     | 9.0      | 3.28e19     | 1.00x          | 1.00x              |
| 35   | 5.78     | 5.9      | 3.29e19     | 1.16x          | 1.06x              |
| 36   | 10.75    | 3.6      | 2.46e19     | 0.69x          | 0.77x              |

Here the window-paced Tier, 33, wins by 1.6x. ADR 0040 would have picked 34 for most of these fills.

**So:** when the fuel is short, the highest window-paced Tier is clearly best; when it is not, the Tiers around it tie. A Tier whose fill waits on fuel at about 2.6 s a **Cook** still ties, which sets the keep margin: the bar stays until 2.5 s.

**The rule on soak 7's fills.** At a **Cook** every 2 s, Tier 34 is the pick for 2.29e9-4.19e9 fuel a second and is kept down to 1.83e9. Soak 7's fills read 2.44e9-3.27e9, so the bar Cooks 34 in every Cycle, also from the 35 the soak left on the bar: 35 is kept only above 3.35e9.

## Considered Options

- **Keep ADR 0040 and fix only the Fires.** Rejected: with the right Fires soak 7's fills pick 35 from scratch and keep it. The bar would hold 34 only if it started there, and the bench above finds ADR 0040's direction costs 1.6x when the fuel is short.
- **Tier 35 for soak 7's account.** The bench gives 35 the same yardstick as 34 (1.00x geo-mean, 0.91x by the sum), with 11 % more Progress and 17 % less **Knowledge**. Not better, so the supervisor's Tier 34 stands.
- **A wider keep margin (1.5).** It would hold Tier 34 over a 2.7x swing instead of 2.3x, but it keeps the 35 soak 7 left on the bar for any fill above 2.79e9, which is 5 of soak 7's 8 Tier 35 Cycles. 1.25 drops it at once. Soak 7's own swing was 1.34x.
- **Cap `cookProgressPerHour` at the window**, as the pick's `cooksPerHour` is. Rejected: every orange Fire under a window-paced pick would then add no Progress, and the Fire rule's purple step (ADR 0022) set 4 purple Fires on the Sample Save instead of 1. The fuel past the window is worth what one Tier up would make of it, within 9 %, and the bench scores that Tier alike.
- **Read the Fires on screen before the pick** instead of picking again after the park. Rejected: in a Cycle that changes the Fires, as soak 7's Cycle 1 did, it still reads the Fires before the change.

## Consequences

- **Auto and the Advisor pick alike.** The Advisor's Cook-tier step reads the **Save**'s Fires, so it can name a Tier one off in the minutes after **Auto** changes them. **Auto**'s own line names the pick on the Fires on screen when the two differ.
- **The pick usually reports 1,800 Cooks an hour** (`capBound`): the window, not the fuel, sets the Cooks. The Knowledge rate from **Cooks** follows that. Progress from **Cooks** (`cookProgressPerHour`) does not, as above.
- **Live check:** a soak on this account Cooks Tier 34 in every Cycle, with no switch after the first Cycle.
- **#329** asks whether a different Cook band is better. On this bench Tiers 33-35 tie at soak 7's fuel. A Tier band chosen by the yardstick needs a longer or seeded bench than the 2 h per **Board** here.
