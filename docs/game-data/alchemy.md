# Alchemy (World 2)

What the Save says about Bubbles, Vials, what they cost, and the Particle upgrades of a day. Read by `src/parsers/alchemy.ts` (types in `src/types/alchemy.ts`) and, for the dashboard's daily tile, `src/parsers/particle-upgrades.ts`. The game's tables of Bubbles and Vials are in `src/shared/alchemy/bubbles.ts` and `vials.ts`, the formulas in `formulas.ts`. Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js` (dated 2026-12-20, md5 `48f9e379c345e799b2f119a39b58f375`), read on 2026-12-25 for #633 and #688.
- **ITB**: IdleonToolbox at commit `e0840eadb4`, for the names of achievements.
- The write-up is on the branch `research/alchemy-bubbles-save-and-formulas`.

Nothing here was checked in the running game. Everything counts from 0.

## Fields

| Key                           | Type / unit    | Meaning                                                                                                                                                   | How we know | Confidence | Checked    |
| ----------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ---------- |
| `CauldronInfo[0..3][i]`       | int, level     | Bubble `i` of Power, Quicc, High-IQ, Kazam. 0: not found yet. The list is longer than the 35 places of the game's table; what stands past 34 is no Bubble | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[4][i]`          | int, 0..13     | Level of Vial `i`, 87 of them. 0: not found yet                                                                                                           | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[6][0..3]`       | number         | The liquids owned. Below 0: the account does not have that liquid yet                                                                                     | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[10][10]`        | int            | Bargain Tags bought since the daily reset; each makes the next x1.19 dearer                                                                               | N.js        | game code  | 2026-12-25 |
| `CauldronInfo`, other         | -              | Not mapped here                                                                                                                                           | -           | unknown    | -          |
| `CauldUpgLVs[4c + 2]`         | int, level     | The Cost Boost of cauldron `c`. `CauldronInfo[8]` is always empty in the Save: the game moves it here                                                     | N.js        | game code  | 2026-12-25 |
| `CauldUpgLVs`, other          | -              | Not mapped yet                                                                                                                                            | -           | unknown    | -          |
| `OptLacc[62]`                 | int            | Bargain Tags held. Any Bubble upgrade sets it to 0                                                                                                        | N.js        | game code  | 2026-12-25 |
| `OptLacc[135]`                | int            | Particle upgrades left today. The daily reset sets it to [the number a day](#particle-upgrades)                                                           | N.js        | game code  | 2026-12-25 |
| `OptLacc[383]`                | number         | Prisma fragments owned                                                                                                                                    | N.js        | game code  | 2026-12-25 |
| `OptLacc[384]`                | string         | The Prisma bubbles: `_`, `a`, `b` or `c` for the cauldron, the place in it, a comma, as `_16,a3,`. Starts as the number 0, which can stay in front        | N.js        | game code  | 2026-12-25 |
| `OptLacc[453]`                | int            | Which Meritocracy bonus the week has; 20 raises Vials                                                                                                     | N.js        | game code  | 2026-12-25 |
| `Atoms[4]`                    | int, level     | Boron atom: opens Particle upgrades at level 1, and gives 2 a day for each level                                                                          | N.js        | game code  | 2026-12-25 |
| `Divinity[39]`                | number         | Particles owned                                                                                                                                           | N.js        | game code  | 2026-12-25 |
| `Divinity`, other             | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `AchieveReg[108]`             | int            | `-1` once the achievement is done: Bubbles are 10% cheaper. Its name, "S-M-R-T", is ITB's                                                                 | N.js        | game code  | 2026-12-25 |
| `AchieveReg[293]`             | int            | `-1` once the achievement is done: 10 more Particle upgrades a day. Its name, "All Hail Purrmep", is ITB's                                                | N.js        | game code  | 2026-12-25 |
| `AchieveReg`, other           | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `UpgVault[42]`                | int, level     | Vial Overtune: every Vial 10% higher a level, at most level 3                                                                                             | N.js        | game code  | 2026-12-25 |
| `UpgVault`, other             | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `Holes[11][65..70]`           | number         | The six Gambit times, for Gambit bonus 13: [construction.md](construction.md#fields-of-other-features)                                                    | N.js        | game code  | 2026-12-25 |
| `GreenStacks`                 | list of string | The items the game has counted as a stack of 10 million                                                                                                   | N.js        | game code  | 2026-12-25 |
| `ChestOrder`, `ChestQuantity` | lists          | [The storage chest](research.md#the-storage-chest)                                                                                                        | N.js        | game code  | 2026-12-25 |

**Which field says that Alchemy is open** is **unknown**.

The fields that only raise Prisma bubbles are in [their own table](#the-multiplier-of-prisma-bubbles).

**Left out of the Sample Save**: `OptLacc`, as it holds purchases; `ChestOrder`, `ChestQuantity`, `GreenStacks` and `Cards1`, which show someone's items; and `AchieveReg`, until it is trimmed again from a raw Save. They stay `unknown` in the [key index](README.md#the-sample-save). `Arcane`, `ArcadeUpg`, `CauldronP2W`, `CauldUpgLVs`, `Divinity`, `FarmUpg` and `UpgVault` are `partly`, and their values are still empty until that same refresh. A test that needs one puts a made-up value in.

**Unknown is not 0**: a field the Save lacks is `null` in what the parser gives, and a number that turns on it is a range from the least to the most it can be.

## Bubbles

All of this is game code. `lv` is a level, `x1` and `x2` the Bubble's two numbers, `i` its place in its cauldron.

There are 133: 34 of Power and 33 of each other. The places after them are fillers. 21 are active: they work only while a character has them equipped, and never are Prisma bubbles.

| Function     | What it gives                                                                                | Limit        |
| ------------ | -------------------------------------------------------------------------------------------- | ------------ |
| `decay`      | `x1 x lv / (lv + x2)`                                                                        | `x1`         |
| `decayMulti` | `1 + x1 x lv / (lv + x2)`                                                                    | `1 + x1`     |
| `addDECAY`   | `x1 x lv` to level 50,000, above it `50,000 x1 + 50,000 x1 x (lv - 50,000) / (lv + 100,000)` | `100,000 x1` |
| `bigBase`    | `x1 + x2 x lv`                                                                               | none         |

A Prisma bubble's bonus is multiplied as a whole, so a `decayMulti` one also in its 1.

### What an upgrade costs

- **Material**: `base x r^lv`, then the discounts, then kept between 1 and **1e9**, then rounded. `r` is `1.35 - 0.3 x lv / (50 + lv)` for `i` 0 to 14 and `1.37 - 0.28 x lv / (60 + lv)` from 15 on.
- **Liquid**: `base + floor(lv / 20)`, with no discount. Grind Time (Kazam 8) takes two liquids and no material.
- **Bits** (`i` = 20): `base x 2^lv`. Only the last two discounts count, and there is no limit of 1e9.

The discounts multiply together:

| Factor                         | From                                                       |
| ------------------------------ | ---------------------------------------------------------- |
| `max(0.05, 1 - b / 100)`       | The cauldron's Bargain (`i` = 14)                          |
| `max(0.1, 1 - c / 100)`        | Its Cost Boost: `90 x l / (100 + l)`, rounded to 0.1       |
| `max(0.05, 1 - (v + u) / 100)` | Vial Barley Brew and Undeveloped Costs (Kazam 6), added up |
| `max(0.1, 0.75^t)`             | Bargain Tags held                                          |
| `0.9`                          | Achievement 108                                            |

- **A Bargain** is multiplied by Multorange, Premigreen or Severapurple (`i` = 16 of its cauldron) and, **only while a character of its class is played**, by Warriors Rule, Archer Or Bust or Mage Is Best (`i` = 1). By `CharacterClass_<char>` warriors are 7 to 17, archers 18 to 29, mages 30 to 41. Yellow Bargain has neither.
- **Late on none of this matters**: without any discount a Bubble is at 1e9 by level 198, and with all of them at their limits by level 389.

### The levels of one upgrade

`D` is what Laaarrrryyyy (Kazam 9) gives, in percent.

- Normal: `max(1, ceil(D / 100))` levels. Particle upgrade: `1 + floor(D / 100)`.
- With the chance of what `D` has past its last whole 100, `1 + ceil(D / 100)` instead. The game rolls 1 to 100 and wants less than that rest, so the chance is up to 1% lower than shown.

### The multiplier of Prisma bubbles

`min(5, 2 + sum / 100)`, the sum of:

| Key                      | Type / unit    | Adds, in percent                                                                                                 | How we know | Confidence | Checked    |
| ------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ---------- |
| `Arcane[45]`             | int, level     | 1 a level (Tesseract upgrade)                                                                                    | N.js        | game code  | 2026-12-25 |
| `ArcadeUpg[54]`          | int, level     | `10 x lv / (lv + 100)`; x2 at level 101, x6 at 102, with companion 178 x7, upgraded x8; all x2 with companion 27 | N.js        | game code  | 2026-12-25 |
| `Sushi[5]`               | list           | 1 with 24 kinds found                                                                                            | N.js        | game code  | 2026-12-25 |
| `Research[7][9]`         | int            | 1 with more than 36 Jelly bosses beaten (Jelly Operator)                                                         | N.js        | game code  | 2026-12-25 |
| `Cards[1]` or `Cards1`   | list of string | 10 with `Trophy23` in the Slab                                                                                   | N.js        | game code  | 2026-12-25 |
| `Spelunk[9][28]`         | number `p`     | `6 x p / (p + 25)` (Gaming palette), times the next three                                                        | N.js        | game code  | 2026-12-25 |
| `Spelunk[18][10]`        | int, level     | the palette x`(1 + 0.25 a level)` (legend talent)                                                                | N.js        | game code  | 2026-12-25 |
| `Spelunk[49][28]`        | int `q`        | the palette x`max(1, 1 + q + floor(q / 2))`                                                                      | N.js        | game code  | 2026-12-25 |
| `Spelunk[0][8]`          | int            | the palette x1.5 from 1 on                                                                                       | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[4][2s + 1]` | int, tier      | 0.2 for each Sigil `s` at tier 3 or more                                                                         | N.js        | game code  | 2026-12-25 |
| `FarmUpg[68]`            | int, level     | `2 x lv / (lv + 1000)` (exotic market), x2 when the list `Spelunk[50]` holds 48                                  | N.js        | game code  | 2026-12-25 |
| `Spelunk[18][36]`        | int, level     | 3 a level (legend talent)                                                                                        | N.js        | game code  | 2026-12-25 |
| companion 88             | -              | 50, upgraded 75: [research.md](research.md#companions)                                                           | N.js        | game code  | 2026-12-25 |

The rest of `Arcane`, `ArcadeUpg`, `Cards1`, `CauldronP2W` and `FarmUpg` is **unknown** here. What an **upgraded companion 27** does to the Arcade is **unknown**: by the code nothing, by its text x2.5. The parser keeps x2 ([research.md](research.md#companions)).

## Vials

All of this is game code.

- From level `lv` to the next: `3 x lv` of its liquid, and of its item, by `lv` from 1 to 12: 100, 1,000, 2,500, 10,000, 50,000, 100,000, 500,000, 1,000,001, 5M, 25M, 100M, 1B. No discount, and no limit a day. Level 13 is the highest.
- The bonus is `x1 x lv`, for Vials 18 and 48 `x1 x lv / (lv + x2)`, multiplied by
  - 2 with **lab bonus 10**. It is on when a character's line reaches it, which turns on where all of them stand. The parser does not work that out, so Barley Brew is a range from x1 to x2;
  - `1 + (m + 10 x UpgVault[42]) / 100`, `m` being 2 for each Vial at level 13 but Vial 41, from Rift level 35 (`Rift[0] > 34`). The game seems to count them when it loads (`guess`);
  - `1 + b / 100` in a week of Meritocracy bonus 20. How large `b` is the parser does not work out.

## What the game has not counted yet

The game puts an item in `GreenStacks` when the storage is opened with 10 million or more of it in one slot, and it stays there after the item is spent (game code). So an item with such a slot that is not in the list is lost for that count if a Vial takes from it before the storage was opened once.

## Particle upgrades

All of this is game code.

- **A day**: `(2 x Atoms[4] + 10 with achievement 293) x 2 with Gambit bonus 13`.
- **Gambit bonus 13** is on from `2,000 + 50,400 x 1.26^13`, about 1,019,000, Gambit points. The points before their multiplier are in [construction.md](construction.md) (Gambit bonus 9). The multiplier is 1 or more, so enough points without it prove the bonus, and no points at all prove it off. In between it is **unknown**, and so is the number a day.
- **The reset** is the daily one, `TimeAway.ShopRestock` ([research.md](research.md)). What is left then is lost; the new number is set once, however many days were missed.
- **Levelling Boron** sets `OptLacc[135]` to `2 x Atoms[4]` at once, without the other two parts. Until the next reset the number used, worked out as a day's number less what is left, can then be too high. What is left stays right.
- **Whether one can be used**: Boron at 1 or more, the bubble's material at a cost of **1e8 or more after discounts**, and enough particles and liquid. A bubble paid in Bits, in liquids only or in a `W6item` never takes one: Power 20, 25, 27, 29; Quicc 20, 25, 27, 29; High-IQ 20, 25, 26, 28, 29; Kazam 8, 20, 27, 28. The dashboard's tile does not look at this.
- **The price**: `floor(cost / 1e9 x (i + 1) x 1.04^i x 100)` particles, `i` the bubble's place in its cauldron, and the bubble's liquid. At a cost of 1e9 the first of a cauldron takes 100 and the 34th 12,404.
