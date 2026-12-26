# Alchemy (World 2)

What the Save says about Bubbles, Vials, what they cost, the Particle upgrades of a day, cauldrons, liquids, Pay 2 Win, Sigils and who works where. Read by `src/parsers/alchemy.ts`, with `alchemy-works.ts` for what runs by itself and `alchemy-sources.ts` for bonuses from elsewhere (types in `src/types/alchemy.ts`) and, for the dashboard's daily tile, `src/parsers/particle-upgrades.ts`. The game's tables of Bubbles and Vials are in `src/shared/alchemy/bubbles.ts` and `vials.ts`, that of Sigils in `sigils.ts`, the formulas in `formulas.ts`. Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js` (dated 2026-12-20, md5 `48f9e379c345e799b2f119a39b58f375`), read on 2026-12-25 for #633, #634, #688 and #689, and on 2026-12-26 for the names of the items Vials take (#696).
- **ITB**: IdleonToolbox at commit `e0840eadb4`, for the names of achievements.
- The write-up of Bubbles is on the branch `research/alchemy-bubbles-save-and-formulas`, that of the rest in #634.
- **#641**: a measurement on the Save's versions of five days, for the 11th character.
- **#700**: a live check on 2026-12-26, one set of Bargain Tags and one normal upgrade, with a Save from before and after.
- **#701**: a live check on 2026-12-26, six characters moved between Sigils, with a Save from before and after.

Nothing else here was checked in the running game. Everything counts from 0.

## Fields

| Key                                  | Type / unit    | Meaning                                                                                                                                                   | How we know | Confidence | Checked    |
| ------------------------------------ | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ---------- |
| `CauldronInfo[0..3][i]`              | int, level     | Bubble `i` of Power, Quicc, High-IQ, Kazam. 0: not found yet. The list is longer than the 35 places of the game's table; what stands past 34 is no Bubble | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[4][i]`                 | int, 0..13     | Level of Vial `i`, 87 of them. 0: not found yet                                                                                                           | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[5][0..3]`              | number         | Brewing progress of each cauldron, waiting to be spent. No limit                                                                                          | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[6][0..3]`              | number         | The liquids owned. Below 0: the account does not have that liquid yet                                                                                     | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[7][0..3]`              | int, 0..6      | The page of five Bubbles each cauldron shows                                                                                                              | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[7][4]`                 | int            | No use found in N.js                                                                                                                                      | -           | unknown    | -          |
| `CauldronInfo[8]`                    | -              | Always empty in the Save: the game moves it to `CauldUpgLVs` and `CauldUpgXPs`                                                                            | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[9]`                    | 4 zeros        | Made, never read                                                                                                                                          | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[10][i]`                | int            | Times item `i` of the liquid shop was bought, since the reset for those that reset                                                                        | N.js        | game code  | 2026-12-25 |
| `CauldronInfo[10][10]`               | int            | Bargain Tags bought since the daily reset; each makes the next x1.19 dearer                                                                               | N.js, #700  | verified   | 2026-12-26 |
| `CauldronInfo`, other                | -              | Not mapped here                                                                                                                                           | -           | unknown    | -          |
| `CauldUpgLVs[4c + u]`                | int, level     | `c` 0 to 3: Boost `u` of a cauldron, 0 Speed, 1 Luck, 2 Cost, 3 Extra. `c` 4 to 7: a liquid, `u` 2 its Cap and 3 its Rate; 0 and 1 are not used           | N.js        | game code  | 2026-12-25 |
| `CauldUpgXPs[4c + u]`                | number         | Progress of the same upgrade towards its next level                                                                                                       | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[0][3c + u]`             | int, level     | Pay 2 Win of cauldron `c`: 0 Speed, 1 New Bubble, 2 Boost Req                                                                                             | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[1][2l + u]`             | int, level     | Pay 2 Win of liquid `l`: 0 Regen, 1 Capacity. -1: locked                                                                                                  | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[2][0..1]`               | int, level     | Pay 2 Win of Vials: 0 Attempts, 1 RNG                                                                                                                     | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[3][0..1]`               | int, level     | Pay 2 Win of the Player: 0 Alchemy speed, 1 extra EXP                                                                                                     | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[4][2s]`                 | number         | Charge of [Sigil](#sigils) `s`                                                                                                                            | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[4][2s + 1]`             | int, -1..4     | Tier of Sigil `s`. -1: not found yet                                                                                                                      | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[5][0]`                  | int            | Vial attempts left today                                                                                                                                  | N.js        | game code  | 2026-12-25 |
| `CauldronP2W[5][1]`                  | int            | Vial attempts of a day, worked out when the game loads                                                                                                    | N.js        | game code  | 2026-12-25 |
| `CauldronJobs1[char]`                | number         | The character's [Alchemy post](#who-works-where)                                                                                                          | N.js        | game code  | 2026-12-25 |
| `CauldronJobs0[j][slot]`             | int            | The character in a place of cauldron (`j` 0 to 3) or liquid (4 to 7), -1 when empty. The parser reads `CauldronJobs1` only                                | N.js        | game code  | 2026-12-25 |
| `CauldronBubbles[char][0..2]`        | string or 0    | The active Bubbles a character has equipped, letter and place, as `a2`. Not read                                                                          | N.js        | game code  | 2026-12-25 |
| `OptLacc[32]`                        | string of 4    | One character a cauldron: `1` is an Ivory one. The number 0 until it is first written                                                                     | N.js        | game code  | 2026-12-25 |
| `OptLacc[62]`                        | int            | Bargain Tags held. Any Bubble upgrade sets it to 0                                                                                                        | N.js, #700  | verified   | 2026-12-26 |
| `OptLacc[123]`                       | int            | Dragonic liquid cauldrons owned, in the order of the liquids. The name is ITB's                                                                           | N.js        | game code  | 2026-12-25 |
| `OptLacc[135]`                       | int            | Particle upgrades left today. The daily reset sets it to [the number a day](#particle-upgrades)                                                           | N.js        | game code  | 2026-12-25 |
| `OptLacc[383]`                       | number         | Prisma fragments owned                                                                                                                                    | N.js        | game code  | 2026-12-25 |
| `OptLacc[384]`                       | string         | The Prisma bubbles: `_`, `a`, `b` or `c` for the cauldron, the place in it, a comma, as `_16,a3,`. Starts as the number 0, which can stay in front        | N.js        | game code  | 2026-12-25 |
| `OptLacc[409]`                       | int            | [Sigil skips](#sigil-skips) owned                                                                                                                         | N.js        | game code  | 2026-12-25 |
| `OptLacc[453]`                       | int            | Which Meritocracy bonus the week has; 20 raises Vials                                                                                                     | N.js        | game code  | 2026-12-25 |
| `GemItemsPurchased[106]`             | int            | Bleach liquid cauldrons, in the order of the liquids                                                                                                      | N.js        | game code  | 2026-12-25 |
| `GemItemsPurchased[110]`             | int            | Sigil Supercharge: 20% charge each                                                                                                                        | N.js        | game code  | 2026-12-25 |
| `Dream[5]`                           | int, level     | Equinox upgrade: 9% a level of the liquid over a cap goes into that liquid's Cap or Rate level, one of the two at random                                  | N.js        | game code  | 2026-12-25 |
| `Dream`, other                       | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `Money_<char>`                       | number (coins) | Coins a character carries. The one being played pays Pay 2 Win                                                                                            | N.js        | game code  | 2026-12-25 |
| `Lv0_<char>[5]`, `[12]`              | int, level     | Alchemy level, Lab level                                                                                                                                  | N.js        | game code  | 2026-12-25 |
| `AFKtarget_<char>`                   | string         | Where the character works away from the game; `Laboratory` is the Lab. Its other values are **unknown** here                                              | N.js        | game code  | 2026-12-25 |
| `Lab[0][2 * char]`, `[2 * char + 1]` | number         | Where the character stands [in the Lab](#lab-bonuses), x and y                                                                                            | N.js        | game code  | 2026-12-25 |
| `Atoms[4]`                           | int, level     | Boron atom: opens Particle upgrades at level 1, and gives 2 a day for each level                                                                          | N.js        | game code  | 2026-12-25 |
| `Divinity[39]`                       | number         | Particles owned                                                                                                                                           | N.js        | game code  | 2026-12-25 |
| `Divinity`, other                    | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `AchieveReg[108]`                    | int            | `-1` once the achievement is done: Bubbles are 10% cheaper. Its name, "S-M-R-T", is ITB's                                                                 | N.js        | game code  | 2026-12-25 |
| `AchieveReg[112]`                    | int            | `-1` once the achievement is done: Sigils charge by 20% of the base more                                                                                  | N.js        | game code  | 2026-12-25 |
| `AchieveReg[293]`                    | int            | `-1` once the achievement is done: 10 more Particle upgrades a day. Its name, "All Hail Purrmep", is ITB's                                                | N.js        | game code  | 2026-12-25 |
| `AchieveReg`, other                  | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `UpgVault[38]`                       | int, level     | Liquids: 5% a level                                                                                                                                       | N.js        | game code  | 2026-12-25 |
| `UpgVault[42]`                       | int, level     | Vial Overtune: every Vial 10% higher a level, at most level 3                                                                                             | N.js        | game code  | 2026-12-25 |
| `UpgVault`, other                    | -              | Not mapped                                                                                                                                                | -           | unknown    | -          |
| `Holes[11][65..70]`                  | number         | The six Gambit times, for Gambit bonus 13: [construction.md](construction.md#fields-of-other-features)                                                    | N.js        | game code  | 2026-12-25 |
| `GreenStacks`                        | list of string | The items the game has counted as a stack of 10 million                                                                                                   | N.js        | game code  | 2026-12-25 |
| `ChestOrder`, `ChestQuantity`        | lists          | [The storage chest](research.md#the-storage-chest)                                                                                                        | N.js        | game code  | 2026-12-25 |
| `Sailing[1][n]`                      | number         | Sailing treasure `SailTr<n>` held; 1, 9, 11, 13, 20, 24 and 28 pay for Bubbles or Vials                                                                   | N.js        | game code  | 2026-12-25 |
| `Gaming[0]`                          | number         | Bits held                                                                                                                                                 | N.js        | game code  | 2026-12-25 |
| `Ninja[102][1]`                      | number         | `W6item0` held                                                                                                                                            | N.js        | game code  | 2026-12-25 |
| `FarmCrop[4, 30, 46, 72, 99]`        | number         | `W6item1` to `W6item5` held, by crop                                                                                                                      | N.js        | game code  | 2026-12-25 |
| `Summon[2][0..4]`                    | number         | `W6item6` to `W6item10` held                                                                                                                              | N.js        | game code  | 2026-12-25 |
| `Spelunk[19][n]`                     | number         | `W7item<n>` held                                                                                                                                          | N.js        | game code  | 2026-12-25 |

**What is held** of an item the chest does not keep stands in the field of its feature, and the game spends it there. The rest of `Sailing[1]`, `Summon[2]` and `FarmCrop` is not read here.

**Which field says that Alchemy is open** is **unknown**.

The fields that only raise Prisma bubbles are in [their own table](#the-multiplier-of-prisma-bubbles), those that only open or charge Sigils [in that section](#sigils).

**Left out of the Sample Save**: `OptLacc` and `GemItemsPurchased`, as they hold purchases; `Money_<char>`, which shows someone's coins; `ChestOrder`, `ChestQuantity`, `GreenStacks` and `Cards1`, which show someone's items; and `AchieveReg`, until it is trimmed again from a raw Save. They stay `unknown` in the [key index](README.md#the-sample-save). `AFKtarget_<char>`, `Arcane`, `ArcadeUpg`, `CauldronBubbles`, `CauldronJobs0`, `CauldronJobs1`, `CauldronP2W`, `CauldUpgLVs`, `CauldUpgXPs`, `Divinity`, `Dream`, `FarmUpg` and `UpgVault` are `mapped` or `partly`, and their values are still empty until that same refresh. A test that needs one puts a made-up value in.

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
- **Liquid**: `base + floor(lv / 20)`, with no discount. Grind Time (Kazam 8) takes two liquids and no material, so Bargain Tags lower nothing for it.
- **Bits** (`i` = 20): `base x 2^lv`. Only the last two discounts count, and there is no limit of 1e9.

The discounts multiply together:

| Factor                         | From                                                       |
| ------------------------------ | ---------------------------------------------------------- |
| `max(0.05, 1 - b / 100)`       | The cauldron's Bargain (`i` = 14)                          |
| `max(0.1, 1 - c / 100)`        | Its Cost Boost: `90 x l / (100 + l)`, rounded to 0.1       |
| `max(0.05, 1 - (v + u) / 100)` | Vial Barley Brew and Undeveloped Costs (Kazam 6), added up |
| `max(0.1, 0.75^t)`             | Bargain Tags held                                          |
| `0.9`                          | Achievement 108                                            |

- **A Bargain Tag** takes `round(1.19^n)` of liquid 2 and as much of liquid 3, `n` those bought since the daily reset. Eight give 89.99%, which the game shows as 90%: 15 of each liquid for the first eight of a day, 65 for the next, then 257 and 1,034.
  - Seen live (#700): the first eight of a day took 1, 1, 1, 2, 2, 2, 3 and 3 of each, and the shop then asked 4. It showed 0, 25, 43.8, 57.8, 68.4, 76.3, 82.2, 86.7 and 90% off, one step a tag.
  - Seen live (#700): the price of the upgrade with eight tags was a tenth of the one without. Both were the ones worked out with Barley Brew doubled by [lab bonus 10](#lab-bonuses), which that Save did not prove. After the upgrade the shop showed 0% again, and the Save held no tag.
  - The Save after it showed liquid 3 lower by the 15. Liquids 2 and 4 stood where they were before: they had filled up to their cap again (`guess`). So a Save does not always show what was taken of a liquid.
- **A Bargain** is multiplied by Multorange, Premigreen or Severapurple (`i` = 16 of its cauldron) and, **only while a character of its class is played**, by Warriors Rule, Archer Or Bust or Mage Is Best (`i` = 1). By `CharacterClass_<char>` warriors are 7 to 17, archers 18 to 29, mages 30 to 41. Yellow Bargain has neither.
- **Late on none of this matters**: without any discount a Bubble is at 1e9 by level 198, and with all of them at their limits by level 389.

### The levels of one upgrade

`D` is what Laaarrrryyyy (Kazam 9) gives, in percent.

- Normal: `max(1, ceil(D / 100))` levels. Particle upgrade: `1 + floor(D / 100)`. Seen live once (#700): one normal upgrade gave 4 levels, as many as this says for that account.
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

The rest of `Arcane`, `ArcadeUpg`, `Cards1` and `FarmUpg` is **unknown** here. What an **upgraded companion 27** does to the Arcade is **unknown**: by the code nothing, by its text x2.5. The parser keeps x2 ([research.md](research.md#companions)).

## Vials

All of this is game code.

- From level `lv` to the next: `3 x lv` of its liquid, and of its item, by `lv` from 1 to 12: 100, 1,000, 2,500, 10,000, 50,000, 100,000, 500,000, 1,000,001, 5M, 25M, 100M, 1B. No discount, and no limit a day. Level 13 is the highest.
- The bonus is `x1 x lv`, for Vials 18 and 48 `x1 x lv / (lv + x2)`, multiplied by
  - 2 with **lab bonus 10**. It is on when a character's line reaches it, which turns on where all of them stand. The Save can prove it on, never off ([below](#lab-bonuses)), so without the proof Barley Brew is a range from x1 to x2;
  - `1 + (m + 10 x UpgVault[42]) / 100`, `m` being 2 for each Vial at level 13 but Vial 41, from Rift level 35 (`Rift[0] > 34`). The game seems to count them when it loads (`guess`);
  - `1 + b / 100` in a week of Meritocracy bonus 20. How large `b` is the parser does not work out.

**The shelf** (game code, not seen in the game): no Save field says how far it is moved. While the bar under it is pressed it stands `11 - min((x - 6) / 750, 1.05) x (L - 755)` pixels to the right, never above 0 nor below `755 - L`, with `x` the mouse and `L` = 4,762 the place of the last Vial. A click opens the found Vial whose middle is nearest, when that is less than 53 pixels away.

### Vial attempts

- **A day**: `3 + CauldronP2W[2][0]`, set at the daily reset.
- **The chance of one roll**, in percent, by Vial from 0: 100, 91, 81, 71, 61, 61, 41, 51, 41, 36, 31, 26, 18, 17, 14, 10, 14, 11, 8, 12, 2, 26, 26, 21, 21, 16, 15, 14, 6, 13, 11, 10, 8, 6, 5, 4, 4, 3, 3. Every later one, 39 to 86: 2.
- **Rolls a drop**: `1 + floor(R / 100)`, and one more with the chance of the rest, `R` = `700 x lv / (30 + lv)` of Pay 2 Win RNG.
- **What a drop takes** (game code, 2026-12-26, not seen live):
  - Of the item: `unknown`. The rolls mark the dropped stack to be removed, whole, but the only check of that mark runs 0.05 s before the first roll. So the code reads as if the stack stays on the ground and can be picked up (`guess`). Until it is seen live, count what is dropped as spent, and drop a stack of one.
  - An attempt for **each roll**, not for each drop, until the Vial is found. So one drop can take several, and as the game asks only once whether any is left, `CauldronP2W[5][0]` can go below 0. The game shows 0 then.
  - From `R` = 100 on, a roll takes no attempt with a chance of 15%.
- **Where it lands counts, not where the mouse lets go**: the item falls at the character's feet, 24 pixels to its right. 2 s later it has to lie on map 50 between x 240 and 575 and below y 284 of the map. Rolls follow 0.7 s apart, and the game saves after each.
- **Dropped with no attempt left, or an item of no Vial**: it stays on the ground and can be picked up.

## Cauldrons

All of this is game code.

- **Progress** (`CauldronInfo[5][c]`) grows with time, offline too, by the brew speed of the characters on the cauldron. Without one it stands still. How much an hour is **not worked out** by the parser.
- **A click on the brew button takes one full bar**, whose size turns on how many Bubbles of the cauldron are found: into a chance for the next Bubble, or into the Boost that is picked.
- **A bar**, by the Bubbles found `n`: 0.01, 0.15, 0.75, 5 and 20 for 0 to 4, then `1 + (3 x (n - 3))^2.2 x 1.3^(n - 3)`.
- **The chance of a new Bubble**, in percent: `139 x 0.73^(n + 1) / max(0.1 x n + 1, 1)`, times Luck, times `1 + 2.5 x lv / (100 + lv)` of Pay 2 Win New Bubble, times 1.5 in an Ivory cauldron, times `1 + talent 492 / 100` of the character being played. The plan leaves that talent out.
- **The panel shows** (game code, not seen in the game) the full bars that wait, and what waits beside the size of a bar. That size tells how many Bubbles are found, also when the Save is older than the last find.
- **"New Bubble" in a cauldron where all are found** still takes the bar, and can fill a place past the last Bubble. The Script never clicks it there.
- **A Boost** from `lv - 1` to `lv` takes `floor(1 + 2 x (1.5 x lv)^1.6 x 1.073^lv x d)`, `d` = `max(0.05, 1 - (70 x p / (100 + p)) / 100)` by the level `p` of Pay 2 Win Boost Req. One click raises it by up to 25 levels.
- **The game counts every place of the row that is not 0** as a found Bubble, also those past the table. The parser's `bubblesFound` counts only real ones.
- **Places**: 2, or 4 in an Ivory cauldron.

| Boost   | Gives                                                   | Highest |
| ------- | ------------------------------------------------------- | ------- |
| 0 Speed | 5% brew speed a level                                   | 170     |
| 1 Luck  | chance of a new Bubble x`(1 + 0.05 x lv)`               | 170     |
| 2 Cost  | [cheaper Bubbles](#what-an-upgrade-costs)               | 170     |
| 3 Extra | `2 x lv` % chance of one more level when a Boost levels | 170     |

## Liquids

All of this is game code. `l` is the liquid.

- **Open** by the best Alchemy level of the account: the first always, then at 20, 35 and 80. The amount of one that is not open is below 0, so "locked", empty (0) and unknown (no field) are three things.
- **Places**: 2, or 3 with its Bleach cauldron. The first `GemItemsPurchased[106]` liquids have one, the first `OptLacc[123]` a Dragonic one.
- The Cap and Rate levels have no highest one that was found. One click puts one liquid into the one that is picked, and raises it by up to 25 levels when its progress pays for them. The game does that on the release of the button, and once more on the first 20 ms step that it is held: so a click that is held for one step takes two liquids, and one held for longer goes on faster and faster. BREW does it on the release only while it is held shortly. All of this is game code, not seen in the game.
- **What the open panel shows** (seen on the Frame of #654, first liquid): what is held and the cap on the bar, the rate, the levels of Cap and Rate, and under each its stored progress and the next price. All amounts have three digits from 1,000 on, rounded up, so **from 1,000 on neither what is held nor the stored progress shows what one click takes**.
  - The `liquids` mode checks a click by what is held, which works only below 1,000. There it ends the Run when a click took more than 2, and no Run clicks DECANT again before the app restarts.
  - From 1,000 held on it puts no liquid that would run over into Cap and Rate, so on a late account that part does nothing.
  - From 1,000 on, what a click for stored progress took cannot be checked on screen. It counts as 2. Only the Saves from before and after tell it.
- A Cap or Rate from `lv - 1` to `lv` takes `floor(1.6 + (1.25 x lv)^1.8)`. No discount.

**Cap** = `(1 + tank + (meal + 5 x Rift skill) / 100) x v x (10 + Cap level + Pay 2 Win Capacity + Vial + d x (all Alchemy levels / 25)^0.3 + stamp + ceil(Arcade 7))`

- `tank` is 0.5 with Bleach, 1 with Dragonic, 2 with both; a Salt Lick bonus adds to it with Bleach.
- `v` is 5 with [lab bonus 6](#lab-bonuses), else 1.
- `Vial` is `Liquid1Cap` to `Liquid3Cap`; the fourth liquid has none. `d` is what Da Daily Drip (Kazam 7) gives. Arcade 7 is `25 x lv / (lv + 100)`.

**Rate an hour** = `t x (1 + (2 x Rate level + Regen + Vial) / 100) x (1 + (workers + stamp + Salt Lick + Sigil 20 + 5 x UpgVault[38]) / 100) x (1 - 7.5 x (v - 1) / 100) x (1 + vote / 100)`

- `t` is 1, with Bleach 1.5, with both 1.95. Dragonic alone gives nothing here.
- `Regen` is `400 x lv / (lv + 100)` of its Pay 2 Win level, `Vial` is `LiquidRegen`.
- `workers` is `(2 x (Alchemy level + 2))^0.65` for each character on it.
- With lab bonus 6 the rate is x0.7.
- **The Rate level and Regen count from a best Alchemy level of 0, 20, 35 and 120.** So those of the fourth liquid do nothing between 80, where it opens, and 120.

**What the parser gives is a least number**, with the names of what it leaves out:

| Number | Never read                                 | Left out when the Save lacks it                                                                                                   |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Cap    | `stamps`, `meals`, `riftSkill`, `saltLick` | `bleach`, `dragonic`, `capLevel`, `vial`, `payToWin`, `daDailyDrip`, `arcade`, and `lab` unless it is proved                      |
| Rate   | `stamps`, `saltLick`, `vote`               | `bleach`, `dragonic`, `alchemyLevel`, `rateLevel`, `payToWin`, `vial`, `workers`, `sigil`, `vault`, and `lab` unless it is proved |

The rate always has the x0.7 of lab bonus 6 in it, as the Save never proves that bonus off.

## Pay 2 Win

Paid in coins of the character being played, one level a click. Nothing resets. Game code. The highest levels:

| Upgrade                               | Highest                               |
| ------------------------------------- | ------------------------------------- |
| Cauldron Speed, New Bubble, Boost Req | 150, 125, 100                         |
| Liquid Regen, Capacity                | 100, 80                               |
| Vial Attempts, RNG                    | 15, 45                                |
| Player speed, EXP                     | the best Alchemy level of the account |

The price of the level after `lv`, rounded, with `r = lv / (100 + lv)`:

| Upgrade             | Coins                                                         |
| ------------------- | ------------------------------------------------------------- |
| Cauldron Speed      | `2,500 x (1.15 - 0.117 x r)^lv`                               |
| Cauldron New Bubble | `3,200 x (1.18 - 0.145 x r)^lv`                               |
| Cauldron Boost Req  | `3,750 x (1.2 - 0.14 x r)^lv`                                 |
| Liquid Regen        | `2,500 x (1.19 - 0.135 x r)^lv`                               |
| Liquid Capacity     | `3,500 x (1.2 - 0.13 x r)^lv`                                 |
| Vial Attempts, RNG  | `10,000 x 2^lv`, `5,000 x 1.25^lv`                            |
| Player speed, EXP   | `4,000 x (1.15 - 0.1 x r)^lv`, `6,000 x (1.15 - 0.09 x r)^lv` |

The Script counts the day's share of the coins from one daily reset to the next, by `TimeAway` ([research.md](research.md#clocks)): the game's clock when it saved, and the seconds left to the reset. The game itself knows no such limit.

The levels of a liquid stay at -1 until the fourth Alchemy tab is opened once after the liquid opens. They then count as 0.

## Sigils

Game code but where a line says otherwise. There are 24. **The Save counts them from 0, the game's list of characters from 1**: Pea Pod is 12 in `CauldronP2W[4]` and `CauldronJobs1`, and 13 in that list.

| Tier | Name      | Reached with                                  | Opened by                                                          |
| ---- | --------- | --------------------------------------------- | ------------------------------------------------------------------ |
| -1   | Not found | -                                             | -                                                                  |
| 0    | Unlocked  | The first charge, which is then **taken off** | The Sigil before it at tier 0 or more; Sigil 0 always              |
| 1    | Boosted   | The second                                    | Nothing                                                            |
| 2    | Jade      | The third                                     | Emporium bonus 31: `E` in `Ninja[102][9]`                          |
| 3    | Ethereal  | The fourth                                    | `Spelunk[0][6]` at 1 or more                                       |
| 4    | Eclectic  | The fifth                                     | The same, and Research square 128: `Research[0][128]` at 1 or more |

- **The charges after the first are totals**: nothing is taken off for them. Charge past a tier is kept and counts for the next.
- **A tier rises only while the fourth Alchemy tab is drawn.** Until then a full Sigil waits, and its bonus too. So a charge at or over the next one is not an error: the parser gives 0 missing.
- **Nothing charges without [lab bonus 12](#lab-bonuses).**
  - Seen live (#701), with the bonus on: the list of characters names a Sigil in blue, "SIGIL 1" for Sigil 0, and with no Sigil picked the fourth tab does not say that the bonus is off. That Save did not prove the bonus, but its Sigils had gained charge since the Save before.
  - How both look without the bonus is game code (red in the list) and was not seen.

| s   | Sigil          | Charge for tier 0, 1, 2, 3, 4                             | Value at tier 0, 1, 2, 3, 4   |
| --- | -------------- | --------------------------------------------------------- | ----------------------------- |
| 0   | Big Muscle     | 2, 100, 50 000, 250 000, 10 000 000                       | 10, 20, 40, 100, 200          |
| 1   | Pumped Kicks   | 3, 150, 60 000, 300 000, 20 000 000                       | 10, 20, 40, 100, 200          |
| 2   | Odd Litearture | 5, 200, 70 000, 400 000, 30 000 000                       | 10, 20, 40, 100, 200          |
| 3   | Good Fortune   | 8, 300, 90 000, 500 000, 50 000 000                       | 10, 20, 40, 100, 200          |
| 4   | Plunging Sword | 15, 700, 100 000, 600 000, 60 000 000                     | 75, 225, 1 000, 5 000, 10 000 |
| 5   | Wizardly Hat   | 24, 1 250, 130 000, 700 000, 100 000 000                  | 10, 20, 30, 50, 60            |
| 6   | Envelope Pile  | 60, 2 500, 160 000, 1 000 000, 250 000 000                | 12, 25, 40, 65, 75            |
| 7   | Shiny Beacon   | 120, 4 000, 200 000, 1 400 000, 70 000 000                | 1, 2, 5, 10, 12               |
| 8   | Metal Exterior | 250, 7 000, 240 000, 1 700 000, 200 000 000               | 6, 12, 20, 50, 70             |
| 9   | Two Starz      | 500, 10 000, 280 000, 2 200 000, 300 000 000              | 10, 25, 45, 100, 125          |
| 10  | Pipe Gauge     | 700, 12 000, 320 000, 2 600 000, 600 000 000              | 10, 20, 30, 60, 75            |
| 11  | Trove          | 1 300, 14 000, 400 000, 3 000 000, 1 250 000 000          | 10, 20, 30, 100, 150          |
| 12  | Pea Pod        | 2 100, 15 000, 420 000, 3 500 000, 2 500 000 000          | 25, 50, 100, 450, 600         |
| 13  | Tuft Of Hair   | 3 000, 25 000, 450 000, 4 300 000, 6 000 000 000          | 3, 6, 10, 15, 20              |
| 14  | Emoji Veggie   | 4 500, 33 000, 480 000, 5 500 000, 12 000 000 000         | 10, 25, 40, 60, 80            |
| 15  | Vip Parchment  | 6 300, 42 000, 520 000, 6 700 000, 25 000 000 000         | 10, 25, 50, 100, 150          |
| 16  | Dream Catcher  | 7 000, 50 000, 560 000, 8 200 000, 40 000 000 000         | 1, 2, 4, 10, 15               |
| 17  | Duster Studs   | 8 000, 60 000, 600 000, 10 000 000, 60 000 000 000        | 3, 7, 15, 25, 40              |
| 18  | Garlic Glove   | 9 000, 70 000, 650 000, 12 000 000, 100 000 000 000       | 15, 35, 60, 90, 95            |
| 19  | Lab Tesstube   | 12 000, 80 000, 700 000, 14 000 000, 200 000 000 000      | 8, 20, 35, 70, 100            |
| 20  | Peculiar Vial  | 17 000, 120 000, 750 000, 15 000 000, 350 000 000 000     | 15, 25, 35, 50, 65            |
| 21  | Loot Pile      | 23 000, 160 000, 900 000, 16 000 000, 500 000 000 000     | 10, 20, 30, 60, 100           |
| 22  | Div Spiral     | 26 000, 200 000, 1 200 000, 17 000 000, 700 000 000 000   | 10, 30, 50, 100, 150          |
| 23  | Cool Coin      | 30 000, 250 000, 2 000 000, 20 000 000, 1 000 000 000 000 | 20, 50, 100, 250, 400         |

The value is multiplied by a Sailing artifact and a Meritocracy bonus, which the parser leaves out.

**Charge an hour, for each character on it** = `(1 + (20 with achievement 112 + Pea Pod + 20 x GemItemsPurchased[110] + Vial SigSpd + stamp) / 100) x (1 + Summoning) x (1 + Sushi) x (1 + Arcade 43) x (1 + Vial 6turtle) x (1 + vote) x (1 + palette 20) x (1 + legend talent)`, each of the later ones as a percentage:

| Key               | Type / unit | Adds, in percent                                                    | How we know | Confidence | Checked    |
| ----------------- | ----------- | ------------------------------------------------------------------- | ----------- | ---------- | ---------- |
| `Sushi[5]`        | list        | 100 with 42 kinds found                                             | N.js        | game code  | 2026-12-25 |
| `ArcadeUpg[43]`   | int, level  | 1 a level, raised as [Arcade 54](#the-multiplier-of-prisma-bubbles) | N.js        | game code  | 2026-12-25 |
| `Spelunk[9][20]`  | number `p`  | `200 x p / (p + 25)`, raised as palette 28                          | N.js        | game code  | 2026-12-25 |
| `Spelunk[18][31]` | int, level  | 150 a level                                                         | N.js        | game code  | 2026-12-25 |

- **Who charges does not matter**: each character adds the same. Up to 4 fit on one Sigil.
- **The first 11 characters charge.** The game's loop runs over 0 to 10. For the 11th this is `verified`: measured in #641 from the Save's versions, where IdleonToolbox stops at 10.
- The parser's rate is a least one. It never reads `stamps`, `summoning`, `vote`, `artifact` and `meritocracy` (the last two raise Pea Pod), so the real time to a tier can be shorter than the one worked out.
- While the buff of talent 490 (Cranium Cooking) runs, charging pauses. The parser does not look at it.

### Sigil skips

One skip adds 24 hours to all of Alchemy at once: cauldrons, liquids, Sigils and EXP. Liquid past its cap is lost in it. It works only with lab bonus 12 on and without the buff of talent 490 (game code).

## Who works where

Each character has one Alchemy post, next to whatever it does elsewhere. Moving it is free and loses nothing. Game code.

| `CauldronJobs1[char]`                | Post                                           |
| ------------------------------------ | ---------------------------------------------- |
| -1                                   | None                                           |
| 0 to 3                               | Cauldron Power, Quicc, High-IQ, Kazam          |
| 4 to 7                               | Liquid 1 to 4                                  |
| `100 + s + slot / 10`, `slot` 1 to 4 | Sigil `s`: `112.3` is Pea Pod, its third place |

Any other number is unknown to the parser, not "none".

A post can stand in the Save for a place where the game's list of characters shows nobody (seen once, on a Frame beside the Save of a later sitting; why is unknown). So a post alone does not prove that a character is there. Whether such a post holds a place is **unknown**.

**The list has the order of the Save** (`verified`, 2026-12-26): row `r` of page `p`, from 1, is character `6 x (p - 1) + r - 1`. Frames of both pages from 25 December beside a Save of 26 December gave the same post for all 11 characters shown, eight different ones among them. Seen live the same day (#701): the list and a Save some minutes older agreed in all 11 rows. After six moves the next Save had the six new posts and the other five unchanged.

**What the Alchemy screen keeps** (seen live, 2026-12-26):

- A change of tab closes an open Bubble panel: none showed on the Liquid tab, nor on Brewing after the way back (#701). The panel of the Bargain Tag was gone too after a change to Brewing, and on the Liquid tab later (#700). Whether it closes the panel of a cauldron, a liquid or a Sigil was not looked at.
- Left on the fourth tab with page 2 of the list, Alchemy opened there again (#701, once, without a restart of the game).

Whether the Save tells that Alchemy itself is not unlocked yet is **unknown**: no field for it was looked for. The `posts` mode then tries to open Alchemy, three times at most, and ends with an error.

**The daily gift bar**: its CLAIM takes a click at (190, 465), and how far up it reaches is **unknown** ([the Sushi Station](sushi-station.md)). Sigils 16 to 18 are clicked at y 429. While the bar shows, no Alchemy mode clicks x 144 to 274 from y 420 down; that this is enough is a `guess`. The bar is looked for before Alchemy is opened, as an open screen may be drawn over it.

## Lab bonuses

Alchemy turns on lab bonus 6 (Viaduct of the Gods: liquids), 10 (Vials) and 12 (Sigils of Olden Alchemy). Game code, but for the proof, which is ours.

- The line starts at (43, 229), goes to a first character within that one's reach, then from character to character by the reach of the next, and from any of them to a bonus. A bonus reaches 80 at the least.
- The bonuses lie at (753, 113), (1177, 163) and (400, 390).
- A character's reach is `50 + 2 x Lab level` at the least. Chips, jewels and other bonuses widen it, and are not read.
- A character is in the Lab by `AFKtarget_<char>`, or by its god, which the parser does not look at.

So the parser counts the least reaches: when these get to the bonus from every character that may be the first, it is **proved on**. Else it is **unknown**, never "off".

## What the game has not counted yet

The game puts an item in `GreenStacks` when the storage is opened with 10 million or more of it in one slot, and it stays there after the item is spent (game code). So an item with such a slot that is not in the list is lost for that count if a Vial takes from it before the storage was opened once.

## Particle upgrades

All of this is game code.

- **A day**: `(2 x Atoms[4] + 10 with achievement 293) x 2 with Gambit bonus 13`.
- **Gambit bonus 13** is on from `2,000 + 50,400 x 1.26^13`, about 1,019,000, Gambit points. The points before their multiplier are in [construction.md](construction.md) (Gambit bonus 9). The multiplier is 1 or more, so enough points without it prove the bonus, and no points at all prove it off. In between it is **unknown**, and so is the number a day.
- **The reset** is the daily one, `TimeAway.ShopRestock` ([research.md](research.md)). What is left then is lost; the new number is set once, however many days were missed.
- **Levelling Boron** sets `OptLacc[135]` to `2 x Atoms[4]` at once, without the other two parts. Until the next reset the number used, worked out as a day's number less what is left, can then be too high. What is left stays right.
- **Whether one can be used**: Boron at 1 or more, the bubble's material at a cost of **1e8 or more after discounts**, and enough particles and liquid. A bubble paid in Bits, in liquids only or in a `W6item` never takes one: Power 20, 25, 27, 29; Quicc 20, 25, 27, 29; High-IQ 20, 25, 26, 28, 29; Kazam 8, 20, 27, 28. The dashboard's tile says why when not one can be used, by the Bubble order's Bubbles only.
- **The price**: `floor(cost / 1e9 x (i + 1) x 1.04^i x 100)` particles, `i` the bubble's place in its cauldron, and the bubble's liquid. At a cost of 1e9 the first of a cauldron takes 100 and the 34th 12,404.
  - **Just under 1B particles held** (game code, not seen in the game): the panel then writes `1000M/1.63K`, which is wider than the place the Script reads. The price does not read, so that bubble is left out and nothing is bought on it. **Unseen** whether the real panel writes it so ([#687](https://github.com/DarkNoriss/IdleonHelper/issues/687)).
