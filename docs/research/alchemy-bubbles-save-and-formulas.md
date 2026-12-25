# Alchemy: bubbles, Particle upgrades, prisma bubbles and vials in the Save

Research for wayfinder ticket #633 (map #632). Raw material for `docs/game-data/alchemy.md`. The other half (cauldrons, liquids, Pay 2 Win, sigils, who works where) is #634.

## Sources and confidence

- **N.js**: the installed Steam game, `resources/app.asar`, `distBuild/static/game/N.js`, `app.asar` dated 2026-12-20, md5 of N.js `48f9e379c345e799b2f119a39b58f375`, read 2026-12-25. Named places: `_customBlock_CauldronStats`, `_customEvent_BubbleHoldDown`, `_customEvent_AlchShopPurchase`, `_customBlock_TalentCalc`, `_event_Every1sec`, `CustomLists.AlchemyDescription`.
- **ITB**: IdleonToolbox at commit `e0840eadb4` (2026-12-23), `parsers/world-2/alchemy.ts`, `parsers/class-specific/tesseract.ts`, `data/website-data/achievements.json`. Facts only, no code taken. It reads the same game code, so its agreement is a second reading, not a measurement.
- **Sample Save**: `docs/game-data/sample-save.json`.

Everything is **game code** unless a line says otherwise. **Nothing was checked in the running game.** `OLA[n]` is `OptLacc[n]` in the cloud save, `OptionsListAccount[n]` in the Local save. All indexes count from 0. `lv` is a level.

## Short answer

1. **No bubble has a highest level.** Most have a highest *value* they approach; a few grow for ever.
2. **Late on, every bubble costs the same.** A material cost stops at 1e9, so a normal upgrade is 1e9 of the bubble's material, and a Particle upgrade costs only by the bubble's place in its cauldron: 100 particles for the first, 11,576 for the 33rd. Level and discounts no longer matter.
3. **Particle upgrades a day**: `(2 x Boron level + 10 with "All Hail Purrmep") x 2 with the Gambit bonus`. They do not add up over days; missed days are lost.
4. **`OLA[62]` is the Bargain Tag** of the Alchemy liquid shop. Nine tags cost 19 + 19 liquid. Losing them is cheap.
5. **Several bubbles rise by themselves every day**: the first of each cauldron, the lowest ones, Grind Time and up to four more. See [Free levels](#levels-that-rise-by-themselves).
6. **Prisma bubble: 10 fragments, at once, no question asked, never undone.** The multiplier stops at **x5**; our parser stops at x4 and misses sources.
7. **Holding the mouse on an upgrade button buys again and again.** So does the Particle button.

## Save fields

| Field | Holds | Confidence |
| --- | --- | --- |
| `CauldronInfo[0..3][i]` | Level of bubble `i` of Power, Quicc, High-IQ, Kazam. 0 = not found yet | game code; Sample Save |
| `CauldronInfo[4][i]` | Level of vial `i`, 0 to 13. 0 = not found yet | game code; Sample Save |
| `CauldronInfo[6][0..3]` | Liquids owned, spent by bubbles and vials | game code |
| `CauldronInfo[10][i]` | Times liquid shop item `i` was bought; today only for the items reset daily | game code |
| `CauldronP2W[5][0]` | Vial attempts left today | game code |
| `OLA[62]` | Bargain Tags waiting | game code |
| `OLA[135]` | Particle upgrades left today | game code |
| `OLA[383]` | Prisma fragments owned | game code |
| `OLA[384]` | Prisma bubbles, one string: `_`, `a`, `b` or `c` for the cauldron, the index, a comma: `_16,a3,` | game code |
| `OLA[395]` | Prisma fragments found from mobs so far; each makes the next rarer | game code |
| `OLA[518]` | 1 or 2 once the fragments of companion 88 were given | game code |
| `Atoms[4]` | Boron level | game code |
| `Divinity[39]` | Particles owned | game code |
| `CauldronBubbles[character]` | Active bubbles a character has equipped | game code |

- A cauldron's row is longer than the 35 bubbles of the table: 36 to 38 in the Sample Save, with 1 in the last places. Finding a bubble writes 1 into the first place that is 0, and that code has no upper limit. Read only 0 to 34.
- The vial row has 90 places for 87 vials.
- In the cloud save a row is an object with number keys and a `length` key.
- `OLA[384]` can start with a stray `0` (the field starts as the number 0). Harmless.

**Not known for the owner's account**, because the Sample Save has them blank: `OLA[62]`, `[135]`, `[383]`, `[384]`, `[395]`, `Divinity[39]`, `CauldronP2W`, `CauldronBubbles`. A Save from the running app, or the Local save file, has them.

## Bubbles

### What a bubble gives

`value = f(x1, x2, lv)`, times the prisma multiplier if it is a prisma bubble.

| Function | Value | Highest value | Share of it at `lv` |
| --- | --- | --- | --- |
| `decay` | `x1 x lv / (lv + x2)` | `x1` | `lv / (lv + x2)` |
| `decayMulti` | `1 + x1 x lv / (lv + x2)` | `1 + x1` | `lv / (lv + x2)`, of the part above 1 |
| `addDECAY` | `x1 x lv` to level 50,000; above it `50000 x1 + 50000 x1 x (lv - 50000) / (lv + 100000)` | `100000 x1` | `lv / 100000` to level 50,000 |
| `bigBase` | `x1 + x2 x lv` | none | none |

So **"the same share of its highest value" has no meaning for the `bigBase` bubbles**. For the decay ones, 90% is at `9 x2`, 99% at `99 x2`. With `x2 = 40` that is level 360 and level 3,960.

What is put on top, in `TalentCalc(-2)`, for the character that is being played:

- **Class**: Warriors Rule, Archer Or Bust and Mage Is Best multiply the other passive bubbles of their own cauldron, for a character of that class only. Not index 16, not index 30 and up, not Carpenter, not active ones, not the "all characters" ones. Index 0 is worked out before them, so it seems to get nothing (`guess`: read from the order of the loop).
- **Cauldron**: Multorange raises Power 0, 2, 4, 7, 14. Premigreen raises Quicc 0, 6, 9, 12, 14. Severapurple raises High-IQ 0, 2, **6**, 12, 14; its text says 1st, 3rd, **5th**, 13th and 15th, so text and code disagree on one.
- **Active bubbles** count only while equipped, or always with companion 4.
- Weapon Power and Total Damage bubbles (`W1`, `A1`, `M1`, `W5`, `A5`, `M5`, `W6`, `A6`, `M6`) are set to 0 for the wrong class.

### What an upgrade costs

A normal upgrade takes the material and the liquid. Worked out per ingredient:

- **Material**: `base x r^lv`, then the discounts, then kept between 1 and **1e9**, then rounded.
  - index 0 to 14: `r = 1.35 - 0.3 x lv / (50 + lv)`
  - index 15 and up: `r = 1.37 - 0.28 x lv / (60 + lv)`
- **Liquid**: `base + floor(lv / 20)`. No discount touches it.
- **Bits** (index 20 of every cauldron): `base x 2^lv`, only the Bargain Tag and S-M-R-T count, and **no limit of 1e9**.

Discounts, multiplied together:

| Factor | Source |
| --- | --- |
| `max(0.05, 1 - b/100)` | The Bargain bubble of the cauldron (index 14 of each) |
| `max(0.1, 1 - c/100)` | The cauldron's third upgrade, `90 x l / (100 + l)` rounded to 0.1, `l = CauldronInfo[8][cauldron][2][1]` |
| `max(0.05, 1 - (v + u)/100)` | Vial Barley Brew + bubble Undeveloped Costs |
| `max(0.1, 0.75^OLA[62])` | Bargain Tags |
| `0.9` | Achievement 108, S-M-R-T (Smart Boi Talent at 50) |

**The cost depends on who is playing**: the Bargain bubbles are among those the class bubble multiplies, so a warrior pays less for Power bubbles, an archer for Quicc and a mage for High-IQ. This no longer matters once a cost sits at 1e9.

Level at which the material costs 1e8 and 1e9, worked out from the formula, without any discount and with all of them at the limits the code sets (x0.0000225, lower than an account can reach):

| Bubble | Base | 1e8, none | 1e9, none | 1e8, all | 1e9, all |
| --- | --- | --- | --- | --- | --- |
| index 0 | 1 | 162 | 198 | 346 | 389 |
| index 9 | 100 | 99 | 128 | 263 | 304 |
| index 14 | 500 | 80 | 107 | 235 | 275 |
| index 16 | 250 | 64 | 80 | 151 | 173 |
| index 30 | 4,000 | 46 | 61 | 126 | 147 |

Every bubble above level 400 therefore costs 1e9 of its material, whatever the discounts (Bits and pure liquid bubbles aside).

### Levels from one upgrade

`D` is Laaarrrryyyy (Kazam 9): `120 x lv / (lv + 100)`, times the prisma multiplier. It passes 100 at level 500.

| | With chance (whole part of `D` past the last 100, about 1% less than shown) | Otherwise |
| --- | --- | --- |
| Normal | `1 + ceil(D/100)` | `max(1, ceil(D/100))` |
| Particle | `1 + ceil(D/100)` | `1 + floor(D/100)` |

The two are the same unless `D` is an exact multiple of 100; then a Particle upgrade gives one level more. In practice there is no difference.

## Particle upgrades

**How many.** At the daily reset `OLA[135] = (2 x Boron + 10 x [achievement 293]) x (1 + min(1, g))`.

- Achievement 293 is "All Hail Purrmep" (unlock the 7th god); the name is from ITB.
- `g` is Gambit bonus 13, "2x daily particle bubble upg": 1 once the Gambit points reach `2000 + 1000 x 14 x 3.6 x 1.26^13`, else 0.
- **Levelling Boron sets `OLA[135]` to `2 x Boron` at once**, without the achievement and Gambit parts. It fills the day's upgrades again, or lowers them if more were left.

**When.** The reset runs in the game, once a second checked, when `TimeAway.ShopRestock` reaches 0 or at the first start after it. The part with Particle upgrades and free bubble levels runs **once, however many days were missed**.

**Which bubble.** All of these: Boron at 1 or more; the bubble's first ingredient costs **1e8 or more after discounts**; that ingredient is not a `W6item...` and not Bits. That rules out for good:

- Power 20, 25, 27, 29; Quicc 20, 25, 27, 29; High-IQ 20, 25, 26, 28, 29; Kazam 8 (Grind Time, paid in liquid only), 20, 27, 28.

World 7 materials are allowed. More discount can push a bubble back under 1e8 and close the way again.

**The price**: particles `floor(cost / 1e9 x (i + 1) x 1.04^i x 100)`, plus the bubble's liquid. The other materials are not taken. At a cost of 1e9:

| i | 0 | 4 | 9 | 14 | 15 | 19 | 24 | 26 | 30 | 31 | 32 | 33 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Particles | 100 | 584 | 1,423 | 2,597 | 2,881 | 4,213 | 6,408 | 7,485 | 10,054 | 10,794 | 11,576 | 12,404 |

**Recycled Particle Upgrades** (legend talent 14, one level, `Spelunk[18][14]`): at the reset, before the new number is set, `n` unused upgrades give `2 x ceil(n / 4)` levels to **bubble 0 of each cauldron**. That is `2n` levels in all, against `n` levels (times what Laaarrrryyyy adds) for using them. It costs no particles and no liquid. Those four bubbles also rise by Kattlekruk.

## Bargain Tag (`OLA[62]`)

Item 10 of the liquid shop, `_customEvent_AlchShopPurchase` "10". Our map called it "Predux"; that is only its picture.

- Each tag adds 1 to `OLA[62]`: x0.75 on the **next** upgrade, at best x0.1. Nine tags reach that.
- **Any** bubble upgrade, by either way, sets it to 0. Nothing else does, the daily reset included.
- Price: 1 of Liquid 2 and 1 of Liquid 3, x1.19 for each one bought today; the count starts again daily. Nine tags on one day: 19 of each.
- It is wasted on a bubble whose cost without tags is 1e10 or more, because the price is 1e9 with or without. That is every bubble of a late account but the Bits ones and new ones.

So one careless upgrade costs at most 19 + 19 liquid.

## Prisma bubbles

- **Price**: 10 fragments. A click on the button takes them and makes the bubble prismatic, with no question. No way back was found.
- **Which**: any bubble that is not active. The 21 active ones cannot: Power 3, 6, 11, 19, 22; Quicc 2, 7, 11, 18, 22; High-IQ 3, 7, 11, 19, 22; Kazam 3, 8, 12, 15, 21, 28.
- **Fragments come from** mobs killed in Arcanist Form (chance falls by x1.27 with each found, `OLA[395]`), the item `Quest120` (22%), companion 88 (50, and 20 more when upgraded), some bundles, events and World 7 rewards. None is daily by itself.
- **Multiplier**: `min(5, 2 + sum / 100)`, never under 1:

| Source | Adds |
| --- | --- |
| Tesseract upgrade 45 | `Arcane[45]` |
| Arcade upgrade 54 | `10 x lv / (lv + 100)`; x2 at level 101; x6 at level 102, more with companion 178; x2 with companion 27 |
| Sushi Station, 24 kinds found | 1 |
| Jelly Operator, `Research[7][9] > 36` | 1 |
| `Trophy23` in the Slab | 10 |
| Palette 28 | `6 x p / (p + 25)`, `p = Spelunk[9][28]`; x(1 + 0.25 x legend talent 10); x`max(1, 1 + q + floor(q/2))`, `q = Spelunk[49][28]`; x1.5 with `Spelunk[0][8] >= 1` |
| Sigils at tier 3 or more | 0.2 each |
| Exotic market 48 | `2 x m / (m + 1000)`, `m = FarmUpg[68]`; x2 if `Spelunk[50]` holds 48 |
| Legend talent 36 | 3 a level |
| Companion 88 | 50; 75 when upgraded |

The bonus is multiplied as a whole. For `decayMulti` this multiplies the 1 too: a x2 prisma turns 1 + 0.5 into 3, not 2.

## Vials

- 87 vials, highest level **13**.
- **Price** from level `lv` to `lv + 1`: material by the table below and `3 x lv` of its liquid. **No discount.** No daily limit.

| From level | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Material | 100 | 1,000 | 2,500 | 10,000 | 50,000 | 100,000 | 500,000 | 1,000,001 | 5M | 25M | 100M | 1B |

  From 1 to 13: 1,131,663,601 of the material and 234 of the liquid.
- **Bonus**: `x1 x lv`, or `x1 x lv / (lv + x2)` for the two decay vials (18 and 48), times `(2 with lab bonus 10) x (1 + (mastery + vault 42) / 100) x (1 + Meritocracy 20 / 100)`. Mastery is 2 for each vial at level 13, from Rift level 35 (`Rift[0] > 34`); vial 41 does not count. It is counted when the game loads, so a new level 13 counts after the next load (`guess`).
- **Finding one**: in World 2's town, the item is dropped on the cauldron. That takes the item and an **attempt**. Attempts a day: `3 + CauldronP2W[2][0]`, set at the daily reset, left in `CauldronP2W[5][0]`.
  - Chance per roll: `(PCT + 1)%`, `PCT` from 99 (Copper) down to 1 (every vial from index 39 on, so 2%).
  - One drop makes `1 + floor(R/100)` rolls, and one more with the chance of the rest, `R` being the second Pay 2 Win vial bonus. Each roll uses an attempt; with `R >= 100`, 15% of them do not.

## Levels that rise by themselves

All at the daily reset, once per reset, however many days were missed.

| What | Bubbles | Levels a day | Needs |
| --- | --- | --- | --- |
| **Kattlekruk** | Power 0, Quicc 0, High-IQ 0. Then, one for each level of Zenith market 1: Kazam 0, Kazam 9, Power 11, Quicc 11, Quicc 2 | `K` each | God bonus 8 active |
| **No Bubble Left Behind** | The 3 to 10 lowest bubbles at level 2 or more, among the first 15 of each cauldron. With Lithium, 15% of the time among the first 30 of a cauldron | 1 to 20 each, more for the first three | Lab bonus 3, bundle `bun_s` or event shop 2 |
| **Recycled Particle Upgrades** | Bubble 0 of each cauldron | `2 x ceil(n / 4)` | Legend talent 14 |
| **Grind Time** | Kazam 8 | `(10 x Spelunk[13][0] + 15 x clam bonus 6 + Minehead bonus 13) x Meritocracy 24` | Any of them |

`K = floor(Minehead 15 + 10 x clam bonus 2 + (20 + stamp krukd + legend talent 5 + Zenith 4) x (1 + Meritocracy 3 / 100) x 1.5 with event shop 31 x (1 + (Kattle Da Goat + arcade 61 + Spelunking shop 47) / 100))`

The game's text for No Bubble Left Behind says "level 5 or higher"; the code says 2.

**For a planner**: a level bought on bubble 0 of a cauldron, on Laaarrrryyyy, Grind Time, or one of the lowest of the first 15 is a level that partly comes for free. Bubbles from index 30 on **never** rise by themselves.

## On the screen (leads for #636)

- **Holding the mouse for more than 30 frames repeats the upgrade**, faster and faster, on the normal and the Particle button. A click meant once must be short.
- The Particle button is at 600 to 686, 12 to 55 of the game's own coordinates, away from the bubble's panel. It works only while the panel shows that both particles and liquid are enough.
- The prisma button is **in the bubble's panel**, at 151 to 199, 169 to 196 from its corner; the upgrade button at 254 to 334, 160 to 205. They are 55 apart, and prisma cannot be undone.
- `OLA[34]` other than 0 blocks vial and shop purchases with a message.

## Our code against this

`src/parsers/alchemy.ts`:

- **Prisma multiplier capped at 4; the game caps at 5.**
- Missing: the Jelly Operator source; x6 for arcade level 102 (we use x2 for every level over 100); the doubled exotic market; the palette's `Spelunk[49]` factor; 75 for the upgraded companion 88.
- With companion 27 **upgraded**, the game's code compares its value with 1 while the value is then 1.5, so the arcade seems to get no doubling at all. The game's text says 2.5x. Unknown which is seen.
- Reads no Particle upgrades, particles, tags, vials, liquids or attempts.
- Right: row reading, the `OLA[384]` string, the other sources.

`bubble-catalog.ts`: Power 33 is a real bubble now, **Royal Riches**, not a placeholder. The other names and places agree. Seven placeholders are left: Power 34 and 33 and 34 of the other three.

`prismatic-order.ts`: all 25 names exist and none is an active bubble.

## Bubble table

Index, name, function with `x1` and `x2`, material and base amount, liquid and base amount. `A` = active.

### Power

| i | Name | Function | Material | Liquid | |
| --- | --- | --- | --- | --- | --- |
| 0 | Roid Ragin | addDECAY 1, 0 | Copper x1 | Liquid1 x2 |  |
| 1 | Warriors Rule | decayMulti 2, 50 | Grasslands1 x3 | Liquid1 x2 |  |
| 2 | Hearty Diggy | decay 50, 100 | JungleTree x5 | Liquid1 x2 |  |
| 3 | Wyoming Blood | bigBase 23.5, 1.5 | Bug1 x10 | Liquid1 x3 | A |
| 4 | Reely Smart | decay 100, 80 | CraftMat6 x20 | Liquid1 x3 |  |
| 5 | Big Meaty Claws | addDECAY 4, 0 | DesertB2 x200 | Liquid1 x4 |  |
| 6 | Sploosh Sploosh | bigBase 23.5, 1.5 | Fish2 x100 | Liquid1 x4 | A |
| 7 | Stronk Tools | decay 65, 70 | Plat x60 | Liquid1 x4 |  |
| 8 | Fmj | addDECAY 0.5, 0 | Bug4 x50 | Liquid1 x5 |  |
| 9 | Bappity Boopity | decay 35, 100 | CraftMat8 x100 | Liquid1 x5 |  |
| 10 | Brittley Spears | decay 40, 50 | Critter1 x10 | Liquid2 x3 |  |
| 11 | Call Me Bob | bigBase 25, 2.5 | SnowA3 x120 | Liquid2 x3 | A |
| 12 | Carpenter | decay 5, 50 | Refinery2 x3 | Liquid2 x4 |  |
| 13 | Buff Boi Talent | bigBase 5, 1 | Critter4 x50 | Liquid2 x2 |  |
| 14 | Orange Bargain | decay 40, 12 | Soul4 x30 | Liquid2 x3 |  |
| 15 | Penny Of Strength | decay 18, 30 | Fish5 x200 | Liquid3 x3 |  |
| 16 | Multorange | decayMulti 1.4, 30 | GalaxyA3 x250 | Liquid3 x3 |  |
| 17 | Dream Of Ironfish | decay 12, 30 | CraftMat13 x200 | Liquid3 x4 |  |
| 18 | Shimmeron | decay 80, 40 | CraftMat14 x300 | Liquid3 x4 |  |
| 19 | Bite But Not Chew | decay 50, 40 | GalaxyC4 x200 | Liquid3 x5 | A |
| 20 | Spear Powah | decay 40, 60 | Bits x10000 | Liquid3 x5 |  |
| 21 | Slabi Orefish | decay 3, 60 | Soul6 x150 | Liquid3 x5 |  |
| 22 | Gamer At Heart | decay 20, 60 | SailTr9 x100 | Liquid3 x6 | A |
| 23 | Slabi Strength | decay 25, 60 | LavaB3b x2 | Liquid3 x6 |  |
| 24 | Power Trione | decay 23, 50 | SailTr20 x150 | Liquid3 x6 |  |
| 25 | Farquad Force | decay 30, 60 | W6item1 x100 | Liquid3 x5 |  |
| 26 | Endgame Eff I | decay 3, 60 | SpiA2b x150 | Liquid3 x5 |  |
| 27 | Tome Strength | decay 2.5, 60 | W6item8 x500 | Liquid4 x6 |  |
| 28 | Essence Boost | decay 50, 60 | Tree13 x200 | Liquid4 x6 |  |
| 29 | Crop Chapter | decay 12, 50 | W6item10 x1500 | Liquid4 x6 |  |
| 30 | Double Pagey | decay 30, 130 | w7A1 x4000 | Liquid4 x7 |  |
| 31 | Dmg Of The Sun | decay 4000, 300 | W7item0 x10 | Liquid4 x8 |  |
| 32 | Bone Bubble | decay 200, 500 | Bug15 x1000 | Liquid4 x9 |  |
| 33 | Royal Riches | decay 20, 40 | w7B2 x10000 | Liquid4 x20 |  |
| 34 | Bubble | decay 99, 40 | FillerMaterial x50000 | Liquid4 x50 |  |

### Quicc

| i | Name | Function | Material | Liquid | |
| --- | --- | --- | --- | --- | --- |
| 0 | Swift Steppin | addDECAY 1, 0 | DesertA1 x1 | Liquid1 x2 |  |
| 1 | Archer Or Bust | decayMulti 2, 50 | Grasslands1 x3 | Liquid1 x2 |  |
| 2 | Hammer Hammer | bigBase 23, 2 | Iron x5 | Liquid1 x2 | A |
| 3 | Lil Big Damage | decay 20, 100 | Fish1 x10 | Liquid1 x3 |  |
| 4 | Anvilnomics | decay 40, 100 | ForestTree x20 | Liquid1 x3 |  |
| 5 | Quick Slap | addDECAY 4, 0 | DesertB1 x90 | Liquid1 x4 |  |
| 6 | Sanic Tools | decay 65, 70 | Jungle1 x130 | Liquid1 x4 |  |
| 7 | Bug] | bigBase 23.5, 1.5 | Bug3 x70 | Liquid1 x4 | A |
| 8 | Shaquracy | addDECAY 1, 0 | Fish4 x65 | Liquid1 x5 |  |
| 9 | Cheap Shot | decay 7, 100 | Bug5 x35 | Liquid1 x5 |  |
| 10 | Bow Jack | decay 40, 50 | Soul1 x5 | Liquid2 x3 |  |
| 11 | Call Me Ash | bigBase 25, 2 | SaharanFoal x100 | Liquid2 x3 | A |
| 12 | Cuz I Catch Em All | decayMulti 3, 100 | Soul3 x25 | Liquid2 x4 |  |
| 13 | Fast Boi Talent | bigBase 5, 1 | Bug6 x120 | Liquid2 x2 |  |
| 14 | Green Bargain | decay 40, 12 | Critter5 x200 | Liquid2 x3 |  |
| 15 | Dollar Of Agility | decay 18, 30 | CraftMat11 x250 | Liquid3 x3 |  |
| 16 | Premigreen | decayMulti 1.4, 30 | Critter8 x150 | Liquid3 x3 |  |
| 17 | Fly In Mind | decay 12, 40 | Bug7 x350 | Liquid3 x4 |  |
| 18 | Kill Per Kill | decay 70, 40 | Refinery4 x6 | Liquid3 x4 | A |
| 19 | Afk Expexp | decay 40, 40 | Bug8 x300 | Liquid3 x5 |  |
| 20 | Bow Power | decay 40, 60 | Bits x10000 | Liquid3 x5 |  |
| 21 | Slabo Critterbug | decay 3, 60 | Tree9 x500 | Liquid3 x5 |  |
| 22 | Sailor At Heart | decay 16, 60 | SailTr11 x100 | Liquid3 x6 | A |
| 23 | Slabo Agility | decay 25, 60 | LavaB6 x250 | Liquid3 x6 |  |
| 24 | Power Tritwo | decay 23, 50 | SailTr24 x150 | Liquid3 x6 |  |
| 25 | Quickdraw Quiver | decay 40, 60 | W6item0 x25000 | Liquid3 x5 |  |
| 26 | Essence Boost | decay 50, 60 | Tree12 x500 | Liquid3 x5 |  |
| 27 | Endgame Eff Ii | decay 3, 60 | W6item3 x150 | Liquid4 x6 |  |
| 28 | Tome Agility | decay 2.5, 60 | Bug13 x750 | Liquid4 x6 |  |
| 29 | Stealth Chapter | decay 10, 50 | W6item5 x250 | Liquid4 x6 |  |
| 30 | Spapunkie | decay 400, 150 | w7A2 x4000 | Liquid4 x7 |  |
| 31 | Dmg Of The Moon | decay 4000, 300 | Spelunking1 x100 | Liquid4 x8 |  |
| 32 | Dust Bubble | decay 200, 500 | Soul8 x300 | Liquid4 x9 |  |
| 33 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |
| 34 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |

### High-IQ

| i | Name | Function | Material | Liquid | |
| --- | --- | --- | --- | --- | --- |
| 0 | Stable Jenius | addDECAY 1, 0 | OakTree x1 | Liquid1 x2 |  |
| 1 | Mage Is Best | decayMulti 2, 50 | Grasslands1 x3 | Liquid1 x2 |  |
| 2 | Hocus Choppus | decay 50, 100 | CraftMat5 x5 | Liquid1 x2 |  |
| 3 | Molto Loggo | bigBase 23.5, 1.5 | IronBar x10 | Liquid1 x3 | A |
| 4 | Noodubble | decay 100, 60 | CraftMat7 x20 | Liquid1 x3 |  |
| 5 | Name I Guess | addDECAY 4, 0 | Gold x40 | Liquid1 x4 |  |
| 6 | Le Brain Tools | decay 65, 70 | Bug3 x55 | Liquid1 x4 |  |
| 7 | Cookin Roadkill | decay 120, 70 | ToiletTree x75 | Liquid1 x4 | A |
| 8 | Brewstachio | decay 50, 100 | DesertC1 x150 | Liquid1 x5 |  |
| 9 | All For Kill | decay 40, 100 | StumpTree x100 | Liquid1 x5 |  |
| 10 | Matty Stafford | decay 40, 50 | Refinery1 x3 | Liquid2 x3 |  |
| 11 | Call Me Pope | decayMulti 2.4, 70 | Critter2 x25 | Liquid2 x3 | A |
| 12 | Gospel Leader | decay 60, 30 | Bug5 x150 | Liquid2 x4 |  |
| 13 | Smart Boi Talent | bigBase 5, 1 | SnowC1 x150 | Liquid2 x2 |  |
| 14 | Purple Bargain | decay 40, 12 | Soul1 x500 | Liquid2 x3 |  |
| 15 | Nickel Of Wisdom | decay 18, 30 | AlienTree x150 | Liquid3 x3 |  |
| 16 | Severapurple | decayMulti 1.4, 30 | Void x175 | Liquid3 x3 |  |
| 17 | Tree Sleeper | decay 12, 40 | Soul5 x60 | Liquid3 x4 |  |
| 18 | Hyperswift | decay 30, 30 | Fish7 x250 | Liquid3 x4 |  |
| 19 | Matrix Evolved | decay 60, 40 | Tree8 x250 | Liquid3 x5 | A |
| 20 | Wand Pawur | decay 40, 60 | Bits x10000 | Liquid3 x5 |  |
| 21 | Slabe Logsoul | decay 3, 60 | Bug9 x250 | Liquid3 x5 |  |
| 22 | Pious At Heart | decay 300, 100 | SailTr13 x15 | Liquid3 x6 | A |
| 23 | Slabe Wisdom | decay 25, 60 | LavaC1 x200 | Liquid3 x6 |  |
| 24 | Power Trithree | decay 23, 50 | SailTr28 x200 | Liquid3 x6 |  |
| 25 | Smarter Spells | decay 25, 60 | W6item6 x500 | Liquid3 x5 |  |
| 26 | Endgame Eff Iii | decay 3, 60 | W6item7 x950 | Liquid3 x5 |  |
| 27 | Essence Boost | decay 50, 100 | Soul7 x250 | Liquid4 x6 |  |
| 28 | Tome Wisdom | decay 2.5, 60 | W6item4 x150 | Liquid4 x6 |  |
| 29 | Essence Chapter | decay 15, 50 | W6item0 x250000 | Liquid4 x6 |  |
| 30 | Deep Depth | decay 8, 200 | Prehistrium x1000 | Liquid4 x7 |  |
| 31 | Dmg Of The Soul | decay 4000, 300 | w7A4 x4000 | Liquid4 x8 |  |
| 32 | Tachyon Bubble | decay 250, 500 | w7A8 x4000 | Liquid4 x9 |  |
| 33 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |
| 34 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |

### Kazam

| i | Name | Function | Material | Liquid | |
| --- | --- | --- | --- | --- | --- |
| 0 | Lotto Skills | addDECAY 1, 0 | CraftMat1 x1 | Liquid1 x2 |  |
| 1 | Droppin Loads | decay 40, 70 | Fish1 x3 | Liquid1 x2 |  |
| 2 | Startue Exp | decay 25, 60 | BirchTree x5 | Liquid1 x2 |  |
| 3 | Level Up Gift | decay 100, 30 | DesertA3 x10 | Liquid1 x2 | A |
| 4 | Prowesessary | decayMulti 1.5, 60 | ToiletTree x20 | Liquid1 x3 |  |
| 5 | Stamp Tramp | addDECAY 1, 0 | Bug2 x45 | Liquid1 x4 |  |
| 6 | Undeveloped Costs | decay 40, 70 | Fish3 x65 | Liquid1 x6 |  |
| 7 | Da Daily Drip | decay 30, 100 | CraftMat9 x125 | Liquid1 x8 |  |
| 8 | Grind Time | bigBase 9.7, .3 | Liquid1 x50 | Liquid2 x25 | A |
| 9 | Laaarrrryyyy | decay 120, 100 | Dementia x50 | Liquid2 x4 |  |
| 10 | Cogs For Hands | addDECAY 4, 0 | SnowA2 x50 | Liquid2 x3 |  |
| 11 | Sample It | decay 12, 40 | Soul2 x15 | Liquid2 x3 |  |
| 12 | Big Game Hunter | decay 60, 30 | Critter3 x40 | Liquid2 x4 | A |
| 13 | Ignore Overdues | decay 100, 60 | Tree7 x120 | Liquid2 x2 |  |
| 14 | Yellow Bargain | decay 40, 12 | Critter6 x250 | Liquid2 x3 |  |
| 15 | Mr Massacre | decay 90, 50 | Refinery3 x8 | Liquid3 x3 | A |
| 16 | Egg Ink | decay 40, 40 | Spice0 x100 | Liquid3 x4 |  |
| 17 | Diamond Chef | decayMulti 0.3, 13 | Spice6 x100 | Liquid3 x4 |  |
| 18 | Card Champ | decay 100, 40 | Spice9 x100 | Liquid3 x5 |  |
| 19 | Petting The Rift | decay 15, 50 | Critter10 x100 | Liquid3 x5 |  |
| 20 | Boaty Bubble | decay 135, 70 | Bits x5000 | Liquid3 x5 |  |
| 21 | Big P | decayMulti 0.5, 60 | SailTr1 x50 | Liquid3 x5 | A |
| 22 | Bit By Bit | decay 50, 70 | Tree10 x200 | Liquid3 x5 |  |
| 23 | Gifts Abound | decay 40, 60 | Bug10 x200 | Liquid3 x6 |  |
| 24 | Atom Split | decay 14, 40 | LavaC2 x250 | Liquid3 x6 |  |
| 25 | Cropius Mapper | decay 5, 70 | SpiA5 x1000 | Liquid3 x5 |  |
| 26 | Essence Boost | decay 50, 60 | Bug12 x1500 | Liquid3 x5 |  |
| 27 | Hinge Buster | decay 100, 70 | W6item2 x120 | Liquid4 x5 |  |
| 28 | Ninja Looter | decayMulti 0.3, 60 | W6item9 x1200 | Liquid4 x6 | A |
| 29 | Lo Cost Mo Jade | decay 99, 40 | SpiD1 x2500 | Liquid4 x6 |  |
| 30 | Faster Nrg | decay 20, 100 | Tree14 x1000 | Liquid4 x7 |  |
| 31 | Kattle Da Goat | decay 40, 300 | W7item1 x10 | Liquid4 x8 |  |
| 32 | Codfrey Rulz Ok | decay 5, 500 | W7item2 x20 | Liquid4 x9 |  |
| 33 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |
| 34 | Bubble | decay 99, 40 | FillerMaterial x2500 | Liquid4 x6 |  |

`FillerMaterial` marks a placeholder.
