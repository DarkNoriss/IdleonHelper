# Research: what more Cog slots are worth, and how long they take

Research for wayfinder ticket #469 (map #462). Builds on `construction-cog-board.md` (#463), `construction-buildings.md` (#464), `construction-new-cogs.md` (#465) and `construction-solver-gap.md` (#468), each on its own `research/` branch.

## Sources and method

- **Save**: the supervisor's Local save of 2026-12-23, read only, the same one as #468; about 40 more of his Saves from four days for the growth. No Save is committed.
- **N.js**: the installed game (2026-12-20), for the EXP a Construction level needs. It gives the Save's own numbers exactly at levels 3,047 and 4,481.
- **Tools**: [`construction-cog-slots/`](construction-cog-slots/): `state.ts` and `prices.ts` (places, prices, times), `columns.ts` (the Side columns), `plans.ts` (the plans). Boards come from the annealing of #468.
- **Everything ahead is calculated.** Nothing was laid or clicked in the game.

"x1.5" means 1.5 times what the account has today.

## Short answer

1. **Only five places are locked**, all in the right Side column: the 20th to the 24th. The board's 96 are open.
2. **The 20th comes in about 16 months at today's rate, and unlocking all takes 580 years.** The best board from the Cogs owned makes it 10 months. With the Cogs of 1,000 collected Ultis it is 2 months for the 20th and a year for the 21st, but still 73 years for all.
3. **A place is worth about 6% of one rate.** That is one Building level more in 90 days.
4. **The board gives up almost nothing for Flags; the Side columns do.** The Flaggy Small cogs there cost x1.16 build rate and x1.26 EXP against a set without them.
5. **So on this account Flags first loses**, at 30 days and at 90, in every variant tried. It opens no place in that time with the Cogs owned.
6. **One Flaggy cog is nearly free**: the best one alone keeps 39% of the Flaggy rate and costs 2.5%.
7. **The Flags stand right already**: the four cheapest locked places. Moving one before it is done never helps.

## The locked places

The Flaggy rate is 1.586e16 an hour, and each of the four Flags gets all of it. The 24th has no Flag yet.

| Place | Price | Done | Today's rate | x1.51: Flags first, Cogs owned | x7.98: Flags first, 1,000 Ultis | x100 |
|---|---|---|---|---|---|---|
| 20 | 2.61e20 | 31% | 476 days | 315 | 60 | 5 |
| 21 | 1.10e21 | 7% | 7 years | 5 years | 337 days | 27 |
| 22 | 4.62e21 | 1% | 33 years | 22 years | 4 years | 120 |
| 23 | 1.94e22 | 0% | 139 years | 92 years | 17 years | 508 |
| 24 | 8.09e22 | 0% | 583 years | 386 years | 73 years | 6 years |

These use a fixed rate. The rate also grows by itself with the Construction levels: a character's Flaggy rate goes with about its level to the power 2.2 (read from three levels gained in the Saves, so rough). With that and new Small cogs the 20th comes at day 405 today, about 200 with Flags first and about 50 with the Ultis. It does not save the last places.

**Where it stops paying.** Each place costs 4.2 times the one before, and is worth the same or less. The rate that opens a place within 30 days:

| Place | 12 | 14 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 24 |
|---|---|---|---|---|---|---|---|---|---|---|
| Rate an hour | 3.2e12 | 6.1e13 | 1.1e15 | 4.8e15 | 2.0e16 | 8.6e16 | 3.6e17 | 1.5e18 | 6.4e18 | 1.1e20 |
| Of today's | - | 0.4% | 7% | 30% | x1.3 | x5.4 | x23 | x96 | x404 | x7,100 |

So this account is about two places past the point where a place comes within a month. On a young account it is the other way round: the whole board costs 1.6e9 together and the first 10 Side column places 1.5e14.

## What one more place adds

Only Small cogs go there, and they are owned already. Best split each time:

| Places open | Build / EXP / Flaggy cogs | The new place adds |
|---|---|---|
| 19 | 6 / 6 / 7 | |
| 20 | 7 / 6 / 7 | +6.6% build rate |
| 21 | 7 / 7 / 7 | +6.5% EXP |
| 22 | 8 / 7 / 7 | +6.2% build rate |
| 23 | 8 / 8 / 7 | +6.1% EXP |
| 24 | 8 / 9 / 7 | +5.8% EXP |

That is with all three rates weighing the same. **Without Flaggy cogs a new place adds only 2.5%, then 0.8%**, since the good build and EXP cogs are all in place. Better Small cogs, two a day, raise this slowly.

Given free on day one, one place is worth +1 Building level and +5 levels of the best character in 90 days; all five +3 to +5 and +21 to +25.

## What the Flags cost

**On the board: next to nothing** with the Cogs owned, as none boosts the Flaggy rate (#468). With Cogs that do (`g`, from Ultis) there is a real price: a board and columns for Flags first give x1.48 build and x0.64 EXP, where the balanced ones give x2.16 and x0.82.

**In the Side columns: a lot.** 19 places, the others filled the best way for build rate times EXP:

| Flaggy cogs | Build | EXP | Flaggy | Build x EXP |
|---|---|---|---|---|
| 0 | 1.718 | 1.261 | 0.003 | 2.17 |
| **1** | 1.675 | 1.261 | **0.386** | 2.11 |
| 2 | 1.675 | 1.196 | 0.522 | 2.00 |
| 3 | 1.675 | 1.131 | 0.658 | 1.89 |
| 5 | 1.578 | 1.065 | 0.831 | 1.68 |
| 7 | 1.480 | 1.000 | 1.005 | 1.48 |
| 10 (as many as today) | 1.284 | 0.935 | 1.109 | 1.20 |
| 12 | 1.187 | 0.810 | 1.147 | 0.96 |

The first Flaggy cog is the T10 one. Every further one costs about as much as a new place would give back.

## The plans

A day is one step. Ten characters on the board and one left making Ultis, unless stated. The numbers after the name are the weights of Flaggy, build rate and EXP. "Start" is build / EXP / Flaggy on day one. Building levels are those of the nine wizard towers and the Isaccian Shrine together, in four Trimmed slots, always the cheapest next level.

**Cogs owned now:**

| Plan | Start | 20th place, day 90 | Opens on day | Building levels, 30 / 90 days | Best character's level, 30 / 90 |
|---|---|---|---|---|---|
| As today | 1 / 1 / 1 | 45% | 405 | +87 / +124 | 4,510 / 4,693 |
| Flags only | 1.50 / 0.59 / 1.54 | 61% | 188 | +94 / +126 | 4,490 / 4,546 |
| **Flags first** (4 : 1 : 1) | 1.76 / 1.01 / 1.51 | 59% | 196 | +109 / +156 | 4,505 / 4,706 |
| **Balanced** (1 : 1 : 1) | 2.22 / 1.06 / 1.34 | 54% | 248 | +114 / +163 | 4,511 / 4,757 |
| **Build rate first** (1 : 4 : 1) | 2.82 / 0.86 / 1.11 | 48% | 313 | +125 / +175 | 4,504 / 4,648 |
| EXP first (1 : 1 : 4) | 1.48 / 1.44 / 1.18 | 48% | 350 | +104 / +150 | 4,554 / 4,833 |
| Build and EXP, one Flaggy cog | 2.49 / 1.37 / 0.50 | 39% | 606 | +120 / +169 | 4,533 / 4,800 |
| Build and EXP, no Flaggy cog | 2.57 / 1.36 / 0.00 | 31% | never | +121 / +170 | 4,536 / 4,804 |

**With the Cogs of 1,000 collected Ultis** (one draw, 13 with `g`; the time to collect them not counted):

| Plan | Start | Opens on day | Building levels, 30 / 90 | Best level, 30 / 90 |
|---|---|---|---|---|
| Flags first | 1.48 / 0.64 / 7.98 | 53 | +103 / +149 | 4,498 / 4,606 |
| Balanced | 2.16 / 0.82 / 6.06 | 70 | +113 / +160 | 4,500 / 4,697 |
| Build rate first | 3.13 / 0.61 / 3.84 | 112 | +127 / +177 | 4,499 / 4,570 |
| Build and EXP, one Flaggy cog | 2.67 / 1.28 / 0.71 | 467 | +121 / +170 | 4,524 / 4,786 |

- **The order is the same at 30 and at 90 days.** Flags first ends about 7 Building levels behind balanced and 19 behind build rate first, and up to 94 character levels behind the plan with one Flaggy cog.
- **The opened place does not pay that back**: it gives one Building level in 90 days.
- **All differences are small, for each rate goes into steep prices.** From the worst plan to the best is 50 levels over ten Buildings in 90 days. Laying the board better at all (from "as today" to "balanced") is worth more than the choice between balanced and Flags.
- With today's two characters the order is the same; every number is somewhat lower.
- **Construction EXP pays in the other two rates, slowly**: build rate goes with about the level to the power 2.6. This is a possible common unit for EXP and build rate (#470).

## The order of the Flags

- **Cheapest four first.** Every Flag gets the full rate wherever it stands, so this opens each place as early as it can be.
- **Do not move a Flag before it is done.** Its progress is kept, so nothing is lost either; it only delays the cheaper place.
- For the earliest *last* place the Flag would go to the 24th at once. That saves 476 days in 583 years.
- **Move it when it is full**: the surplus is lost, and it unlocks only with the Cog tab open (#463).
- `j` Cogs ("Speed to Flags") do nothing here: they do not reach a Side column.

## Limits of the calculation

- One Save. The board's layout stays as on day one; new Jewels (about x1.19 build in 30 days, #465) are left out of every plan alike.
- Buildings are handled the moment they are full and salts are free. In truth clicks and salts hold this account back (#464), which makes the differences in Building levels smaller still.
- The account bonus of the Building total (+5% build rate a 10 levels, added to other percents) is left out.
- The search gives a little different boards each time: about 1 or 2 Building levels between runs. Differences below that mean nothing, such as one Flaggy cog against none.
- What a Construction level gives outside Construction was not looked at.
- That opening every place gives a reward of its own (an achievement, for example) was not found in the reads of `FlagUnlock` in N.js, but achievements were not searched one by one: **unknown**.

## Added for #470: does Construction EXP pay in Flags later?

`conv.ts` turns the app's Save into the shape the tools read, `sched.ts` plays constant weights and "EXP first, Flags later", `sweep.ts` tries weights around 4 : 1 : 1. Up to 5 years, ten characters on the board, **six** Trimmed slots (#466), so Building levels are higher than above. Save of 2026-12-23. `conv.ts` pairs characters and levels by the order of their build rate.

- Flaggy 1, EXP 0.1 to 0.25, build 0.05 fills the Flags fastest with the Cogs owned: 1 to 4% more than Flags alone in 90 days, 4 to 6% more in a year.
- 4 : 1 : 1 fills 3% less than Flags alone in 90 days and 5% less in a year, for 10 Building levels and about 190 character levels more at day 90.
- EXP first for 30, 90, 180, 365 or 730 days, then Flags, stays behind Flags with a little EXP for all five years.
- With the Cogs of 1,000 Ultis Flags alone is fastest for a year; every Flags plan fills about 5 times as fast.
