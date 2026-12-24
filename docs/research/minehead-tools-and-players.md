# Minehead: how other tools and players play and plan it

Research for wayfinder ticket #540 (map #537). Words as in `CONTEXT.md` on branch `docs/minehead-auto`. The rules are in [minehead-save-and-formulas.md](https://github.com/DarkNoriss/IdleonHelper/blob/research/minehead-save-and-formulas/docs/research/minehead-save-and-formulas.md) (#538), called **the rules** below.

## Sources

All read on 2026-12-24. No tool was run, none got a Save or a login, and no code was taken.

- **Idleoneer**: <https://idleoneer.com/w7/minehead/optimizer>, `/upgrades`, `/doublers`. The logic is in `/assets/path.worker-Cdbv3Gfx.js` (game and planner), `doubler.worker-BIKPCBDd.js`, `OptimizerPage-n9FQ_F4Q.js`, `HealthForm-DW4H2X2H.js` (the advice on play) and `view-BC4PQZzH.js` (upgrade ranking). Names change with each release.
- **IdleonToolbox**: commit `e0840eadb4`. `parsers/world-7/minehead.ts`, the page under `components/account/Worlds/World7/Minehead`, `utility/dashboard/account.js`, `utility/goals/registry`.
- **idleon-advisor**: commit `4af7fdd80a`. `engine/playbooks/w7.mjs`, `engine/boards/w7a.mjs`.
- **Games Finder**: [Minehead guide](https://gameslikefinder.com/article/idleon-minehead-guide/), updated 2026-10-19.
- **DigitalTQ**: [Mr. Minehead guide](https://www.digitaltq.com/wiki/idleon/mr-minehead-guide), 2026-10-30.
- **IdleOn wiki**: [Mr Minehead's Depth Charge](https://idleon.wiki/wiki/Mr_Minehead's_Depth_Charge), edited 2026-10-07.
- Searches for Reddit and Steam threads found none about Minehead. Discord was not read. So "players" here means two guide authors.

The two guides and the wiki were read through a page summary, not word for word. Marks: **computed** = worked out here from the rules; **judgement** = this page's reading, not measured.

## Short answer

1. **Only Idleoneer calculates how to play.** It plays simulated games in the browser and picks one stop number for the whole game. The rest is advice without numbers.
2. **Worth taking**: its split of a game into "before the last life" and "the last life"; one simulated game that answers for every HP at once; upgrades compared by the damage that would help as much; the same random games for every candidate.
3. **What it leaves out is large**: its stop number does not look at Blocks, lives, HP left or what the Turn has shown. A policy that does can only be as good or better. How much better is for #541.
4. **One real disagreement**: guides open plain tiles first and Golden Tiles last; Idleoneer opens Golden Tiles first and never tries the other order in its search.
5. **No guide's upgrade order rests on numbers.** All of them put Mine Currency first.
6. Idleoneer's rules of a game match the rules of #538 on every point compared.

## Idleoneer

### How it simulates

It deals and plays whole games by the game's rules: numbers, multipliers, Jackpots, additives, Blue Crowns, Golden Tiles, Blocks, the button with its true odds, square 166 at 60%, Flags, and the "x8" tile that does nothing.

- **One game answers for every HP.** The simulated Opponent has endless HP. The result of a game is its **reach**: the most damage done up to any moment, the Hit not yet attacked with included. The chance to win is the share of games whose reach is at least the HP. This works because the only rule that looks at HP is "attack when the Hit kills".
- **Base damage only scales the result**, so a new base damage needs no new games. Only a change to the tiles, lives, Blocks and the like does.
- **The same seeds for every candidate**, so differences are not luck.
- A game stops at 2,000 Turns.

Both shortcuts hold only for a policy that ignores the HP left. A policy that looks at it needs another method.

### Which ways of playing it compares

A way of playing is a **stop number** and, if wanted, a **quiet phase**:

- **Stop number**: attack once that many safe tiles are revealed: 1 to 12, 15, 20, 25, 30, 40, 50, 60, or never before the Hit kills.
- **Quiet phase**: while more than one life is left, reveal 1 or 2 tiles a Turn and attack. Golden Tiles are used from the start, or a number of them is kept. The button and the Flags wait. The stop number counts only on the last life.

The reason for the quiet phase, in the page's advice: additive tiles count for the rest of the game, and the last-life upgrade multiplies the Hit.

The rest is fixed, not searched:

1. Attack as soon as the Hit kills.
2. Outside the quiet phase, start each Turn with the button, until it breaks or is used up.
3. While square 166 has saves left, the first tile clicked is a plain one. After that, Golden Tiles come before plain ones.
4. Plain tiles at random. With Flags: place one before every guess, where most unknown tiles touch it, and open the safest tile.
5. A Block changes nothing: play goes on to the stop number.

It plays every combination (up to about 100) for 5% of the games, drops those clearly worse (3 standard errors), repeats at 25%, and plays only the best to the full 20,000.

### How it orders purchases

Three routes, day by day, for 0 to 30 days (default 7):

| Route | Rule |
|---|---|
| Play as you are | buys nothing |
| Buy as you go | the best gain per cost among what can be paid now |
| Best value first | the best gain per cost of all, saving up when it is too dear |

It recommends the route with the fewest expected days to beat **one** Opponent; near a tie, the cheaper one. Each day it buys first, then plays.

- **Damage upgrades**: the exact growth of base damage, as a logarithm, per cost.
- **Upgrades that change the tiles**: it buys up to 25 levels in the simulation, measures the better chance to win, and turns that into "the damage that would help as much", per level. It counts the low end of the error, so a gain lost in the noise counts as 0. Measured again about once a week of the plan, and when lives, tiles and the like change.
- **Currency upgrades and the cheaper-upgrades one**: only if they bring back **at least twice** their cost before the plan ends.
- An Opponent counts as dependable at 95%. If it stays out of reach, the page says how much more damage is needed and guesses the day from the pace of the route.

`/upgrades` is simpler: base damage or currency per cost, greedy, with every upgrade that changes the tiles set aside unranked. `/doublers` uses the measured gain to rank where a Doubler does most.

### What it leaves out

By its own words: a route is "not a proof"; Research level, best hit and other bonuses stay as in the Save; Mine Currency runs 24 hours a day with the game open; upgrades whose cost needs the server value are left out if it is unknown.

Seen in the code, not said:

- The stop number ignores Blocks, lives, HP left, multipliers and the Hit so far (outside "it kills" and the last-life switch).
- Plain tiles before Golden ones is written in the simulator but never tried in the search.
- The button is never saved within a Turn, though its uses count for the whole game.
- It looks at one Opponent. Several wins in a day (a win gives its try back) and the worth of rewards do not count.
- Since best hit stays fixed, it does not see that a bigger Hit raises currency through upgrade 28.
- A new Research level does not open upgrades during the plan.
- It does not say how long a game takes. By the rules each Turn costs at least 3.8 s, and a quiet phase needs many.

How long its search takes was **not measured**, as nothing was run.

## IdleonToolbox

No advice on play and no order of purchases. Beyond the formulas it has:

- alerts when daily tries are left and when a currency upgrade (5, 22 or 28) can be paid;
- the cost of the next several levels, a Doubler mark and what a Doubler would give;
- goals for an Opponent or an upgrade level.

## idleon-advisor

Its play advice and upgrade order are Games Finder's, and its formulas IdleonToolbox's: **not a second opinion**. Its own part is a table with the chance that 1 to 8 blind clicks are all safe. It calls 70% fine without a Block, and 40% fine only with a Block or lives to spare. It gives no reason for the limits.

## Guides

| | Games Finder | DigitalTQ |
|---|---|---|
| Early | one tile, then attack | one tile a Turn |
| Golden Tiles | wait until all are on the grid, open plain tiles, then the Golden ones | wait for a "perfect" Turn: 4 to 5 Golden Tiles, 2 button uses, a Block unused |
| Blocks | open tiles until a Depth Charge takes the Block, then the Golden ones | part of the perfect Turn |
| Opponent nearly beaten | - | back to one or two tiles |
| Upgrades first | Miney Farmey I, Boom Blocker, Grid Expansion, Golden Tiles, Numbahs, Bettah Numbahs, Triple Crown Hunter, the button, Extra Lives, then damage | Base Damage I and II, Grid Expansion, Miney Farmey I, Golden Tiles, the button |
| Later | Miney Farmey, Base Damage II, Final Round Fury, Moar Moar Multi's | - |

The wiki has rules and tables, and no advice.

**Claims that rest on numbers**: only one, that Base Damage II is worth up to 3 times the cost of Base Damage I, as it gives 3 instead of 1. That is right.

### The claims, checked

**One tile, then attack: right early, wrong later (computed).** Damage done per life lost, for `n` blind tiles a Turn, compared with one tile. Plain numbers only: no multipliers, crowns, additives, Golden Tiles or Blocks.

| Tiles, Depth Charges | Combo 0 to 5% a tile | 10% | 20% | 30% | 50% |
|---|---|---|---|---|---|
| 20, 3 | 1 tile | 1 tile | 3 tiles, x1.04 | 4, x1.15 | 5, x1.37 |
| 30, 3 | 1 tile | 3, x1.02 | 6, x1.22 | 7, x1.43 | 8, x1.81 |
| 30, 6 | 1 tile | 1 tile | 2, x1.01 | 3, x1.09 | 4, x1.27 |
| 48, 6 | 1 tile | 2, x1.01 | 5, x1.18 | 7, x1.38 | 7, x1.73 |

"Combo" is Big Hit Combos + square 146. More than one tile starts to pay when the combo per tile is about as large as the share of Depth Charges.

**Waiting until all Golden Tiles show: only with very few (computed).** A Turn marks 1.3 to 2.4 on average, however many the player has (up to 10 tried).

| Golden Tiles left | Chance that one Turn shows all (20 to 48 tiles, 3 or 6 Depth Charges) |
|---|---|
| 2 | 48 to 55% |
| 4 | 7 to 10% |
| 6 | under 1% |
| 10 | about 0 |

So "4 to 5 Golden Tiles" is a wait of ten or more Turns, and each costs a blind click. Idleoneer's page says the same: a deal shows only a few, so keep few.

**Plain or Golden Tiles first: open (judgement).** A Golden Tile is used up when revealed, even if the Turn is then lost. Plain first saves them when a Depth Charge comes. Golden first shows their numbers before the risk, and may kill without any. Both sides have a point: #541 should measure it.

**Play until the Block is spent: sensible (judgement).** The Turn and its Hit go on after a Block, and the revealed Depth Charge even counts for the combo. Idleoneer has no such rule.

## Where they disagree

| Point | Who says what | The game |
|---|---|---|
| Golden or plain first | guides: plain; Idleoneer: Golden | both allowed; unmeasured |
| First purchases | Games Finder: currency; DigitalTQ: base damage first in its list; Idleoneer: currency only if it doubles its cost in the plan | depends on the horizon |
| Extra Lives | Games Finder: 9th; Idleoneer: measured each time | - |
| Discount of the 17th Sushi reward (Sushi 16) | Games Finder: 60%; idleon-advisor: 50% | 50% (#538) |
| The button breaks | idleon-advisor and the game's text: 25%; Idleoneer: 20, 35, 50, 65, 70% | as Idleoneer |
| 22nd Opponent | Games Finder: "Brainhead" twice | Raspberryhead |
| Number of Opponents | DigitalTQ: 23 in the text, 32 in the table | 32, 23 with a reward |
| Square that opens Minehead | wiki: J4; Games Finder and Idleoneer: J6 | square 129, J6 (`guess`: two against one, not read in the code) |

## Worth taking, by ticket

- **#541 (measure)**: test Idleoneer's ways (stop number, quiet phase) as the simple rule. Add: plain first against Golden first; go on until the Block is spent; the button saved up or used at once. Use the same seeds for all.
- **#542 (what to aim for)**: "gain per cost, and currency only if it returns at least twice its cost within the horizon" is a clear starting rule. It has no source for the factor 2. Idleoneer plans for one Opponent; the map's lean is most Opponents in 30 days, which it does not do.
- **#544 (planner)**: only the ratio of HP to base damage matters, so one table can serve many Opponents with the same tiles and Depth Charges. Compare upgrades by equal damage. Count unsure gains at their low end.
- **#545 (play)**: a quiet phase means many short Turns, so time per Turn matters.
- **#547 (page)**: show the chance to win a game, today, and by a date; and, when out of reach, how much more damage is needed.

## Open

1. How much a policy that looks at the whole state gains over Idleoneer's (#541).
2. What players on Discord do.
3. How long Idleoneer's search takes on a real account.
