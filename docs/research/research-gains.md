# What better Lenses, Grid shapes and grid buys gain (#367)

For wayfinder ticket #367 of map #362. A model of the supervisor's account, 2026-12-22, Research level 68, read from the Local save. The tools are in `prototypes/research-gains-367`.

"Hours" are hours of the game's clock with the game open. That clock ran at 76% to 88% of real time while watched (#364, #365). EXP means Research EXP.

## Short answer

1. **Today's layout is already the best for today's EXP.** The exact Lens search finds nothing better. The best shape layout adds 0.46%, by putting the blue circle on square 125.
2. **The gain is in Insight.** The four Optical Monocles sit on Observations 6 and 10, where a level now takes weeks. Planning all Lenses again every day gives about **30% more EXP over 30 days**, and ends at 21.2M per hour instead of 13.4M.
3. **It takes regular moves.** One plan left alone for 30 days loses 1.5%. Weekly gives 16%, daily 30%, every 8 hours 33%.
4. **The three missing Observations are the largest gain found**: with them found in the expected 4 days and daily plans, 30 days give **94% more EXP** and end at 41.8M per hour.
5. **No grid buy can raise EXP per hour here.** Every square that does is at its maximum. The 11 free points can go to other squares at no cost in EXP while the game is open.
6. **Magnifying Glasses against Optical Monocles is not a choice.** What the player owns fixes the number of each kind. The choice is where each one goes, and which kind the Kaleidoscopes help.

## How far the model can be trusted

| Reading from the screen (#365) | Screen | Model |
|---|---|---|
| Rate now | 13,305,367 | 13,305,367 (calibrated on it) |
| Cyan shape back, without square 70 | 13,095,199 | 13,095,199 |
| Cyan shape away | 12,721,648 | 12,721,635 |
| Green shape away | 8,922,115 | 8,922,053 |
| EXP level 68 needs | 6,903,389,723.82 (Save) | 6,903,389,723.82 |

- The best layouts for today are **exact**: Lenses by full search, shapes by all sets of EXP squares a shape can touch, on a 2 px raster without turning.
- The gains over time come from a **simple planning rule, not an optimum**. A better planner could gain more.
- They are model results. No layout was tried in the game for this ticket.

## Lenses

| Time | One plan, never moved | Planned more often |
|---|---|---|
| 1 day | +1.0% | every 8 h +1.1%, every hour +1.9% |
| 1 week | +1.6% | daily +3.0%, every 4 h +6.5% |
| 30 days | -1.5% | weekly +16.2%, daily +29.9%, every 8 h +32.6% |

All against the Lenses left as they are now.

- **Why**: one Insight level on any Observation adds 0.37% to all EXP (square 94), and 19 points to that Observation's own factor (square 93). A level costs far less on an Observation with few levels. So the Monocles should keep moving to cheap levels.
- **The daily 30-day plan invests first.** It cuts the rate from 13.3M to 6.7M on day 1 and to 5.0M on day 2, to raise Insight faster. It is back above today's rate at day 6. To someone who stops after a few days this is a loss.
- **A rule that never gives up EXP today gains 12.0%** over the same 30 days: Glasses and Kaleidoscopes at their best for today, only the Monocles placed for later. So the investing is worth another 18 points.
- **How much moves**: daily, 108 Lens moves in 30 days, at most 14 at a time. After about day 8 mostly the Monocles move. Every 8 hours: 186 moves.
- One more Kaleidoscope would add 11.9% today, one more Magnifying Glass 5.6%.
- **At level 70** an Observation holds three Lenses. On today's Insight that alone allows +39%. As placed, the account reaches level 69 after 20 days, with the daily plan after 18.

## Missing Observations

| Found | At once, best Lenses |
|---|---|
| 26 | +0.37% |
| 27 | +9.2% |
| 28 | +0.37% |
| All three | +20.9% |

- Each find gives 0.37% by square 112. The rest is better places for Lenses, still with no Insight there.
- **Over 30 days**, found on days 1.3, 2.6 and 4.2 with daily plans: 18.60G EXP, against 12.45G without them and 9.58G as placed. The account also reaches level 70, which is part of that gain.
- That plan also invests first: after 7 days it has earned 1.78G, against 2.24G as placed. After 14 days it is ahead.
- What each one adds alone over 30 days was not run. 28 has the highest base value of all open ones (1,058, against 885 for 27, 767 for 26 and 426 for 22).

## Grid shapes

- Best today: +0.46%. Today's layout covers every other EXP square already. After the 30 days with all Observations it is the same change, +0.50%.
- With Lenses and shapes both free, the answer is the same Lenses and the same 0.46%.
- **The best Lenses depend on the shapes only through squares 52, 72 and 93.** That gave 58 different Lens problems over all 8,000 shape combinations, so an exact joint search is possible.
- The search gives a shared square to the strongest shape, by placing that one first. The move order itself was not simulated.
- So shapes need touching rarely: after a new shape, a new EXP square or a new unlock.
- Turning (level 90) was not modelled. It makes the search larger.

## Grid buys

**On this account**: squares 31, 50, 51, 52, 68, 70, 72, 90, 93, 94, 110, 112, 125 and 173 are at their maximum, and so are 91 and 92 for Insight. Only square 71 is left, +1 point of AFK rate, for time away. So buying other squares first costs no EXP per hour here, over any time.

**For an account that starts from nothing**, the order by EXP gained per point, squares on the way included. It uses this account's other bonuses, Observations and Insight, and no shapes:

| Points spent | Square | Rate against the empty grid |
|---|---|---|
| 8 | 72 Kaleidoscope to 4, through 110, 111, 112, 92 | x2.7 |
| 13 | 93 to 1, 94 to 4 | x5.8 |
| 15 | 93 to 3 | x7.4 |
| 18 | 52 to 3 | x10.1 |
| 23 | 71 to 1, 70 to 4 | x15.3 |
| 24 | 110 to 2 | x15.9 |
| 31 | 125 to 3, through 126 to 129 | x16.6 |
| 45 | 69, then 68, 50, 51, 31, 90 | x17.4 |

- **The first 24 points give almost all of it.** The next 21 add 10%. After about 24 points, other squares cost little EXP.
- With today's shapes on the grid, the first 23 points buy the same squares, in a slightly different order.
- This is the best order for the rate at each step, not for 1 day, 1 week or 1 month apart. The first squares are so far ahead that a longer time should not change them (guess).
- Not in this order: square 91, which gives the Monocles. Its worth is Insight, so it shows only over time. A real early account has less Insight, which makes 93 and 94 worth less at first. Read the order as a guide.

## How long a search takes

Read while the models ran, at idle priority on a PC busy with other work. Rough numbers, not a benchmark.

| Search | CPU | Elapsed |
|---|---|---|
| Lenses for today, exact | 0.15 s | 0.1 to 0.8 s |
| One plan with Insight | not read apart | usually 0.3 to 3 s, 43 s once |
| Shape sets | 1 to 1.7 s | 0.7 to 2.8 s |
| Best shapes from the sets | 0.1 s | under 0.1 s |
| Both together | 5.5 to 7.5 s | 5.5 to 10 s |

All are over the 50 ms of ADR 0014, so **they belong in a worker**. The shape sets depend only on shape, angle and the squares, so they can be kept.

## Against IdleonToolbox's optimizer

**Only its code was compared.** Running it on this Save was blocked by the permission system, so there is no measured difference.

- It leaves out squares 68 and 125, so it cannot see the one shape gain there is today.
- Its Lens search looks for one layout and scores the rate **at the end** of the time, not the EXP earned on the way. It has no plan that moves the Monocles as levels come in, which is where the gain is.
- Its Lens search is a hill climb with 40 restarts, its shape search a beam search on a 6 px raster. Neither proves its answer is the best.
- It can propose fewer shape moves for less gain, and turns shapes from level 90. Ours does neither.

## Not answered

- The best possible gain over 30 days.
- Which shape gets a square that a shape leaves when two others touch it. IdleonToolbox gives it to the lowest number; the game's code was not followed to the end. It matters for #388.
- Gains with the game closed: everything then runs at the AFK rate, about 73%, with one fixed layout.
