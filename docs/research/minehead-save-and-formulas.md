# Minehead: rules of a game, formulas, and what the Save holds

Research for wayfinder ticket #538 (map #537). Raw material for a Game-data doc `docs/game-data/minehead.md` and for the simulator of #541.

## Sources

- **N.js**: the installed Steam game, `resources/app.asar`, `distBuild/static/game/N.js`, file dated 2026-12-20, md5 `48f9e379c345e799b2f119a39b58f375`, read 2026-12-24. The rules are in `_customBlock_Minehead`, `_customEvent_MineheadStuff` (one letter per step) and `_event_4` (clicks) of the actor behaviour that also runs Research, `_event_3` draws the screen. Tables: `CustomLists.MineheadUPG`, `CustomLists.Research`.
- **ITB**: IdleonToolbox, `parsers/world-7/minehead.ts` at commit `fe62dda1a1` (2026-12-16), and the `serverVars` of its public test Saves (`__test__/fixtures`). Facts only, no code taken.
- `lib/firebase.js` of the same install, for the server values.

Everything is **game code** unless a line says otherwise. Nothing was checked in the running game. `rnd` is a new uniform number in [0, 1) each time; `U<i>` is upgrade `i`'s quantity (below), `G<n>` a Grid bonus.

## Short answer

1. A full simulator can be written from this page. There are no hidden rules left except three numbers that must be measured or parsed: base damage, Mine Currency per hour, and Depth Charges per Opponent. **All three are on the screen.**
2. Inside a game, everything else comes from `Research` and `Spelunk[51]`, plus the all-grid multiplier the Research rules already compute.
3. The server values are **`A_MineHP` = 1.01 and `A_MineCost` = 1.31** in public Saves from 2026-08-10 to 2026-10-10. Today's values are unknown; the screen gives them, and so does one Firestore document the game itself reads.
4. IdleonToolbox's formulas agree with the game. It has none of the rules of play.
5. The Save does not say that a game is running or was lost.

## The rules of a game

### State

| What | Start of a game | Reset each Turn |
|---|---|---|
| Lives | `round(3 + U6)` | no |
| Opponent HP | `MaxHP(i)` | no |
| Blocks | `U10` | no |
| Golden Tiles left | `round(U8 + (Jelly 45 ? 1 : 0))` | no |
| Uses of the button that shows a Depth Charge | `U16` | no |
| Flags left | `U20` | no |
| Additive bonus, % | 0 | **no** |
| Blue Crown counter (0 to 2) | 0 | **no** |
| Saves of square 166 used | 0 | no |
| Crowns completed this Turn | 0 | yes |
| Button broke; its uses this Turn | no; 0 | yes |
| First click of the Turn still open | yes | yes |
| Tiles, revealed, crowns | - | yes |

`i` is the Opponent, `min(31, Research[7][4])`. START needs `Research[7][8] >= 1` and takes 1 **at once**.

### Dealing a Turn

`T` = columns x rows. In this order:

1. **Numbers**, for each tile. `v = floor(1 + min(min(12, U3/150) + rnd, U1))`. Then up to 17 times: if `v <= U1` and `rnd < 0.14 + min(0.06, U3/2000) + 0.5*U3/(U3 + 1500)`, `v += 1`; stop at the first failure. So the highest is `U1 + 1`. After that, if `U3 > 10`, 1 in 5,000 becomes tile 19.
2. For each tile `0 .. T-1`, three tests in this order, a later one overwriting an earlier one:
   - **Multiplier**, only if `U12 > 0`: `rnd < 0.05 + 0.08*U13/(U13 + 1000)`. Then `k = floor(min(3, U13/400) + rnd)`, and up to 9 times: if `k + 1 < U12` and `rnd < 0.18 + min(0.07, U13/2000) + 0.3*U13/(U13 + 1200)`, `k += 1`, stop at the first failure. Tile `min(29, 20 + k)`. The first `k` is not capped by `U12`.
   - **Jackpot**: `rnd < JackpotOdds` and no Jackpot is on the grid now. `JackpotOdds` = 0 if `U23 = 0`, else `0.01*(1 + U23/100)`.
   - **Additive**, only if `U17 > 0`: `rnd < 0.07 + 0.1*U18/(U18 + 1000)`. Then `k = floor(min(3, U18/400) + rnd)`, and up to 9 times: if `k + 1 < U17` and `rnd < 0.14 + min(0.06, U18/2000) + 0.25*U18/(U18 + 1200)`, `k += 1`. Tile `min(49, 40 + k)`.
3. **Depth Charges**: `min(T, Mines(i))` different tiles, chosen evenly, whatever was there. The same number **every Turn**.
4. For each tile `0 .. T-1` that is not a Depth Charge:
   - **Blue Crown** background with chance `BluecrownOdds` = 0 if `U14 = 0`, else `min(0.1, (1 + U15/100)/15)`. It is not visible before the tile is revealed.
   - **Golden**, while fewer are marked than Golden Tiles are left: chance `max(2, g*GoldTotal)/T`, `g` a new uniform number in [0.12, 0.4) per tile, `GoldTotal` the number at the start of a game. Marked in reading order, so with few left they sit near the top.

Positions are independent of kinds: nothing seen on hidden tiles tells a Depth Charge from another tile, except that a Golden Tile is safe.

### Tiles

| Id | What it does when revealed |
|---|---|
| 0 | Depth Charge |
| 1 to 9 | adds its number |
| 10 to 18 | adds `id + 1`, so 11 to 19 |
| 19 | adds **-1** |
| 20 to 28 | multiplies the Turn's damage by 1.2, 1.4, 1.6, 2, 3, 4, 5, 6, 7 |
| 29 | the "x8" tile multiplies by **nothing**: the check stops at 28 (a game fault). Only with `U12 = 10` or large `U13` |
| 30 | Jackpot: reveals `round(3 + U24)` more hidden tiles at random, never a Depth Charge (it gives up after 1,000 draws) |
| 40 to 49 | adds 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000 % to the additive bonus, for the whole game |

A tile's effect on the additive bonus, the Blue Crown counter and the Golden Tiles left happens **on reveal** and is kept if the Turn is later lost. Tiles a Jackpot reveals count like clicked ones, Golden and crowned ones too. Every third Blue Crown **of the game** (not of the Turn) completes a crown, which counts for the Turn it completes in.

### The Hit

```
sum   = numbers of the revealed tiles
Hit   = sum
      * BaseDMG
      * product of the revealed multiplier tiles
      * (1 + additive / 100)
      * (1 + revealed * (U9 + G146) / 100)
      * (1.5 + U14/100) ^ crowns completed this Turn
      * (lives <= 1 ? 1 + U11/100 : 1)
```

`revealed` counts **every** revealed tile: multipliers, Jackpots, and Depth Charges taken by a Block or shown by the button. With no number tile the Hit is 0. The Hit so far is drawn on the screen during the Turn.

ATTACK works once at least one tile is revealed. It takes the Hit off the HP, saves it as the best hit if it is higher, and ends the Turn. HP at 0 or less is a win. There is no limit on Turns, and an attack costs nothing. HP stays between Turns, not between games.

### A revealed Depth Charge

In this order:

1. **Square 166** ("Minehead Copium"): on the **first tile clicked in a Turn**, if fewer saves were used this game than the square's level, 60% that nothing happens (the game's text says 50%). The tile stays hidden, so the player now knows where a Depth Charge is. No Block is used.
2. **A Block**, if any is left: one is used, the tile is revealed and the Turn goes on.
3. **A life**: the Turn ends and its Hit is lost. If the Hit was still 0, `OptLacc[596]` goes up by 1 (the Equinox challenge "Hit a bomb instantly", needs 5 and 500). At 0 lives the game is lost. When exactly 1 life is left and `U19 >= 1`, Blocks become 1.

### The button that shows a Depth Charge

Each use reveals one random hidden Depth Charge at no cost. After use number `n` of this Turn (from 0) it breaks for the rest of the Turn with chance `min(0.7, 0.2 + 0.15*n)`: 20%, 35%, 50%, 65%, 70% (the text says 25%). With none hidden, a click does nothing and costs no use. As the shown tile counts as revealed, each use also adds to the combo and makes ATTACK possible.

### Flags

A Flag on a tile shows **at once** how many of its 8 neighbours are Depth Charges, without revealing the tile. Moving one is not possible.

### Pace and end

Clicks count from 3.8 s after START (2.2 s entrance, 1.6 s deal), and again 3.8 s after each ATTACK or lost life. 3 s after a win or a loss the screen closes and Mr. Minehead speaks; for the next game it must be opened again. While a game runs the screen's own close button does not work. Whether another key or a map change can close it was **not read**.

## Formulas outside a game

- **Upgrade quantity** `U<i>` = value per level x level, x2 if `Spelunk[51]` contains `i`.
- **Research level for upgrade `i`** = `1 + 3i + floor(i/3) + floor(i/11)`.
- **Upgrade cost** = `(5 + i + max(0, i-2)^1.3) * 2^max(0, i-4) * A_MineCost^max(0, i-9) / (1 + U26/100) * max(0.1, 1 - max(Sushi 1, Sushi 16)/100) * growth^level`. Sushi 1 is 30 and Sushi 16 is 50 once unlocked: they do not add up.
- **Buying** needs the currency, a level under the cap (caps of 999 and more are none) and the Research level.
- **HP of Opponent `i`** = `(5 + 2i + i^2) * 1.8^i * 1.85^floor(max(0, i-4)/3) * 4^floor(max(0, i-5)/7) * A_MineHP^max(0, i-9)`.
- **Depth Charges** = `clamp(1 - R + floor(i/3) + floor(i/7) + floor(i/13) + min(1, floor(i/15)) + floor(i/17), 1, 40)`, `R` = Superbit 66 + cloud 41 + Emporium 45 + `min(3, ceil(Spelunk[18][40]/2))`, at most 6.
- **Daily tries** = `3 + level of square 147`.
- **BaseDMG** = `(1 + U0 + U7 + U25 + Coral) * (1 + (U4 + U21 + U27)/100) * (1 + G167/100) * (1 + 0.5*Sailing[3][38]) * (1 + Legend/100) * (1 + Jelly 9 (30)/100)`.
- **Mine Currency per hour** = `G129 * (1 + Event 44) * (1 + G148/100) * max(1, Outpost) * (1 + Sushi 12 (50)/100) * (1 + 5*Research[20][14]/100) * (1 + Jelly 8 (25)/100) * (1 + ban_j) * (1 + Tasks[2][6][4]/10) * Comp143 * (Minehead 6 ? 1.5 : 1) * (1 + (U5 + U22 + U28*log10(best hit) + Coral)/100) * (1 + Button 1/100) * (1 + Arcade 62/100) * (1 + Atom 13/100) * (1 + Legend/100) * (1 + (G147 + G166 + Meal)/100)`.
- It is paid with Research time (`Research[7][3]`), like Research EXP, so AFK time counts at the Research AFK rate. Without square 129 it is 0.

### Upgrades

Cost at level 0 is with `A_MineCost` 1.31 and no discount. "Doubler": the game lets a Minehead Doubler go on it (`CustomLists.Research[59]`).

| i | Name | Cap | Growth | Per level | Research level | Cost at 0 | Doubler |
|---|---|---|---|---|---|---|---|
| 0 | Base Damage I | - | 1.10 | +1 base | 1 | 5 | yes |
| 1 | Numbahs | 17 | 6 | highest number +1 | 4 | 6 | no |
| 2 | Grid Expansion | 16 | 7.5 | next grid | 7 | 7 | no |
| 3 | Bettah Numbahs | - | 1.15 | 10 | 11 | 9 | yes |
| 4 | Mega Damage I | - | 1.12 | 5% | 14 | 11.5 | yes |
| 5 | Miney Farmey I | - | 1.10 | 10% | 17 | 28.3 | yes |
| 6 | Extra Lives | 7 | 250 | 1 | 21 | 68.3 | no |
| 7 | Base Damage II | - | 1.10 | +3 base | 24 | 161 | yes |
| 8 | Golden Tiles | 16 | 8 | 1 | 27 | 372 | yes |
| 9 | Big Hit Combos | - | 1.30 | 1% per tile | 31 | 850 | yes |
| 10 | Boom Blocker | 2 | 1e9 | 1 Block | 34 | 2.51e3 | yes |
| 11 | Final Round Fury | - | 1.30 | 2% | 38 | 7.34e3 | yes |
| 12 | Multiplier Madness | 10 | 35 | next multiplier | 42 | 2.13e4 | no |
| 13 | Moar Moar Multi's | - | 1.15 | 6 | 45 | 6.12e4 | yes |
| 14 | Triple Crown Hunter | 250 | 1.16 | 1% | 48 | 1.75e5 | yes |
| 15 | Crown Craze | 100 | 1.40 | 1% | 52 | 4.97e5 | yes |
| 16 | Legal Cheating Button | 20 | 6 | 1 use | 55 | 1.41e6 | yes |
| 17 | Awesome Additives | 10 | 35 | next additive | 58 | 3.96e6 | no |
| 18 | Always Adding | - | 1.15 | 5 | 62 | 1.11e7 | yes |
| 19 | Clutch Overtime Block | 1 | 1e5 | 1 Block | 65 | 3.11e7 | no |
| 20 | Classic Flags | 8 | 500 | 1 | 68 | 8.67e7 | no |
| 21 | Mega Damage II | - | 1.10 | 20% | 72 | 2.41e8 | yes |
| 22 | Miney Farmey II | - | 1.15 | 15% | 76 | 6.68e8 | yes |
| 23 | Jackpot Time | - | 1.14 | 1% | 79 | 1.85e9 | yes |
| 24 | Record Breaking Jackpots | 6 | 1000 | 1 tile | 83 | 5.09e9 | no |
| 25 | Base Damage III | - | 1.10 | +12 base | 86 | 1.40e10 | yes |
| 26 | El' Cheapo Upgrado | - | 1.15 | 1% | 89 | 3.85e10 | yes |
| 27 | Mega Damage III | - | 1.12 | 50% | 93 | 1.06e11 | yes |
| 28 | Miney Damagey Synergy | - | 1.25 | 2% per power of 10 | 96 | 2.90e11 | no |

Upgrade 29 (Research level 99) is a joke with cap 0. `U15` does nothing above 50, where the odds reach their cap: level 50, or 25 with a Doubler. Grids by level of 2: 3x3, 4x3, 5x3, 4x4, 6x3, 5x4, 6x4, 7x4, 6x5, 7x5, 8x5, 9x5, 10x5, 9x6, 10x6, 11x6, 12x6. The number upgrade's label skips 10, as the tiles do.

### Opponents

HP is with `A_MineHP` 1.01. Charges are for `R` = 0 / 3 / 6. `i` is the count beaten before. The reward counts while `Research[7][4] > i`.

| # | i | Name | HP | Charges | Reward | Feeds something this app automates |
|---|---|---|---|---|---|---|
| 1 | 0 | Bronzehead | 5 | 1/1/1 | x1.10 damage and drop rate | no |
| 2 | 1 | Gemhead | 14.4 | 1/1/1 | +2% Research AFK | **Research** |
| 3 | 2 | Yarnhead | 42.1 | 1/1/1 | +1 Lens | **Research** |
| 4 | 3 | Sashimihead | 117 | 2/1/1 | +40 levels for Blooming Axe | no |
| 5 | 4 | Bleckhead | 304 | 2/1/1 | +1% damage per Weapon Power | no |
| 6 | 5 | Saturnhead | 756 | 2/1/1 | Bubba's upgrades cost half | no |
| 7 | 6 | Basshead | 1.80e3 | 3/1/1 | x1.5 Mine Currency | **Minehead** |
| 8 | 7 | Kelphead | 7.70e3 | 4/1/1 | one more Atom (13, Mine Currency) | **Minehead**, once the Atom is levelled |
| 9 | 8 | Snouthead | 1.73e4 | 4/1/1 | +2 Exotic Market buys a week | no |
| 10 | 9 | Threadhead | 3.82e4 | 5/2/1 | +80 blessing levels | no |
| 11 | 10 | Clownhead | 1.54e5 | 5/2/1 | +3% Research AFK | **Research** |
| 12 | 11 | Goldhead | 3.32e5 | 5/2/1 | x1.25 Sushi bucks | **Sushi Station** |
| 13 | 12 | Maizehead | 2.82e6 | 6/3/1 | +1 Lens | **Research** |
| 14 | 13 | Ironhead | 1.10e7 | 7/4/1 | +30 Grind Time levels a day | no |
| 15 | 14 | Purrhead | 2.28e7 | 8/5/2 | +2% grand discovery per Spelunking level | no |
| 16 | 15 | Screamhead | 4.72e7 | 10/7/4 | +10 Kattlekruk bubble levels a day | no |
| 17 | 16 | Ballhead | 1.79e8 | 10/7/4 | Magnesium Atom +20 days | no |
| 18 | 17 | Grosshead | 3.64e8 | 11/8/5 | x1.05 Chemical Plants | no |
| 19 | 18 | Blindhead | 7.36e8 | 12/9/6 | +1 Trimmed Construction slot | **Construction** |
| 20 | 19 | Detahead | 1.10e10 | 12/9/6 | x1.25 Monument AFK hours | no |
| 21 | 20 | Brainhead | 2.19e10 | 12/9/6 | +1 Lens | **Research** |
| 22 | 21 | Raspberryhead | 4.38e10 | 14/11/8 | +2% Hat Rack bonus | no |
| 23 | 22 | Leopahead | 1.61e11 | 14/11/8 | x1.5 daily amber | no |
| 24 | 23 | Baldhead | 3.18e11 | 14/11/8 | nothing yet | no |
| 25 | 24 | Royalhead | 6.27e11 | 15/12/9 | nothing yet | no |
| 26 | 25 | Stouthead | 2.28e12 | 15/12/9 | nothing yet | no |
| 27 | 26 | Chillhead | 1.79e13 | 16/13/10 | nothing yet | no |
| 28 | 27 | Summerhead | 3.49e13 | 17/14/11 | nothing yet | no |
| 29 | 28 | Tentahead | 1.26e14 | 18/15/12 | nothing yet | no |
| 30 | 29 | Humungohead | 2.45e14 | 18/15/12 | nothing yet | no |
| 31 | 30 | Mr. Minehead | 4.75e14 | 19/16/13 | nothing yet | no |
| 32 | 31 | Boghead | 1.70e15 | 19/16/13 | nothing yet | no |

Boghead stays the Opponent for good after 31 wins, and `Research[7][4]` keeps counting up. "Construction" is what the app already automates or has planned (#462).

### The daily reset

When `TimeAway.ShopRestock` reaches 0 the game sets `Research[7][8] = DailyTries`: not added, so unused tries are lost, and several days away give one day's tries. The same second also refills the Observation rolls. Buying a level of square 147 adds one try at once. A win gives `min(DailyTries, tries + 1)`.

## Where each input is

### Needed to simulate a game

| Input | Where | Read by the app today |
|---|---|---|
| Opponent `i`, currency, best hit, tries | `Research[7][4]`, `[5]`, `[6]`, `[8]` | `[4]` only, for the Lenses and Sushi bucks |
| Upgrade levels | `Research[8][0..28]` | no |
| Doubled upgrades | `Spelunk[51]`, a list of ids | no (`[52]` is Sushi's) |
| `G146`, level of 147 and 166 | `Research[0]`, `[1]` and the all-grid multiplier | yes, `src/shared/research/rules.ts` |
| Jelly 45 (one Golden Tile) | `Research[7][9] > 45` | the field yes, this bonus no |
| **BaseDMG** | **screen**, Upgrades tab, "Base DMG" | no |
| **HP and Depth Charges** of the next Opponent | **screen**, first tab | no |
| Research level | `Lv0_<char>[20]`, active character | yes |

### Needed only to add the screen numbers up from the Save

No parser here reads these, unless noted.

| Term | Save field |
|---|---|
| Coral, in BaseDMG and in currency | `5 * max(0, TowerInfo[23] - 200)` |
| Nomenclature artifact | `Sailing[3][38]` |
| Legend talent 40 | `50 * Spelunk[18][40]`; also the Depth Charge cut |
| Jelly 8, 9 | `Research[7][9]` |
| Superbit 66 | `Gaming[12]` holds letter 66 |
| Cloud 41 (all characters at level 1000) | `WeeklyBoss.d_41 == -1` |
| Emporium 45 | `Ninja[102][9]` holds letter 45 |
| Event 44 | `OptLacc[311]` holds letter 44 |
| Outpost | `RoyalG[3][2] == 3`: `1 + 4x/(40 + x)`, `x = max(1, S - 6)`, `S` a sum over `RoyalMaps` that was **not** traced further |
| Ore Munchers | `Research[20][14]` |
| `ban_j` | `BundlesReceived.ban_j == 1` |
| Merit | `Tasks[2][6][4]` |
| Companion 143 | x2 owned, x3 upgraded (`companion`) |
| Button 1 | `OptLacc[594]` presses: +3 for each press that falls in group 1 of 9 (5 presses a group), then companion 147 and square 125. The Sushi parser does the same for group 2 |
| Arcade 62 | `ArcadeUpg[62]`, `decay` 25, 100; x2 at 101, more at 102, x2 with companion 27 |
| Atom 13 | `Atoms[13]`, 1% a level; needs reward 8 to be bought |
| Meal | the "Divorce Cake" bonus: `Meals` and all that raises meals |
| Sushi 1, 12, 16 | as in [sushi-station.md](../game-data/sushi-station.md) |
| Doublers owned | `Menagerie[3][8] + 3 (ban_l) + companion 149 (1, or 2 upgraded)`; left = owned - `Spelunk[51].length` |

### Measure or add up

**Recommended: measure, as Research does (ADR 0051).**

- The Upgrades tab prints lives, Mine Currency per hour, base damage and each upgrade's cost. Base damage and currency are rounded to a whole number up to 1e8 and shortened above it, so a small base damage is read with an error of up to 0.5.
- Mine Currency per hour also follows from two Saves with nothing bought in between: the gain in `[7][5]` over the time paid.
- To know what the **next** level of a damage upgrade gives, split the measured number: `BaseDMG = (1 + U0 + U7 + U25 + Coral) * (1 + (U4 + U21 + U27)/100) * rest`. Coral is one field; `rest` is what is left over, and no single source of it needs a parser. The same split works for currency with `U5 + U22 + U28*log10(best hit) + Coral`.
- The discount from Sushi 1 and 16 comes out of any cost on the screen in the same way.

## The server values

- The game reads both from the Firestore document **`_vars/_vars`** of its own project, when it starts and again later (`lib/firebase.js`). A missing or smaller value counts as 1.
- **Public Saves with the values**: 4 of ITB's test Saves, from 2026-08-10, 08-11, 08-20 and 10-10, all say `A_MineHP` 1.01 and `A_MineCost` 1.31. Current value: **unknown**, likely the same (`guess`).
- They are **not** in the Save or the Local save. The app's own envelope always has `serverVars: null` (`src/mainview/firebase/cloudsave-subscription.ts`).
- **Where the app can get them**:
  1. **The screen**: `A_MineHP = (HP shown / HP by formula with 1)^(1/(i-9))` from the 11th Opponent on (`i >= 10`). `A_MineCost` the same way from the cost of an upgrade `i >= 10`. Below those they have no effect, so nothing is missing.
  2. **Firestore**: `_vars/_vars` through the connection the app already has for the cloud save. ITB does this. Not tried here.
- `A_MineHP` matters little (1.03x at the 13th Opponent, 1.24x at the last). `A_MineCost` matters a lot: 2.2x at upgrade 12, 170x at upgrade 28.

## When the Save shows a game

| Moment | What changes in the game's memory |
|---|---|
| START | `[7][8]` down 1 |
| ATTACK | `[7][6]` if it is a new best; `Tasks[0][6][2]` likewise |
| A life lost with a Hit of 0 | `OptLacc[596]` up 1 |
| A win | `[7][4]` up 1, `[7][8]` up 1 (to the maximum) |
| A loss | **nothing** |

The change reaches the Local save with the game's next write, about 3 minutes apart (#363). So a try that is gone and no new win means a game that is running, was lost, or was cut off: the Save cannot tell which. Lives, HP and the tiles are never saved, so a game that is cut off is a try lost. The screen must say how a game ended.

## IdleonToolbox against the game

- **The same**: costs, Research levels, HP, Depth Charges, tries, lives, base damage, currency, odds of Blue Crowns and Jackpots, rewards, Doublers.
- **Not there**: how tiles are dealt, the Hit, Blocks, square 166, the button's odds, the tile 29 fault, the +1 on tiles 10 to 18.
- **Differs, without effect**: `log10` against the game's `ln(x)/2.30259`; the Weapon Power it uses for reward 5 comes from its own choice of character.

## Corrections to the map's leads

- The Hit's multiplier for tiles is `revealed x (Big Hit Combos + square 146)`, not Big Hit Combos alone.
- Blue Crowns are counted over the whole game, in threes.
- The additive bonus survives a lost life, so an additive tile is worth something even in a Turn that fails.
- The next Opponent of the Sample Save (the 13th) has about 2.82e6 HP and 6 Depth Charges, less one for each cut the account has.

## Open

1. Today's server values.
2. That tiles 10 to 18 are drawn as 11 to 19 (#539).
3. What closes the screen during a game besides its own button (#539).
4. What the Outpost sum is made of. Not needed if the currency is measured.

**Positions, as a lead for #539** (game pixels, from the click code): START x 296 to 565, y 378 to 409. ATTACK 528 to 630, 22 to 65. The Depth Charge button 130 to 175, 23 to 67. Flags 782 to 829, 21 to 70. Tile in column `c`, row `r`: left `483 - 29*cols + 58c`, top `271 - 30*rows + 60r`, 52 x 52. Buy button of visible row `n` (0 to 5): 599 to 697, `148 + 52n` to `189 + 52n`. Tabs: x 132 to 334, 362 to 542, 567 to 720, y 74 to 106. Close 707 to 748, 7 to 53.
