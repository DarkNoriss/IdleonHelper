# The Cook tier keeps a Cook every 1.25 s, not every 2 s

_Amends ADR 0045 on the pace the pick keeps (a **Cook** every 2 s) and its keep margin (1.25x). #329 of map #323, from the #244 soaks 9 and 11._

With Heat of the East Wind owned and no **Cook rate budget**, **Auto** is always under the **Fill hold**. For this case:

- **The pick is the highest Tier whose fuel pays for a Cook every 1.25 s.** At the fill's fuel generation (ADR 0040's log mean, unchanged), the **Cook tier** is the highest Tier, at most 6 below `c*`, whose fuel comes every 1.25 s or faster. ADR 0045 took 2 s.
- **A higher Tier on the fuel bar stays while its fuel comes within 1.1x of that pace,** a **Cook** every 1.375 s. ADR 0045 kept it to 2.5 s (1.25x of 2 s).
- **The rest of ADR 0045 stands.** The pick reads the Fires on screen after the park, and a lower Tier on the bar follows the pick up. The limited mode, `MAX_COOK_OFFSET` and the no-Wind pick are unchanged.

## Why

**The 2 s is not the game's limit.** ADR 0040 set it as a margin over the 1.76 s a **Cook** took in ADR 0035's fit. Live, with the fuel there, the game takes a **Cook** every 0.75-0.9 s:

- soak 11's C1 Cooked 73 in 55 s;
- soak 10's C4 Cooked 68 a minute;
- soak 9's Tier 34 arm Cooked 56 a minute.

So a Tier whose fuel comes every 1.8-2 s passes the 2 s rule, and its fill waits on fuel for twice the window's time.

**Soak 11 shows the cost.** After C1's Fastburn Fuel IV buy the rule read 4.72e9 fuel a second. It moved the bar from Tier 34 (fuel every 0.97 s) to 35 (every 1.78 s). The fills went from about 72 s (soak 10, Tier 34) to 104 s, at 33 **Cooks** a minute. Later fills read 3.99e9-4.04e9 (35's fuel every 2.1 s), and the keep margin held 35 there. Soak 9's live A/B had already measured Tier 35 at 0.75x Tier 34's Progress and yardstick an hour. A Tier 35 Cycle gained 1.08x a Tier 34 Cycle, and took 1.45x as long.

**The fuel at the cap pays the first Cooks.** The fuel stops at the cap while the **Burst** plays. Every soak 11 Cycle began at the cap of 44.5-44.8B, and in the bench below the fuel sits at the cap for 46-81 % of the hour at every Tier. So each fill starts with about 18 Tier 33 **Cooks** already paid, or 10 at Tier 34, or 5 at Tier 35. It waits on fuel only past that stock.

**A Tier up pays only while it adds little to the Cycle.** Under the two-Burst stop (ADR 0048), one Tier up gains little per Cycle: 0-9 % more **Progress** in the bench, and 8 % live (soak 9). So a Tier up wins only while its fill lengthens the Cycle by less than that.

The bench below finds three zones for the Tier above:

- **It wins** when its fuel comes every 0.93 s or faster. Tier 33 there makes 1.14x Tier 32.
- **It ties** at 1.0-1.3 s. Tier 34 makes 0.97-0.98x Tier 33.
- **It loses** at 1.6 s or slower. Tier 34 makes 0.82x Tier 33, and Tier 35 makes 0.71-0.78x Tier 34.

1.25 s sits in the tie, on the safe side of the loss. On this account it keeps the Tier 34 that soak 9 measured live.

## Measured

The tools are on the throwaway branch `research/cook-pace` (44f39ed): `cycle.ts` and `summary.ts`, with main b87c691's `src/`.

- **The Cycles** are `research/burst-rhythm/cycle.ts`'s hour of arranged held Cycles from the recorded **Boards** of #324. Every **Burst** is played Combo first and stopped by the shipped two-Burst stop (ADR 0048's `built`).
- **The fill** is `research/cook-tier-band`'s fuel-paced fill (ADR 0045's bench). A **Cook** takes the window's 0.75 s, or longer while its fuel has not come. Fuel accrues through the Cycle's 64 s, the **Burst** and the fill, and stops at the cap.
- **The fuel:** the cap is soak 11's 44.5B. The Save's fuel generation is scaled to one of three levels:
  - soak 11's (`FILL_GEN=6.9e9`): the fills run at 4.1e9-5.0e9 a second;
  - soak 9-10's (`5.6e9`): 3.4e9-3.6e9;
  - a lower one (`4.3e9`): 2.5e9-2.9e9.
- **The score** is ADR 0038's yardstick at 4.33e18/h. Each Tier is set for the whole hour.

**At soak 11's fuel**, all 9 complete **Boards**, an hour each (`summary.txt`):

| Tier | its fuel every | s a **Cook** | s a Cycle | Cycles/h | Progress/h | Knowledge/h | yardstick/h | geo-mean vs 34      | without the record term | **Boards** won vs 34 |
| ---- | -------------- | ------------ | --------- | -------- | ---------- | ----------- | ----------- | ------------------- | ----------------------- | -------------------- |
| 33   | 0.57 s         | 0.75         | 165       | 21.9     | 2.26e19    | 2.94e19     | 6.04e19     | 1.02x               | 0.99x                   | 6 of 9               |
| 34   | 1.02 s         | 0.89         | 174       | 20.7     | 2.32e19    | 2.92e19     | 5.95e19     | 1.00x               | 1.00x                   | –                    |
| 35   | 1.87 s         | 1.75         | 234       | 15.4     | 1.84e19    | 2.19e19     | 4.60e19     | **0.78x**           | 0.78x                   | **0 of 9**           |
| 36   | 3.7 s          | 3.53         | 359       | 10.0     | 1.26e19    | 1.09e19     | 3.18e19     | 0.57x (1 **Board**) | 0.50x                   | 0 of 1               |

The bench's Tier 35 Cycle is soak 11's: 1.75 s a **Cook** against 1.65 s live, and 115 s fills against 104 s.

**At lower fuel**, 3 **Boards** (14-57, 19-20, 21-07; the mid level on 19-20 only):

| fill generation | Tier | its fuel every | s a **Cook** | s a Cycle | yardstick/h | vs the Tier below |
| --------------- | ---- | -------------- | ------------ | --------- | ----------- | ----------------- |
| 3.4e9-3.6e9     | 33   | 0.73 s         | 0.75         | 168       | 5.48e19     | –                 |
|                 | 34   | 1.28 s         | 1.06         | 182       | 5.34e19     | 0.97x             |
| 2.5e9-2.9e9     | 32   | 0.53 s         | 0.75         | 164       | 4.77e19     | –                 |
|                 | 33   | 0.93 s         | 0.76         | 168       | 5.32e19     | 1.14x (19-20)     |
|                 | 34   | 1.64 s         | 1.38         | 204       | 4.39e19     | 0.82x (geo-mean)  |
|                 | 35   | 3.1 s          | 2.88         | 313       | 3.13e19     | 0.71x (geo-mean)  |

The low-fuel Tiers 33-35 come from the run logs in `logs/`: their runs were stopped during Tier 36, before they wrote JSON.

**Each pace on the measured fuels** (✓ the best Tier or within 3 % of it):

| fill generation          | best    | 2 s (ADR 0045)                                | 1.25 s, kept to 1.375 s | 1 s                          |
| ------------------------ | ------- | --------------------------------------------- | ----------------------- | ---------------------------- |
| 4.1e9-5.0e9 (soak 11)    | 33 ≈ 34 | 35 when the fill reads 4.19e9 or more (0.78x) | 34 ✓                    | 33 below 4.58e9 ✓, else 34 ✓ |
| 3.4e9-3.6e9 (soaks 9-10) | 33 ≈ 34 | 34 ✓, 35 kept from 3.35e9                     | 33 ✓, 34 kept ✓         | 33 ✓                         |
| 2.5e9-2.9e9              | 33      | 34 (0.82x)                                    | 33 ✓                    | 33 ✓                         |

## Considered Options

- **Keep the 2 s** (ADR 0045). Rejected: at soak 11's fuel it picks Tier 35. The bench puts 35 at 0.78x of Tier 34, losing on all 9 **Boards**, and soak 9 measured 0.75x live.
- **The window's own pace, 1 s.** It scores the same as 1.25 s on the bench, but it picks Tier 33 for most of soak 9-11's fuel. 33 and 34 tie there, within ±10 % per **Board**, mostly through the record term. So it buys nothing measurable and would move a bar the live soaks measured at 34. Not chosen.
- **Pick by the Cycle's time directly.** That is the Tier with the most yardstick a second, from the **Slots** to fill, the fuel on screen, the fill's generation and the last **Burst**'s time. It is what the pace stands for. But it needs a value per Tier that the bench measures only to about ±10 %. The pace already picks the best Tier, or one within 3 %, at every fuel measured. Left until something needs it.
- **Keep the 1.25x margin on the new pace** (to 1.56 s). Rejected: Tier 34 already loses 18 % at 1.64 s, and 1.56 s is close to that. At 1.1x the bar keeps 34 down to 3.33e9 fuel a second, which covers soaks 9 and 10 (3.5e9-3.6e9).

## Consequences

- **On this account**, at soak 11's 4.0e9-4.7e9 fuel a second, the pick is Tier 34. Tier 35 would need 6.7e9.
  - A bar on 35, as soak 11 left it, comes down at the next pick: 35's fuel comes every 1.8-2.1 s, slower than 1.375 s. That is about 36 clicks on the fuel bar, once.
- **At soak 9-10's fuel** (3.5e9-3.6e9), a bar on 34 stays. A pick from scratch gives 33, because 34's fuel comes every 1.27-1.31 s. The bench scores the two alike there.
- **Live check:** a soak on this account Cooks Tier 34 in every Cycle after the first, with fills of about 60-75 s at about 55-65 **Cooks** a minute.
- **Only the pick's pace changes.** `GAME_WINDOW_SECONDS_PER_COOK` (2 s) also sets the **Cooks** an hour the pick reports (1,800, and `capBound`), and through them the **Knowledge** rate from **Cooks** and the Advisor's lines. Whether those should follow the window's 0.75-0.9 s is not measured here. They stay as they are, so the pick's 1.25 s is a constant of its own.
- **The fuel lost at the cap belongs to the Fill hold, not to the Cook tier.** Nothing Cooks until the fill, so the fuel sits at the cap through most of every **Burst** at any Tier. A lower Tier does not lose less of it. It does start the fill with more **Cooks** paid.
- **#329's other options** were not measured, and get no ticket:
  - **alternating Tiers, or a Cooked staircase:** the **Arrangement** (ADR 0018) already puts the **Board** in a descending staircase before every held **Burst**, and moving the bar between **Cooks** costs clicks the fill does not have;
  - **a Tier lower than the pace needs:** at the same pace Tier 32 makes 0.87x Tier 33, so the pick stays the highest Tier the pace allows.
