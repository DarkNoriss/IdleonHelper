# Sushi Station: what the Save holds, and the game's formulas

Research for wayfinder ticket #206 (map #205). Raw material for the Sushi Station Game-data doc.

## Sources and versions

- **ITB** = IdleonToolbox at commit `3a8c7cab2b` (2026-12-18):
  [`parsers/world-7/sushiStation.ts`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/parsers/world-7/sushiStation.ts),
  its data [`data/website-data/shared-data.json`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/data/website-data/shared-data.json) (`sushiUpgrades`)
  and [`research.json`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/data/website-data/research.json) (rows 30-37),
  [`scripts/entity-graph/registry/world-7/sushi-upgrade.mjs`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/scripts/entity-graph/registry/world-7/sushi-upgrade.mjs)
  and [`__test__/parsers/live-verified-sushi.test.js`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/__test__/parsers/live-verified-sushi.test.js).
  ITB's formulas are transcriptions of the game's `customBlock_SushiStuff` (it names each one: `FuelCost`, `UpgCost`, `UpgLvREQ`, `CanWeBuyUpg`, `ComboMulti`, `CurrencyMulti`, ...). Its live test checked upgrade costs, fuel gen and cap, currency multi, bucks per hour, max Cook tier and the Combo multi against the running game on **2026-10-11**. ITB's newest patch note is **2.3.562**; Combo Meter arrived in **2.3.530**. That is the version everything below was read against.
- **Wiki** = [idleon.wiki/wiki/Sushi_Station](https://idleon.wiki/wiki/Sushi_Station), oldid 100942, edited 2026-10-04; states no game version. It agrees with ITB on every Research level and effect text checked.
- **Coujak** = [fan Combo optimizer](https://github.com/Coujak/Idleon-Sushi-Combo-Optimizer) at `da9791dfec`, `src/board-geometry.mjs`. Not game-verified; used only where it adds a reading of the Save.

Confidence: **verified** = ITB checked it against the live game; **game code** = ITB transcribes the game's function but did not live-check this value; **text** = from the upgrade's own description; **inferred** / **guess** as stated.

Tiers: the Save and all formulas are **0-based** (`0` = Tier 1, what Tier Vision shows as 1). The game defines **64** sushi (`research[30]`, Fish_Eggs ... Chromatic_Nigiri), so the last Tier is 64 (index 63); the supervisor's account is at 60.

## The Save: `Sushi`

`Sushi` is a JSON string (ITB parses it with `tryToParse`) holding an array of 8 arrays.

| Key | Type | Meaning | Confidence |
|---|---|---|---|
| `Sushi[0][i]` | int, 120 | Tier of the sushi at grid position `i` (row-major, `i = row*15 + col`), 0-based; `-1` empty | verified |
| `Sushi[1][i]` | int, 120 | Plate at position `i`: `-1` no Slot owned there, `0` regular, `1` Hot, `2` Cold, `3` Milktoast | 0-3 from ITB's names and `SushiSlot0..3` art; `-1` = locked position: inferred (Coujak treats `>=0` as an owned Slot and caps the count at 100 = 10+50+20+12+8, which matches) |
| `Sushi[2][id]` | int, 46 | Level of upgrade `id` (the table below) | verified |
| `Sushi[3][col]` | int, 15 | Fire under column `col`: `-1` none, `0` Charcoal, `1` Barium, `2` Copper, `3` Lithium, `4` Potassium | game code (ITB `FIREPLACE_NAMES`, Potassium = 4 in the spark count) |
| `Sushi[4][0]` | number | Fuel. Can exceed the cap in the Save; the game clamps it to the cap on its next draw and (with Overtuned Fuel) moves the rest to `[4][1]` | verified |
| `Sushi[4][1]` | number | Overtuned Fuel total | verified (multi) |
| `Sushi[4][2]` | number | Sparks | verified (multi) |
| `Sushi[4][3]` | number, sometimes a string | Bucks | verified |
| `Sushi[4][4]` | ? | **unknown** | - |
| `Sushi[4][5..7]` | int | Shaker uses: Salt, Pepper, Saffron (order guessed from the upgrade order) | game code / guess on order |
| `Sushi[4][8]` | number | Best Combo ever | game code |
| `Sushi[4][9..]` | ? | **unknown** (ITB's test builds 20 entries) | - |
| `Sushi[5][t]` | int, per Tier | Discovery of Tier `t`: `-1` never made, `0` discovered, `>=1` Perfecto'd | game code |
| `Sushi[6][t]` | number | Knowledge EXP banked for Tier `t` | game code |
| `Sushi[7][t]` | int | Knowledge level of Tier `t` | game code |

Derived from the Save:

- **Unique sushi** = count of consecutive Tiers from 0 with `Sushi[5][t] >= 0` (verified: 59 on ITB's account). Highest Tier ever = Unique sushi (1-based).
- **Owned Slots** = `min(120, 10 + L0 + L14 + L15 + L16)` (upgrade levels, verified); equivalently the count of `Sushi[1][i] >= 0` (inferred). `Sushi[1]` also tells **where** the owned Slots are, which the screen reader can cross-check.
- **Research level**, which gates upgrades, is not in `Sushi`: it is the Research skill, `Lv0_<char>[20]` (skill index 20 = research, ITB `parseMaps.ts`). ITB and this repo (`src/parsers/sushi-station.ts`) take the **max over all characters**. Whether the game uses the max or the active character's level is **unverified**.
- **Combo Meter owned** = `Sushi[2][39] >= 1`; **Heat of the East Wind owned** = `Sushi[2][29] >= 1`; **Movement Mittens** = `Sushi[2][42] >= 1`; **Tier Vision** = `Sushi[2][43] >= 1`.

## Upgrades

Each upgrade row in `sushiUpgrades[id]` is `[name, maxLevel, costRate, perLevel, costMulti, description]`. The shop shows them in the order `research[32]`; **position** `p` in that order sets the base cost and the Research level, and the id sets the effect.

**Unlock** (game `CanWeBuyUpg`, ITB entity graph): position `p` needs Research level `UpgLvREQ(p)` and the upgrade at position `p-1` at level >= 1. Max level 9999 is effectively unbounded.

`UpgLvREQ(p) = floor(1 + min(2,p) + min(4,p) + 3p - max(0,p-4) - max(0,p-8) + floor(p/6) + floor(p/17))` (game code; every value matches the wiki).

**Cost** of the next level (game `UpgCost`, verified on all 46):

```
max(0.1, costMulti || 1)
  * (5 + p + max(0, p-1)^2)
  * (1.5 + max(0, p-3)/16) ^ max(0, p-4)
  * 1.3 ^ max(0, p-20)
  / (1 + Q(36)/100)                       Wholesale Pricing
  * max(0.1, 1 - max(RoG(26), RoG(44))/100)  Sushi Service bonuses 26/44, when unique sushi > index
  / (1 + Knowledge[6]/100)
  / (1 + jellyBonus(18)/100)              Menagerie
  * costRate ^ level
```

`Q(id) = perLevel * level * doubler`, the upgrade's quantity; `doubler` is 2 when a Menagerie doubler sits on it (`Spelunk[52]`).

| Pos | Id | Name | Max | Rate | Per lv | Research lv | Base cost | Effect |
|---|---|---|---|---|---|---|---|---|
| 0 | 41 | Hourly Wage Meter | inf | 1.08 | 1 | 1 | 5 | Bucks/hr display; +Q% bucks |
| 1 | 8 | Fastburn Fuel I | inf | 1.10 | 15 | 6 | 6 | +Q% fuel gen |
| 2 | 44 | Sushi Service Bonuses | 1 | 1.10 | 1 | 11 | 8 | each new sushi type gives a rest-of-game bonus |
| 3 | 1 | Fuel Capacity I | inf | 1.08 | 50 | 15 | 12 | +Q% fuel cap |
| 4 | 30 | Customer Surcharge I | inf | 1.14 | 2 | 19 | 18 | +Q% bucks |
| 5 | 9 | Fastburn Fuel II | inf | 1.12 | 100 | 21 | 42.3 | +Q% fuel gen, x(1+L/100) |
| 6 | 0 | Sushi Slot | 50 | 3.50 | 1 | 24 | 103 | +1 regular Slot |
| 7 | 6 | Superior Sushi Skillz | 45 | 3.80 | 1 | 26 | 51.5 | pick the Cook tier, up to Tier Q+1 |
| 8 | 2 | Fuel Capacity II | inf | 1.10 | 200 | 28 | 669 | +Q% fuel cap, x(1+L/100) |
| 9 | 43 | Sushi Tier Vision | inf | 1.20 | 2 | 29 | 1.81e3 | Tier number toggle; +Q% bucks |
| 10 | 17 | Salt Shaker | 1 | 1.10 | 1 | 30 | 1.02e4 | daily: chance of Tier Up for all sushi |
| 11 | 31 | Customer Surcharge II | inf | 1.16 | 3 | 31 | 1.49e4 | +Q% bucks |
| 12 | 39 | **Combo Meter** | 1 | 1.10 | 1 | 33 | 4.52e4 | Combo score; perma bucks multi from best Combo |
| 13 | 14 | Hot Slot | 20 | 20.0 | 1 | 34 | 1.43e5 | +1 Hot Plate Slot |
| 14 | 42 | Movement Mittens | 1 | 1.10 | 1 | 35 | 1.42e5 | MOVE button: drag Slots instead of sushi |
| 15 | 13 | Seared Knowledge | 1 | 1.10 | 1 | 36 | 2.42e6 | +1 Knowledge EXP to a sushi type when one is created |
| 16 | 23 | Charcoal Fireplace | 15 | 40.0 | 1 | 37 | 5.75e6 | +1 Fire (Charcoal) |
| 17 | 35 | Quickpay Fee | 120 | 2.00 | 1 | 39 | 2.13e7 | created sushi pays Q minutes of its bucks |
| 18 | 10 | Fastburn Fuel III | inf | 1.14 | 750 | 41 | 8.15e7 | as II |
| 19 | 3 | Fuel Capacity III | inf | 1.12 | 1500 | 42 | 3.24e8 | as II |
| 20 | 20 | Shake N' Bake | 10 | 100 | 1 | 43 | 1.33e9 | Shaker gives 1h of fuel (Q% chance of 10h) |
| 21 | 32 | Customer Surcharge III | inf | 1.17 | 5 | 44 | 7.39e9 | +Q% bucks |
| 22 | 7 | Quality Freshness | 25 | 6.50 | 1 | 45 | 4.23e10 | Q% chance a Cook makes Tier+1 |
| 23 | 18 | Pepper Shaker | 1 | 1.10 | 1 | 46 | 7.51e11 | daily: chance to Perfecto |
| 24 | 16 | Milktoast Slot | 12 | 70.0 | 1 | 48 | 1.53e12 | +1 Milktoast Plate Slot |
| 25 | 27 | Barium Firelighter | 1 | 1.10 | 1 | 49 | 1.93e13 | Fires can be green |
| 26 | 29 | **Heat of the East Wind** | 1 | 1.10 | 1 | 50 | 6.25e13 | Wind chain, Tier limit below |
| 27 | 11 | Fastburn Fuel IV | inf | 1.16 | 5000 | 51 | 4.18e14 | as II |
| 28 | 36 | Wholesale Pricing | inf | 1.15 | 1 | 52 | 2.88e15 | upgrades cost /(1+Q/100) |
| 29 | 21 | Bottomless Shakers | 20 | 12.0 | 1 | 53 | 2.04e16 | Q% chance of a free Shaker use |
| 30 | 4 | Fuel Capacity IV | inf | 1.13 | 10000 | 55 | 1.49e17 | as II |
| 31 | 37 | 2nd Degree Searing | inf | 1.35 | 1 | 56 | 1.11e18 | created sushi give 1+Q/10 EXP |
| 32 | 24 | Copper Firelighter | 1 | 1.10 | 1 | 57 | 2.56e19 | Fires can be blue |
| 33 | 19 | Saffron Shaker | 1 | 1.10 | 1 | 58 | 2.69e20 | daily: 1h of bucks |
| 34 | 15 | Cold Slot | 8 | 150 | 1 | 60 | 5.43e20 | +1 Cold Plate Slot |
| 35 | 12 | Fastburn Fuel V | inf | 1.17 | 25000 | 61 | 4.50e21 | as II |
| 36 | 22 | Sasaphrax Saffron | 23 | 11.0 | 1 | 63 | 3.82e22 | Saffron gives Q+1 hours |
| 37 | 33 | Customer Surcharge IV | inf | 1.19 | 10 | 64 | 3.32e23 | +Q% bucks |
| 38 | 28 | Overtuned Fuel | 1 | 1.10 | 1 | 65 | 2.95e24 | fuel made at cap becomes Overtuned |
| 39 | 26 | Lithium Firelighter | 1 | 1.10 | 1 | 66 | 1.07e26 | Fires can be pink |
| 40 | 5 | Fuel Capacity V | inf | 1.15 | 50000 | 67 | 2.50e26 | as II |
| 41 | 25 | Potassium Firelighter | 1 | 1.10 | 1 | 68 | 1.19e28 | Fires can be purple |
| 42 | 40 | No Tax on Tips | inf | 1.20 | 2 | 70 | 2.31e28 | bucks x(1+Q/100) |
| 43 | 38 | 3rd Degree Searing | inf | 1.15 | 1 | 71 | 2.29e29 | +Q% Knowledge EXP |
| 44 | 34 | Customer Surcharge V | inf | 1.20 | 20 | 72 | 2.32e30 | +Q% bucks |
| 45 | 45 | Rift Guy's Upgrade | 0 | - | - | 73 | - | not for sale |

Base cost = the cost at level 0 before discounts. "as II" = the same `+Q%`, `x(1+L/100)` pair; the ids 2-5 and 9-12 carry that extra unique multiplier (`gameTables.sushiJoinedIds`).

So the must-have-first items sit at: **Combo Meter** position 12 (Research 33, after Customer Surcharge II), **Movement Mittens** 14 (Research 35), **Heat of the East Wind** 26 (Research 50, after Barium Firelighter).

## Cooking

- **Max Cook tier** (game `MaxCookTier`, verified) = `round(Q(6))`, 0-based: Superior Sushi Skillz level (x2 with a doubler). Shown as Tier `level + 1`. Without the upgrade the Cook tier is 0 (Tier 1). The player picks the Cook tier by clicking the sushi on the fuel bar (text).
- **Fuel per Cook** (game `FuelCost`) of 0-based Cook tier `t` = `10 * 1.83^t - t^2`, except `t = 5` costs exactly **176**. ITB uses it as the cost to cook the next undiscovered Tier, so `t` is the Cook tier. Not live-checked.
- **Chance a Cook comes out one Tier higher** (game `BonusCookTierPCT`, verified) = `Q(7) + Knowledge[2]` percent.
- **Perfecto odds** for Tier `t` = `0.6 * 0.81^t / (1 + t/8) * (1 + Knowledge[10]/100)` (game code).

## Fuel

- **Generation per hour** (verified):
  `50 * (1 + bundle bon_v) * (1 + (Q8+Q9+Q10+Q11+Q12)/100) * (1 + Charcoal/100) * (1 + Knowledge[4]/100) * (1 + KS(27)/100) * (1 + KS(36)/100) * (1 + KS(45)/100) * prod over 9..12 of (1 + L/100)`.
  `KS(t)` = the Knowledge bonus of one sushi Tier (below).
- **Charcoal** = sum over every occupied position above a Charcoal Fire of `(tier + 1) * (1 + Knowledge[9]/100) * (1 + sparkMulti/100)`: +1% fuel gen per 1-based Tier in the column.
- **Cap** (verified): `(200 + Knowledge[3]) * (1 + bon_v) * (1 + 9 * eventShop(66)) * (1 + (Q1+...+Q5)/100) * prod over 2..5 of (1 + L/100)`.
- **Overtuned**: with Overtuned Fuel owned, all fuel generated while at the cap goes to `Sushi[4][1]`; its bucks multi is `5*log2(x/1e6) + 10*log10(x/1e6)` percent when `x > 1e6` (verified).

## Bucks

- **Per sushi per hour** = `perTier(t) * Plate * Fire * CurrencyMulti` (verified as a board total).
- `perTier(t)`: t < 10 → `[1, 3, 8, 20, 50, 115, 250, 560, 1220, 2650][t]`; t < 16 → `(2.46 - t/100)^t + 5t + t^2`; else `2.31^t`. So Tier+1 pays ~2.31x, and one Merge (two sushi into one) raises the pair's income by ~1.15x.
- **CurrencyMulti** (verified): the product of arcade, ore muncher, event shop, **ComboMulti**, `1.1^uniqueSushi`, bundles, `(1 + (Q30..Q34 + 100*superbit67)/100)`, `(1 + Knowledge[0]/100)`, research grid 189, `(1 + Q40/100)`, minehead (max 1.25x), `(1 + (Q41 + Q43)/100)`, Overtuned, atom 14, button 2, artifact 39. Full list in ITB's `currencyMulti`.
- **ComboMulti** (game `ComboMulti`; live check only at best Combo 0) = `1 + min(10, best^0.3) + 90 * o/(20000 + o)` with `o = max(0, best - 1500)`. The first term is capped from best ~2154; the second runs toward +90, so the whole multi tends to 101x. It applies to all bucks, so raising the best Combo is a permanent multiplier on the whole station.
- **Quickpay Fee**: a created sushi pays `Q(35)` minutes of its own bucks at once (text).

## Plates

`slotEffectBase = 1 + Knowledge[8]/100`.

| `Sushi[1]` | Plate | Effect | Source |
|---|---|---|---|
| 0 | regular | none | ITB |
| 1 | Hot | bucks x`(1 + 0.5 * slotEffectBase)` (1.5x at base) | verified (bucks total) |
| 2 | Cold | `+0.2 * slotEffectBase` Knowledge EXP/day to **every sushi type of a lower Tier** than the sushi on it | text + panel fill (game code) |
| 3 | Milktoast | `+1 * slotEffectBase` Knowledge EXP/day to the sushi type on it | text + panel fill (game code) |

Cold and Milktoast give Knowledge EXP only; they do not change bucks. Their value to Auto rests on what Knowledge is worth (map fog).

## Fires

`fireEffectBase = (1 + Knowledge[9]/100) * (1 + sparkMulti/100)`, `sparkMulti = 0.2*log2(sparks) + log10(sparks)` percent (verified).

| `Sushi[3]` | Fire | Colour | Effect | Unlocked by |
|---|---|---|---|---|
| 0 | Charcoal | red/orange | +1% fuel gen per 1-based Tier in the column, x fireEffectBase | Charcoal Fireplace (each level adds a Fire, max 15) |
| 1 | Barium | green | bucks x`(1 + 1.5 * fireEffectBase)` (2.5x at base) | Barium Firelighter |
| 2 | Copper | blue | a chance that a Merge in the column gives +2 Tiers instead of +1, never onto your highest Tier; text says `{`% = 1% at level 1. Whether fireEffectBase scales it: **unknown** | Copper Firelighter |
| 3 | Lithium | pink | Knowledge EXP x`(1 + 1 * fireEffectBase)` (2x at base) | Lithium Firelighter |
| 4 | Potassium | purple | +1 Spark/sec each | Potassium Firelighter |

- **Which column a new Charcoal Fireplace lands under**: **unknown** (`-1` columns are unlit).
- **How a Fire's type is changed**: the texts say only "Fireplaces can be changed to <colour>"; the wiki does not say how. Per column, since the Save keeps one type per column. The click (cycle on click, or a picker) is **unknown**: a live check (#209 screens / #207 live).

## Movement Mittens

Adds a MOVE button; while it is on, a drag moves the **Slot** (its Plate) instead of the sushi (text). The Save then shows the Plate at its new index of `Sushi[1]` (inferred: Coujak's layout tool rewrites `Sushi[1]` positions freely across all 120). Whether the sushi moves with its Slot, and whether a Slot can go to any of the 120 positions or only swap: **unknown**, live check.

## Heat of the East Wind

Text: "When a sushi is combined, it tiers-up the sushi to its right, but only if that sushi is lower tiered. This only works on sushi Tier $ and lower." The panel fills `$` with `max(0, uniqueSushi - 6)` (ITB `getUpgradeDollar`, 1-based display): highest Tier 60 → "Tier 54 and lower", as the supervisor saw. How "to its right" wraps, chains and which sushi the limit tests are #207's question.

## Knowledge (for the fog)

- Per Tier `t`: category `research[33][t]` (missing → 0), value per level `research[35][category]`.
  `KS(t) = value * Sushi[7][t] * min(2, 1 + Sushi[5][t]) * (1 + t/30)` (game code). Perfecto doubles it.
- Category totals `Knowledge[c]` = sum of `KS(t)` over Tiers in category `c`. Categories (`research[34]`): 0 +% bucks, 1 +% Knowledge EXP, 2 +% chance Cook +1 Tier, 3 x fuel cap (adds to the 200 base), 4 +% fuel gen, 5 +% free Shaker use, 6 +% cheaper upgrades, 7 x fuel gen, 8 +% Plate effects, 9 +% Fire effects, 10 x Perfecto chance.
- EXP to the next level: `(3 + L + L^1.5) * 1.5^max(0, L-2)`. The game spends banked EXP into levels only while the Knowledge tab is open (ITB).
- Sushi Service ("rest of game") bonuses: Tier index `i` gives `research[37][i]` once Unique sushi > `i` (verified); texts in `research[36]`. Bonuses 26 and 44 cut upgrade costs.

## Still unknown after this ticket

1. `Sushi[4][4]` and `Sushi[4][9..]`.
2. Whether the Research gate uses the max over characters or the active one.
3. How a Fire's type is changed on screen, and which column a new Charcoal Fireplace lights.
4. Copper's +2 chance size and whether Fire effects scale it.
5. What Movement Mittens allows exactly (any position or swap; does the sushi travel).
6. The Combo timeout and the Heat of the East Wind rules (ticket #207).
7. The Fuel-per-Cook formula against the screen (formula is game code, not live-checked).
