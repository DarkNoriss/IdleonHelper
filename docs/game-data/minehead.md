# Minehead (World 7)

What the Save says about **Minehead**, what it does not, and the formulas that give its numbers a meaning. Read by `src/parsers/minehead.ts`. Words as in `CONTEXT.md`. Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js` (file dated 2026-12-20, md5 `48f9e379c345e799b2f119a39b58f375`), read on 2026-12-24 for #538 and #559: `_customBlock_Minehead`, `_customEvent_MineheadStuff`. Tables: `CustomLists.MineheadUPG`, `CustomLists.Research`.
- **ITB**: IdleonToolbox at commit `fe62dda1a1`, `parsers/world-7/minehead.ts`, and the `serverVars` of its public test Saves. Its formulas agree with N.js.
- **Live**: the Minehead screens, 99 levels bought and 4 games played on 2026-12-24 (#539).
- The write-ups are on the branches `research/minehead-save-and-formulas` (with the rules of a game: the deal, the tiles, the **Hit**) and `research/minehead-screens`.

`G<n>` is the bonus of **Grid square** `n` ([research.md](research.md#formulas)), `U<i>` the quantity of **Minehead upgrade** `i` ([below](#formulas)).

## `Research`

The key is shared: [research.md](research.md#research) has its other indices and its form. The **Minehead page** also reads every character's Research level ([research.md](research.md)): the active one's opens the **Minehead upgrades**.

| Key                            | Type / unit | Meaning                                                                                                                              | How we know                                                                           | Confidence | Checked    |
| ------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ---------- | ---------- |
| `Research[7][4]`               | int         | **Opponents** beaten, and so the index of the next one, from 0. The last of the 32 stays for good, and the count goes on             | N.js; the 13th and 14th Opponent on screen had the HP the formula gives for 12 and 13 | verified   | 2026-12-24 |
| `Research[7][5]`               | number      | **Mine Currency**                                                                                                                    | N.js                                                                                  | game code  | 2026-12-24 |
| `Research[7][6]`               | number      | The best **Hit** ever. An ATTACK raises it, also in a game that is then lost                                                         | N.js                                                                                  | game code  | 2026-12-24 |
| `Research[7][8]`               | int         | **Daily tries** left. START takes one at once; a win gives one back, up to the daily number                                          | N.js; the count on the screen fell and rose so. The Save was not read beside it       | game code  | 2026-12-24 |
| `Research[8][0..28]`           | int, level  | Level of each **Minehead upgrade**, in the game's order                                                                              | N.js; base damage worked out from `[0]`, `[4]` and `[7]` is the one on the screen     | verified   | 2026-12-24 |
| `Research[8][29]`              | int         | Level of an upgrade whose cap is 0                                                                                                   | N.js                                                                                  | game code  | 2026-12-24 |
| `Research[8][30..49]`          | int         | **unknown**, 0 here                                                                                                                  | No upgrade has the number                                                             | unknown    | -          |
| `Research[0][129]`             | int, level  | Minehead is open from level 1 on: without it the town's button does nothing and no **Mine Currency** comes                           | N.js: the button and `CurrencyGain` ask for it                                        | game code  | 2026-12-24 |
| `Research[0][147]`             | int, level  | One more **daily try** each. Buying a level also adds a try at once                                                                  | N.js, `DailyTries`                                                                    | game code  | 2026-12-24 |
| `Research[0][146]`             | int, level  | `G146`: percent for each revealed tile, added to Big Hit Combos                                                                      | N.js, `BonusDMGperTilePCT`                                                            | game code  | 2026-12-24 |
| `Research[0][166]`             | int, level  | How many first tiles in one **Minehead game** can be saved from a **Depth Charge**, with 60% each (the game's text says 50%)         | N.js                                                                                  | game code  | 2026-12-24 |
| `Research[0][148]`, `[0][167]` | int, level  | `G148`: percent more **Mine Currency**. `G167`: percent more base damage                                                             | N.js                                                                                  | game code  | 2026-12-24 |
| `Research[7][9]`               | int         | Jelly Operator bosses beaten: above 45, one more **Golden Tile**; above 8, 25% more **Mine Currency**; above 9, 30% more base damage | N.js                                                                                  | game code  | 2026-12-24 |

## What cuts Depth Charges

Four things outside Minehead, at most 6 **Depth Charges** together.

| Key               | Type / unit | Meaning                                                                                                  | How we know                                                  | Confidence | Checked    |
| ----------------- | ----------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------- | ---------- |
| `Gaming[12]`      | string      | One fewer with Super Bit 66: its letter `答` is in it                                                    | N.js, `Mines_Opp`; the letter from ITB's `number2letter`     | game code  | 2026-12-24 |
| `WeeklyBoss.d_41` | int         | One fewer with cloud 41 finished, `-1`. A missing entry counts as not finished                           | N.js, `CloudBonus`                                           | game code  | 2026-12-24 |
| `Ninja[102][9]`   | string      | One fewer with Emporium bonus 45: a capital `S` is in it                                                 | N.js, `EmporiumBonus`; the letter from ITB's `number2letter` | game code  | 2026-12-24 |
| `Spelunk[18][40]` | int, level  | Legend talent 40: one fewer for every 2 levels, rounded up, at most 3. It raises damage and currency too | N.js                                                         | game code  | 2026-12-24 |

The four together agreed with the screen for the 13th and 14th **Opponent**, 3 and 4 **Depth Charges** (#539). That checks their sum on one account, not each letter.

**The Sample Save cannot tell all four**: its `Ninja` value is empty, so Emporium 45 is unknown there and so is every number of **Depth Charges** worked out from it. The parser gives `null` for a cut that cannot be read, never "no".

## Doublers

| Key               | Type / unit | Meaning                                                                                                          | How we know                   | Confidence | Checked    |
| ----------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------- | ---------- | ---------- |
| `Spelunk[51]`     | int[]       | The **Minehead upgrades** that hold a **Minehead Doubler**, by index: each counts twice for good. `[]` with none | N.js, `UpgradeQTY`            | game code  | 2026-12-24 |
| `Menagerie[3][8]` | int, level  | Menagerie boost 8: one Minehead Doubler a level                                                                  | N.js, `MineheadDoublersOwned` | game code  | 2026-12-24 |

Owned = `Menagerie[3][8]` + 3 with `BundlesReceived.ban_l` + companion 149 (1, or 2 upgraded) (game code). The last two also count in full for the Sushi Station's [Doublers](sushi-station.md#doublers). Available = owned - length of `Spelunk[51]`. `parseMinehead` reads both the doubled upgrades and the number owned (#565). A source it cannot read makes the number **unknown**, unlike the Sushi Station's count, which takes it for 0. The **Sample Save** carries no purchases, so the number is unknown there. A pet bonus token (`OptLacc[606]`) turns companion 149 on here too: `guess`, taken over from the Sushi Station's Doublers, which read the same companion.

**Which upgrades take one** is a list of the game, `CustomLists.Research[59]` (game code): 0, 3 to 5, 7 to 11, 13 to 16, 18, 21 to 23 and 25 to 27, `takesDoubler` in `src/shared/minehead/tables.ts`. The ranking on the **Minehead page** names no other and none that holds one already. Whether the game also asks for the Research level or a first level of the upgrade is **unknown**; the ranking names none at level 0, as there is nothing to double yet.

## The daily reset

When `TimeAway.ShopRestock` ([research.md](research.md#clocks)) reaches 0, the game **sets** `Research[7][8]` to `3 + level of square 147` (game code). Unused tries are lost, and several days away give one day's tries. The **Observation rolls** come back in the same second.

The dashboard shows the tries left as a **Daily allowance** (`src/shared/daily-allowance.ts`), while Minehead is open and an **Opponent** is left. If one of these three cannot be read, it shows none. The `play` mode sees the tries on the **Opponent** tab before each **Minehead game** and after it (#569). What it saw stands, on the dashboard and the **Minehead page**, until a Save comes that the game wrote later: one written at least 5 minutes after the look (`src/shared/save-lag.ts`, as for the Jewel Cogs), with another `TimeAway.GlobalTime` than the Save of then.

**What is due** (#571, `src/shared/minehead/due.ts`) is decided from the same fields. The reset by our clock is when the app got the Save plus `TimeAway.ShopRestock`, as the game's clock can be slow. Once that has passed, a Save with no tries left is taken for one of the old day, until a newer one comes. Something that holds for the rest of the day ends when a Save's `TimeAway.GlobalTime` reaches the reset that was next then. The active character's `CurrentMap`, `KLA`, `InventoryOrder` and `BuffsActive` ([world-map.md](world-map.md#keys)) say whether it can go to the World 7 town.

## When the Save shows a game

All game code, but for the win and the try given back, which were seen on the screen (#539).

| Moment                      | What changes in the game's memory                                              |
| --------------------------- | ------------------------------------------------------------------------------ |
| START                       | `Research[7][8]` down 1                                                        |
| ATTACK                      | `Research[7][6]`, and `TaskZZ0[6][2]` likewise, when the **Hit** is a new best |
| A life lost with a Hit of 0 | `OptLacc[596]` up 1, the count of the Equinox challenge "Hit a bomb instantly" |
| A win                       | `Research[7][4]` up 1; `Research[7][8]` up 1, to the daily number at most      |
| **A loss**                  | **Nothing**                                                                    |

- **The Save never shows a loss or a running game.** Lives, HP and tiles are not in it. A try gone without a new win is a game that runs, was lost or was cut off, and the Save cannot tell which. Only the screen says how a game ended.
- A change reaches the Local save with the game's next write, about 3 minutes apart (#363).

## Base damage and Mine Currency per hour

Both are **measured on the screen** (ADR 0074), so the parser reads little more than what splits a measured number for the next level of an upgrade: `Tower[23]`, beside the levels and the best **Hit**. One case adds base damage up from the Save: an **unfinished game** of which the app remembers nothing, until its first **Hit** shows the true one (ADR 0075, `src/shared/minehead/base-damage.ts`). For that the parser reads `Sailing[3][38]` too. It reads `Sushi[5]` for the discount on every upgrade. The other terms are here for whoever adds them up. All are game code, 2026-12-24.

| Key                     | Type / unit   | Meaning                                                                                                                                       | Confidence |
| ----------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `Tower[23]`             | int, level    | `Coral = 5 * max(0, level - 200)`, a Dancing Coral bonus, in both                                                                             | game code  |
| `Spelunk[18][40]`       | int, level    | `Legend`: 50% a level, in both                                                                                                                | game code  |
| `Sailing[3][38]`        | int, tier     | An artifact: 50% base damage a tier                                                                                                           | game code  |
| `OptLacc[311]`          | string        | `Event44`: 1 when Event Shop bonus 44, a capital `R`, is in it                                                                                | game code  |
| `RoyalG[3][2]`          | int           | `Outpost`: when it is 3, `1 + 4x/(40 + x)` with `x = max(1, S - 6)`. `S` is a sum over `RoyalMaps`; what it counts is **unknown**             | game code  |
| `Sushi[5]`              | int, per Tier | `Sushi12`: 50 with more than 12 kinds of Sushi found. `Sushi1`, `Sushi16`: 30 and 50, cheaper upgrades ([sushi-station.md](sushi-station.md)) | game code  |
| `Research[20][14]`      | int, level    | `OreMunch`: 5% a level                                                                                                                        | game code  |
| `BundlesReceived.ban_j` | 0, 1          | `BanJ`: twice the currency                                                                                                                    | game code  |
| `TaskZZ2[6][4]`         | int, level    | `Merit`: 10% a level                                                                                                                          | game code  |
| `companion.l`           | string[]      | `Comp143`: x2 owned, x3 upgraded                                                                                                              | game code  |
| `OptLacc[594]`          | int, presses  | `Button1`: 3 for each press in group 1 of 9, 5 presses a group; companion 147 and square 125 raise it                                         | game code  |
| `ArcadeUpg[62]`         | int, level    | `Arcade62`: `25 * level / (level + 100)`; twice that above level 100, and twice with companion 27                                             | game code  |
| `Atoms[13]`             | int, level    | `Atom13`: 1% a level. The 8th **Opponent** opens it                                                                                           | game code  |
| `Meals`                 | -             | `Meal`: the bonus of the meal "Divorce Cake". What raises meals was not followed                                                              | game code  |

`Tower[23]` is the level of the Summereading Shrine ([construction.md](construction.md#buildings)). The Sample Save has 210, a `Coral` of 50, and with that the levels bought take base damage from 5,870 to 9,522, as seen live (#539). 5,870 also needs `Sailing[3][38]` at 5. That is worked out from the number on the screen, not read: the Sample Save's `Sailing` is empty until the next refresh from a raw Save.

`OptLacc`, `BundlesReceived` and `companion.l` stay `unknown` in the [key index](README.md#the-sample-save), as they hold purchases. `RoyalG`, `RoyalMaps`, `ArcadeUpg`, `Meals` and `TaskZZ0` stay `unknown` too: nothing reads them for Minehead.

## Formulas

All **game code**. `i` counts from 0, `min1(x)` is `floor(x)` but at most 1. What was seen live (#539): the HP and **Depth Charges** of two **Opponents**, base damage exactly, and the costs of 99 levels within 3%.

```
U<i>          = value per level * level, twice that when Spelunk[51] holds i
Research level for upgrade i = 1 + 3i + floor(i/3) + floor(i/11)
cost(i)       = (5 + i + max(0, i-2)^1.3) * 2^max(0, i-4) * A_MineCost^max(0, i-9)
                / (1 + U26/100) * max(0.1, 1 - max(Sushi1, Sushi16)/100) * growth^level
HP(i)         = (5 + 2i + i^2) * 1.8^i * 1.85^floor(max(0, i-4)/3)
                * 4^floor(max(0, i-5)/7) * A_MineHP^max(0, i-9)
cuts          = SuperBit66 + cloud41 + Emporium45 + min(3, ceil(Spelunk[18][40]/2))
DepthCharges(i) = 1 - cuts + floor(i/3) + floor(i/7) + floor(i/13) + min1(i/15) + floor(i/17),
                at least 1 and at most 40
daily tries   = 3 + level of square 147
lives         = 3 + U6

base damage   = (1 + U0 + U7 + U25 + Coral) * (1 + (U4 + U21 + U27)/100) * (1 + G167/100)
                * (1 + 0.5*Sailing[3][38]) * (1 + Legend/100) * (1 + Jelly9/100)

currency/hour = G129 * (1 + Event44) * (1 + G148/100) * max(1, Outpost) * (1 + Sushi12/100)
                * (1 + OreMunch/100) * (1 + Jelly8/100) * (1 + BanJ) * (1 + Merit/100) * Comp143
                * (1.5 with 7 Opponents beaten) * (1 + (U5 + U22 + U28*log10(best Hit) + Coral)/100)
                * (1 + Button1/100) * (1 + Arcade62/100) * (1 + Atom13/100) * (1 + Legend/100)
                * (1 + (G147 + G166 + Meal)/100)
```

**Mine Currency** is paid with Research time (`Research[7][3]`), so time away counts at the Research AFK rate.

**The two server values**, `A_MineHP` and `A_MineCost`, are in no Save. The game reads them from its own server, and one below 1 counts as 1. Public test Saves of 2026-08-10 to 2026-10-10 have 1.01 and 1.31, and the HP and the costs seen on 2026-12-24 agree with these. They matter only from the 11th **Opponent** and from upgrade 10 on, so an HP or a cost on the screen gives them.

**Mine Currency per hour from two Saves** (#565): the gain in `Research[7][5]` over the game's clock (`TimeAway.GlobalTime`) between two Saves with the same **Minehead upgrades**, the same **Opponents** beaten and at most 15 minutes apart, since the clock goes on while the game is closed and the pay does not. So it is the rate while the game runs. Not compared with the screen yet.

## The Upgrades tab

What the `buy` mode reads instead of the Save (#570, `src/bun/scripts/world7/minehead/upgrades-tab.ts`). From N.js, and on four Frames of #539 unless marked.

- **A row's button tells whether the Minehead Doubler switch is on.** With it off the button is `UPGRADE`, lit when the level can be bought, and grey when it cannot or while the mouse is down on it. With it on, every row shows another picture, and a click there places a **Minehead Doubler** instead (game code; not seen live, as the account owns none). The switch itself is there only with a Minehead Doubler owned.
- **Costs and the Mine Currency owned** are rounded **up** to three digits from 1,000 on, so the true number is the one shown or up to one step less.
- **A level shows its last one** behind a slash only for upgrades that have one. At the last level the row says `MAX LV`, with no cost and no currency (game code).
- **A row above the active character's Research level** shows only the level it needs.
- **Mine Currency comes in while the shop is open.** When it is paid is **unknown**; the mode allows ten minutes of it on top of what it counts, a `guess`.

**From the screen** (#569): before each **Minehead game** the `play` mode reads base damage, **Mine Currency** per hour and the lives on the Upgrades tab, and HP, **Depth Charges** and tries on the **Opponent** tab (`src/bun/scripts/world7/minehead/tab-numbers.ts`). It keeps base damage, the rate and the server value behind the HP with the time and the levels of the Save of then. So the **Minehead page** can count them for later levels, and it takes the rate from the screen before the one from two Saves. All of it is dropped once a Save has another character in play. `A_MineCost` is measured by the `buy` mode (#570), on the rows from the 11th upgrade on that it goes to: the value held stands while the shown cost fits it, else the one with two decimals that fits is taken (that it has two decimals is a `guess`, as both known values have). With none that fits, nothing is kept. So after another value the next plan has the right costs. `buy` keeps base damage and the rate as well. **Minehead Auto** (#572) reads both the same way, and plans by the Research level of the active character (`Lv0_<n>`, index 20) as the page does.

## Open questions

1. What `Research[8][30..49]` is for.
2. What `S` in the Outpost bonus counts. Not needed while the currency is measured.
3. Each letter of the cuts by itself, seen in the game. Only their sum was.
4. How an account that never opened Minehead stores `Research[7]`, `[8]` and `Spelunk[51]`. The parser says unknown for what is not there.
5. Whether a **Minehead Doubler** can go on an upgrade that the Research level does not open or that has no level.
