# Sushi Station (World 7)

What the Save's `Sushi` key holds, the Research level that gates the shop, and the game's formulas. Read by `src/parsers/sushi-station.ts`, `src/shared/sushi/` and the Sushi Station Scripts. Format: [README](README.md).

## Sources

- **ITB**: IdleonToolbox at commit `3a8c7cab2b` (2026-12-18): [`parsers/world-7/sushiStation.ts`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/parsers/world-7/sushiStation.ts), its data [`shared-data.json`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/data/website-data/shared-data.json) (`sushiUpgrades`) and [`research.json`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/data/website-data/research.json) (rows 30-37), and its live test [`live-verified-sushi.test.js`](https://github.com/Morta1/IdleonToolbox/blob/3a8c7cab2b/__test__/parsers/live-verified-sushi.test.js). ITB transcribes the game's `customBlock_SushiStuff`; its live test ran on 2026-10-11 against game **2.3.562**.
- **Wiki**: [idleon.wiki Sushi_Station](https://idleon.wiki/wiki/Sushi_Station), oldid 100942 (2026-10-04). Agrees with ITB on every Research level and effect text checked.
- **Game code**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js`, read on 2026-12-19 (build of that day) for #222, #223, #245 and #249: the Shaker handlers, the `"i"` tier-up trigger, the mouse-up Merge handler, `_customBlock_SushiStuff`, `SushiUPG`, `Research[33..35]`. Read again on 2026-12-20 for #244 pass 3 (the Wind chain's timing): the station's `_event_Sushi` (registered on `whenUpdated`), the chain queue `_GenINFO[157]`, its pass counter `_GenINFO[159]`, the Combo timer `_GenINFO[211]`, the mouse-down handler, the Cook (`"A"`) and Shaker (`"D"`) handlers, and the engine's step loop. Read again on 2026-12-22 for #377 (Doublers; the app files installed on 2026-12-20): every use of `Spelunk[52]`, `Menagerie[3]` and `_GenINFO[244]`, the station's click and draw code, and the glyphs it draws from fonts 746, 336, 472 and 789.
- **Live**: the #207, #208 and #209 sessions (2026-12-19) on the supervisor's account, and the game's local save read in #222 and #223.
- **Coujak**: [fan Combo optimizer](https://github.com/Coujak/Idleon-Sushi-Combo-Optimizer) at `da9791dfec`, `src/board-geometry.mjs`. Not game-verified; used only where it adds a reading.
- Research write-ups (branches `research/sushi-*`): #206 `sushi-station-save-and-formulas.md`, #208 `sushi-tier-label-reading.md`, #209 `sushi-station-screens-209/`, #222 `sushi-shakers-222/`, #223 `sushi-top-tier-223/`, #245 `sushi-knowledge-245/`.

`Checked` values: `2.3.562` = ITB's version above; `2026-12-19` = the game build of that day (code read or live).

Tiers: the Save and every formula are **0-based** (`t = 0` is Tier 1, what Tier Vision shows as `1`). The game defines **64** Tiers (`MaxTier` = 63, so the Top Tier is Tier 64).

The Due list also reads `TimeAway.ShopRestock`, the seconds to the daily reset ([research.md](research.md#clocks)), for the Sushi Station's **Daily step** (`src/shared/sushi/due.ts`). The rule is the app's: the game has no daily task at the station, and nothing there is lost at the reset.

## `Sushi`

A JSON string holding an array of 8 arrays. Lengths seen: `[120, 120, 50, 15, 20, 100, 100, 100]`.

| Key                | Type / unit                | Meaning                                                                                                                                                             | How we know                                                                                                                 | Confidence | Checked    |
| ------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| `Sushi[0][i]`      | int, 120                   | Tier of the sushi at grid position `i` (row-major, `i = row*15 + col`, 8 rows x 15 columns), 0-based; `-1` empty                                                    | ITB live test                                                                                                               | verified   | 2.3.562    |
| `Sushi[1][i]`      | int, 120                   | Plate at position `i`: `-1` locked position (no Slot owned), `0` regular, `1` Hot, `2` Cold, `3` Milktoast                                                          | ITB names and `SushiSlot0..3` art; `-1` and "any 100 of 120 positions" seen live with MOVE in #209                          | verified   | 2026-12-19 |
| `Sushi[2][id]`     | int, 50                    | Level of upgrade `id`, `0..45` (see [Upgrades](#upgrades))                                                                                                          | ITB live test (costs of all 46)                                                                                             | verified   | 2.3.562    |
| `Sushi[2][46..49]` | int                        | **unknown** (no upgrade has these ids)                                                                                                                              | -                                                                                                                           | unknown    | -          |
| `Sushi[3][col]`    | int, 15                    | Fire under column `col`: `-1` none, `0` Charcoal, `1` Barium, `2` Copper, `3` Lithium, `4` Potassium                                                                | ITB `FIREPLACE_NAMES`; Potassium = 4 in the spark count                                                                     | game code  | 2.3.562    |
| `Sushi[4][0]`      | number, fuel               | Fuel. Can exceed the cap in the Save; the next draw clips it to the cap and (with Overtuned Fuel) moves the rest to `[4][1]`                                        | ITB live test; #222 live                                                                                                    | verified   | 2026-12-19 |
| `Sushi[4][1]`      | number, fuel               | Overtuned Fuel total                                                                                                                                                | ITB live test (its multi); #222 live (Shaker fuel landed here)                                                              | verified   | 2026-12-19 |
| `Sushi[4][2]`      | number                     | Sparks                                                                                                                                                              | ITB live test (its multi)                                                                                                   | verified   | 2.3.562    |
| `Sushi[4][3]`      | number, sometimes a string | Bucks                                                                                                                                                               | ITB live test                                                                                                               | verified   | 2.3.562    |
| `Sushi[4][4]`      | int, 0-based Tier          | Cook tier: the fuel bar shows Tier `Sushi[4][4] + 1`; a Cook writes index `Sushi[4][4] - 1` and the `"i"` lift raises it one (13 in the Save: bar 14, a T14 cooked) | #222 / #223 code read of the Cook path; #244 live                                                                           | verified   | 2026-12-19 |
| `Sushi[4][5]`      | int, uses                  | Salt Shaker uses left                                                                                                                                               | #222 code and live (11 to 10)                                                                                               | verified   | 2026-12-19 |
| `Sushi[4][6]`      | int, uses                  | Pepper Shaker uses left                                                                                                                                             | #222 code and live (12 to 11)                                                                                               | verified   | 2026-12-19 |
| `Sushi[4][7]`      | int, uses                  | Saffron Shaker uses left                                                                                                                                            | #222 code and live (free use, 13 stayed 13)                                                                                 | verified   | 2026-12-19 |
| `Sushi[4][8]`      | number, Combo score        | Best Combo ever                                                                                                                                                     | #222 live: a Salt moved it 449 to 692, the sum of the new Tiers; #244 pass 2: a held full-Board Burst moved it 692 to 13123 | verified   | 2026-12-19 |
| `Sushi[4][9..19]`  | number                     | **unknown**                                                                                                                                                         | -                                                                                                                           | unknown    | -          |
| `Sushi[5][t]`      | int, per Tier              | Discovery of Tier `t`: `-1` never made, `0` discovered, `1` Perfecto                                                                                                | ITB; #222 code (Pepper sets it) and live                                                                                    | verified   | 2026-12-19 |
| `Sushi[5][64..99]` | int                        | **unknown** (past the Top Tier)                                                                                                                                     | -                                                                                                                           | unknown    | -          |
| `Sushi[6][t]`      | number, EXP                | Knowledge EXP banked for Tier `t`. Each Creation of Tier `t` adds to it; the BONUS tab takes `KnowledgeXP_req(Sushi[7][t])` from it per level gained                | ITB; #245 code read of the Creation and BONUS-tab paths                                                                     | game code  | 2026-12-19 |
| `Sushi[6][64..99]` | number                     | **unknown** (past the Top Tier)                                                                                                                                     | -                                                                                                                           | unknown    | -          |
| `Sushi[7][t]`      | int, level                 | Knowledge level of Tier `t`; its bonus `KS(t)` is 0 while `Sushi[5][t] = -1`                                                                                        | ITB; #245 code read of `KnowledgeBonusSpecific`                                                                             | game code  | 2026-12-19 |
| `Sushi[7][64..99]` | int                        | **unknown** (past the Top Tier)                                                                                                                                     | -                                                                                                                           | unknown    | -          |

## Research level

The shop's gate is the Research skill, not a `Sushi` index. [research.md](research.md#characters) maps the per-character keys. `<char>` is the character's index; the Sample Save has 11 characters, `Lv0_0` to `Lv0_10`, each an array of 25.

| Key                             | Type / unit | Meaning                                    | How we know                                    | Confidence | Checked |
| ------------------------------- | ----------- | ------------------------------------------ | ---------------------------------------------- | ---------- | ------- |
| `Lv0_<char>[20]`                | int, level  | Research skill level of character `<char>` | ITB `parseMaps.ts` (skill index 20 = research) | game code  | 2.3.562 |
| `Lv0_<char>[0..19]`, `[21..24]` | int         | Other skill levels: not mapped by this doc | -                                              | unknown    | -       |

Whether the shop's gate uses the **active** character's Research level or the **max over all characters** is **unknown**; spec #227 plans for the active character. Settle it with a Save where another character's Research differs from the active one's (#209). The largest `PTimeAway_<char>` names the active character ([research.md](research.md#characters)), but the Sushi Station does not read it yet: `src/parsers/sushi-station.ts` keeps every character's level (`researchByCharacter`) and the Save-only pick (`researchGateFromSave`) takes the highest with that character named; on screen, the Upgrade Script reads the gate from the first "RESEARCH LV N REQUIRED" banner.

## Derived from the Save

- **Unique sushi** = the count of consecutive Tiers from `t = 0` with `Sushi[5][t] >= 0` (verified). Highest Tier ever (1-based) = Unique sushi.
- **Owned Slots** = `min(120, 10 + L0 + L14 + L15 + L16)` (upgrade levels; verified), the same as the count of `Sushi[1][i] >= 0` (verified live in #209: 100 = 10 + 50 + 20 + 12 + 8). `Sushi[1]` also says **where** they are.
- **Owned**: Combo Meter = `Sushi[2][39] >= 1`; Heat of the East Wind = `Sushi[2][29] >= 1` (the Cook Script also reads it for the Fill hold and the Cook tier below `c*`, ADR 0015); Movement Mittens = `Sushi[2][42] >= 1`; Tier Vision = `Sushi[2][43] >= 1`; Barium Firelighter = `Sushi[2][27] >= 1`.
- **Tier limit** of Heat of the East Wind = `max(0, uniqueSushi - 6)` (1-based display; ITB `getUpgradeDollar`; the chain starts only when the merged `t < uniqueSushi - 5`, #223 code).

## Upgrades

Each `sushiUpgrades[id]` row is `[name, maxLevel, costRate, perLevel, costMulti, description]`. The shop lists them in the order `research[32]`; **position** `p` in that order sets the base cost and the Research level, the id sets the effect.

**Unlock** (game `CanWeBuyUpg`): position `p` needs Research level `UpgLvREQ(p)` and the upgrade at position `p-1` at level >= 1. Max level 9999 is effectively unbounded. A locked row shows only a "RESEARCH LV N REQUIRED" banner (#209).

```
UpgLvREQ(p) = floor(1 + min(2,p) + min(4,p) + 3p - max(0,p-4) - max(0,p-8) + floor(p/6) + floor(p/17))
```

**Cost** of the next level (game `UpgCost`, verified on all 46):

```
max(0.1, costMulti || 1)
  * (5 + p + max(0, p-1)^2)
  * (1.5 + max(0, p-3)/16) ^ max(0, p-4)
  * 1.3 ^ max(0, p-20)
  / (1 + Q(36)/100)                          Wholesale Pricing
  * max(0.1, 1 - max(RoG(26), RoG(44))/100)  Sushi Service bonuses 26/44, once unique sushi > index
  / (1 + Knowledge[6]/100)
  / (1 + jellyBonus(18)/100)                 Menagerie
  * costRate ^ level
```

`Q(id) = perLevel * level * doubler`, the upgrade's quantity; `doubler` is 2 when a Doubler sits on it, else 1 (see [Doublers](#doublers)).

| Pos | Id  | Name                   | Max | Rate | Per lv | Research lv | Base cost | Effect                                               |
| --- | --- | ---------------------- | --- | ---- | ------ | ----------- | --------- | ---------------------------------------------------- |
| 0   | 41  | Hourly Wage Meter      | inf | 1.08 | 1      | 1           | 5         | Bucks/hr display; +Q% bucks                          |
| 1   | 8   | Fastburn Fuel I        | inf | 1.10 | 15     | 6           | 6         | +Q% fuel gen                                         |
| 2   | 44  | Sushi Service Bonuses  | 1   | 1.10 | 1      | 11          | 8         | each new sushi type gives a rest-of-game bonus       |
| 3   | 1   | Fuel Capacity I        | inf | 1.08 | 50     | 15          | 12        | +Q% fuel cap                                         |
| 4   | 30  | Customer Surcharge I   | inf | 1.14 | 2      | 19          | 18        | +Q% bucks                                            |
| 5   | 9   | Fastburn Fuel II       | inf | 1.12 | 100    | 21          | 42.3      | +Q% fuel gen, x(1+L/100)                             |
| 6   | 0   | Sushi Slot             | 50  | 3.50 | 1      | 24          | 103       | +1 regular Slot                                      |
| 7   | 6   | Superior Sushi Skillz  | 45  | 3.80 | 1      | 26          | 51.5      | pick the Cook tier, up to Tier Q+1                   |
| 8   | 2   | Fuel Capacity II       | inf | 1.10 | 200    | 28          | 669       | +Q% fuel cap, x(1+L/100)                             |
| 9   | 43  | Sushi Tier Vision      | inf | 1.20 | 2      | 29          | 1.81e3    | Tier number toggle; +Q% bucks                        |
| 10  | 17  | Salt Shaker            | 1   | 1.10 | 1      | 30          | 1.02e4    | Salt button                                          |
| 11  | 31  | Customer Surcharge II  | inf | 1.16 | 3      | 31          | 1.49e4    | +Q% bucks                                            |
| 12  | 39  | Combo Meter            | 1   | 1.10 | 1      | 33          | 4.52e4    | Combo score; perma bucks multi from best Combo       |
| 13  | 14  | Hot Slot               | 20  | 20.0 | 1      | 34          | 1.43e5    | +1 Hot Plate Slot                                    |
| 14  | 42  | Movement Mittens       | 1   | 1.10 | 1      | 35          | 1.42e5    | MOVE button: drag Slots instead of sushi             |
| 15  | 13  | Seared Knowledge       | 1   | 1.10 | 1      | 36          | 2.42e6    | +1 Knowledge EXP to a sushi type when one is created |
| 16  | 23  | Charcoal Fireplace     | 15  | 40.0 | 1      | 37          | 5.75e6    | +1 Fire (Charcoal)                                   |
| 17  | 35  | Quickpay Fee           | 120 | 2.00 | 1      | 39          | 2.13e7    | created sushi pays Q minutes of its bucks            |
| 18  | 10  | Fastburn Fuel III      | inf | 1.14 | 750    | 41          | 8.15e7    | as II                                                |
| 19  | 3   | Fuel Capacity III      | inf | 1.12 | 1500   | 42          | 3.24e8    | as II                                                |
| 20  | 20  | Shake N' Bake          | 10  | 100  | 1      | 43          | 1.33e9    | a Shaker use gives 1 h of fuel (Q% chance of 10 h)   |
| 21  | 32  | Customer Surcharge III | inf | 1.17 | 5      | 44          | 7.39e9    | +Q% bucks                                            |
| 22  | 7   | Quality Freshness      | 25  | 6.50 | 1      | 45          | 4.23e10   | Q% chance a Cook makes Tier+1                        |
| 23  | 18  | Pepper Shaker          | 1   | 1.10 | 1      | 46          | 7.51e11   | Pepper button                                        |
| 24  | 16  | Milktoast Slot         | 12  | 70.0 | 1      | 48          | 1.53e12   | +1 Milktoast Plate Slot                              |
| 25  | 27  | Barium Firelighter     | 1   | 1.10 | 1      | 49          | 1.93e13   | Fires can be green                                   |
| 26  | 29  | Heat of the East Wind  | 1   | 1.10 | 1      | 50          | 6.25e13   | Wind chain, Tier limit above                         |
| 27  | 11  | Fastburn Fuel IV       | inf | 1.16 | 5000   | 51          | 4.18e14   | as II                                                |
| 28  | 36  | Wholesale Pricing      | inf | 1.15 | 1      | 52          | 2.88e15   | upgrades cost /(1+Q/100)                             |
| 29  | 21  | Bottomless Shakers     | 20  | 12.0 | 1      | 53          | 2.04e16   | free Shaker use chance (see Shakers)                 |
| 30  | 4   | Fuel Capacity IV       | inf | 1.13 | 10000  | 55          | 1.49e17   | as II                                                |
| 31  | 37  | 2nd Degree Searing     | inf | 1.35 | 1      | 56          | 1.11e18   | created sushi give 1+Q/10 EXP                        |
| 32  | 24  | Copper Firelighter     | 1   | 1.10 | 1      | 57          | 2.56e19   | Fires can be blue                                    |
| 33  | 19  | Saffron Shaker         | 1   | 1.10 | 1      | 58          | 2.69e20   | Saffron button                                       |
| 34  | 15  | Cold Slot              | 8   | 150  | 1      | 60          | 5.43e20   | +1 Cold Plate Slot                                   |
| 35  | 12  | Fastburn Fuel V        | inf | 1.17 | 25000  | 61          | 4.50e21   | as II                                                |
| 36  | 22  | Sasaphrax Saffron      | 23  | 11.0 | 1      | 63          | 3.82e22   | Saffron gives Q+1 hours                              |
| 37  | 33  | Customer Surcharge IV  | inf | 1.19 | 10     | 64          | 3.32e23   | +Q% bucks                                            |
| 38  | 28  | Overtuned Fuel         | 1   | 1.10 | 1      | 65          | 2.95e24   | fuel made at cap becomes Overtuned                   |
| 39  | 26  | Lithium Firelighter    | 1   | 1.10 | 1      | 66          | 1.07e26   | Fires can be pink                                    |
| 40  | 5   | Fuel Capacity V        | inf | 1.15 | 50000  | 67          | 2.50e26   | as II                                                |
| 41  | 25  | Potassium Firelighter  | 1   | 1.10 | 1      | 68          | 1.19e28   | Fires can be purple                                  |
| 42  | 40  | No Tax on Tips         | inf | 1.20 | 2      | 70          | 2.31e28   | bucks x(1+Q/100)                                     |
| 43  | 38  | 3rd Degree Searing     | inf | 1.15 | 1      | 71          | 2.29e29   | +Q% Knowledge EXP                                    |
| 44  | 34  | Customer Surcharge V   | inf | 1.20 | 20     | 72          | 2.32e30   | +Q% bucks                                            |
| 45  | 45  | Rift Guy's Upgrade     | 0   | -    | -      | 73          | -         | not for sale                                         |

Base cost = the cost at level 0 before discounts. "as II" = the same `+Q%`, `x(1+L/100)` pair; ids 2-5 and 9-12 carry that extra multiplier (`gameTables.sushiJoinedIds`). Buying one level is one click on the row's UPGRADE button, with no confirm; `Lv` changes in the next Frame (#209).

## Doublers

From #377: game code of 2026-12-22 unless a line says otherwise. **Nothing here is checked live**: no Save seen so far owns a Doubler.

| Key                | Type / unit       | Meaning                                                                                                                          | How we know                                                   | Confidence | Checked    |
| ------------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------- | ---------- |
| `Spelunk[52]`      | int[], any length | The upgrade ids (`Sushi[2]` ids, not shop positions) that hold a Doubler, in the order placed. `[]` with none                    | The click pushes the id, `UpgradeQTY` looks it up; ITB agrees | game code  | 2026-12-22 |
| `Menagerie[3][10]` | int, level        | Level of the Menagerie boost "+{ Sushi Station Upgrade Doublers": 1 Doubler a level (`Research[58][10]` = 1)                     | `MenagerieStuff("BoostQTY", 10)`; ITB agrees                  | game code  | 2026-12-22 |
| `Menagerie[0][2]`  | int, rank         | Menagerie rank (ITB's name). It opens the boost rows: `min(6, r) + floor(max(0, r - 6) / 2)` of them, so row 10 opens at rank 16 | `MenagerieStuff("UpgUnlocked", 2)`                            | game code  | 2026-12-22 |

- **Owned** (`SushiDoublersOwned`) = `Menagerie[3][10] + 3 * bundle ban_l + companion 149`. The bundle counts when `BundlesReceived.ban_l == 1`. Companion 149 (Ancientfish, `w7b9`) gives 1, or 2 when it is a level 2 companion (the fifth field of its `companion.l` entry is 1); the player can also turn its bonus on without owning it, by a pet bonus token, which lists the id in the comma list `OptLacc[606]` and gives 1. `BundlesReceived`, `companion.l` and `OptLacc` stay unmapped in the key index, so the Sample Save carries no purchases.
- **Available** (`SushiDoublersLEFT`) = owned - length of `Spelunk[52]`. It can go below 0 if a companion is given away; the Doublers placed keep working, since `UpgradeQTY` reads only the list.
- **Cost of the boost** in Lumi at level `L` = `3L + L^1.5 + (5 + 10^1.5) * 1.875^10 * 35^L`: 19,668 for the first, about 688,000 for the second, 35 times more each.
- **Which upgrades take one**: the 25 ids of `Research[60]`: 1-5, 8-12, 20-22, 30-38, 40, 41, 43.
- **Doubler mode** (`_GenINFO[244]`, not saved): a toggle on the UPGRADE tab, drawn and clickable only when **owned** is 1 or more, even with none available. Opening the station always sets it off. Changing tab does not touch it, nor does placing the last Doubler. While it is on no click buys a level, and an UPGRADE click with none available does nothing.
- **Placing**: with the mode on, a mouse-up on a row's UPGRADE button at once pushes that row's id on `Spelunk[52]`. There is **no confirm**. It is refused, with no message, when none is available, when the Research level is too low for the row, or when the id already holds one. **Level 0 is not refused**: the Doubler sits there and gains nothing until a level is bought.
- **The eligible list does not protect every row** (a slip in the game's condition): the id is checked against the list only when the row above is at level 1 or more. When the row above is at level 0, so this row says "LOCKED, Buy the previous upgrade first" and draws no button, a click where its button would be places a Doubler on it whatever its id is, a one-level unlock or a Slot included.
- **A placement is permanent**: nothing in the game code takes an id out of `Spelunk[52]`. The list is used in six places: the count, `UpgradeQTY`, the row's name, the row's button and the click's check and push. A second click on a doubled row does nothing. No reset, item or menu names Sushi Doublers (the Lamp resets Summoning's). Whether a later game version adds one is unknown.
- **Effect**: `UpgradeQTY = 2 * perLevel * level`, at every level, for every formula that reads `Q(id)`, and the row's text shows the doubled number. The `x(1 + L/100)` of ids 2-5 and 9-12 reads the level itself (`Sushi[2]`), so it is **not** doubled. A Doubler does not change a level, its own row's cost, or a max level. Nor does it add a Slot: no code asks `UpgradeQTY` for the Slot upgrades (0, 14, 15, 16).
  - The app (#384): `parseSushiStation` reads `Spelunk[52]` into `doubledUpgrades`, and `upgradeQTY` counts a listed id twice, whatever the id. The Doublers owned (#383) are read into `doublersOwned` from the three sources above, a missing or malformed key as 0; the app never shows fewer than 0 available. The rank (`Menagerie[0][2]`) is not read.
  - Shake N' Bake (20): twice the chance of 10 h. Bottomless Shakers (21): twice its part of the free-use chance, still capped at 60 %. Sasaphrax Saffron (22): `round(1 + 2L)` hours, and the bucks at each tier-up above under [Bucks](#bucks). Quickpay Fee (35): nothing, as the game never reads it.
- **On screen** (positions and glyphs from the draw code, not yet seen on a Frame; #380 captures them):
  - The toggle panel is drawn at `(23, 1)`, 139 x 31, and says "SPEND" beside a switch: a **red** pill at x 103 when off, a **green** pill at x 122 when on, both 16 x 11 at y 14. It takes clicks at x 81-157, y 5-39.
  - The number available stands in the panel at `(39, 6)`, after a golden ticket.
  - With the mode on every row's button says **DOUBLE** instead of UPGRADE, in the same place: yellow when it can be placed, darker while pressed, grey when the row holds one or none is available, grey with red letters when the id takes none. The yellow face does not look at the level.
  - A doubled row's **name** is drawn in yellow instead of white, mode on or off (font 789 instead of 472).
- **The supervisor's account** (the Saves of 2026-12-22 that ended soaks 10, 11 and 12): **0 owned, 0 placed, 0 available**. `Menagerie[3][10]` is 0, `ban_l` is not received and companion 149 is in neither `companion.l` nor `OptLacc[606]`. The rank is 11, so the boost's row is not open yet.

## Cooking

- **Max Cook tier** (game `MaxCookTier`, verified) = `round(Q(6))`, 0-based. Shown as Tier `level + 1`; without the upgrade the Cook tier is Tier 1.
- **Fuel per Cook** (game `FuelCost`, not live-checked) of 0-based Cook tier `t` = `10 * 1.83^t - t^2`, except `t = 5` costs exactly **176**.
- **Cook result** (#222 code): Tier index `Sushi[4][4] - 1`, plus `floor(BonusCookTierPCT/100 + random)`, then the `"i"` lift. So the result is Tier `Sushi[4][4]`, one more with chance `BonusCookTierPCT %`, and two more only above 100 %. Copper can add one on a blue column.
- `BonusCookTierPCT` (game code, verified) = `Q(7) + Knowledge[2]` percent. #208 measured 25 of 47 Cooks one Tier up.
- **The Cook click** (game code, `N.js` of 2026-12-20, `_event_SushiandRG` and `_customEvent_sushistuff2` "A"): a click inside x 909-956, y 152-195 in game coordinates Cooks one sushi into the first empty Slot in row-major order, if the fuel covers its cost. It has **no cooldown**. It does not touch `_GenINFO[157]`, so it **leaves a running Wind chain running** (only the pick-up of a drag clears it), and it zeroes the Combo and its timer. The same action is in `_customEvent_HoldDownLol`, which the game repeats while the mouse is held; what starts that repeat on the Cook button was not traced (`unknown`), but it does repeat there, see below.
- **How fast the Cook Script Cooks** (#361, soak 12): **0.08 s a Cook**, 11-13 Cooks in 0.5-1.1 s in the 14 rounds right after a Burst, where the bank pays for them all. The 0.75-0.9 s of #329 and ADR 0050 was a fill's average, and a fill waits on fuel.
- **Holding the Cook button** (#829, one live try on 2026-12-30): one hold of 3000 ms made about 45 Cooks of Tier 34, about **15 a second**: the fuel went from 508B to 142B at 8.39B a Cook, the Board from 37 to about 83 sushi. Single presses, each read, made 49 Cooks in 10.4 s that day, about 4.7 a second. That the rate is the game's own repeat, and that it is the same for a shorter hold, another Cook tier or a slower PC, is a `guess`. Each fill the Cook Script presses once and reads the Tier (with the Cook bonus owned, the fuel bar's Tier too), then holds for as many Cooks as the Slots and the fuel take, 3 s at most, and reads the Board after each hold (`COOK_HOLD_*` in `cook.ts`). How long after the hold its last sushi shows was not measured: it waits 200 ms, a `guess`; when the fuel line shows more Cooks than the Board, it waits up to 1.5 s more for them, and any later one is counted by the next read.
- **Perfecto odds** for Tier `t` = `0.6 * 0.81^t / (1 + t/8) * (1 + Knowledge[10]/100)` (game code).

## Merging and the Top Tier

- **Game time** (game code, 2026-12-20): the engine runs fixed steps of `STEP_SIZE` = 10 ms (100 a second), catching up on the time since the last frame but at most 200 ms a frame; the window draws at up to 65 frames a second. The station's logic (`_event_Sushi`) runs once a step, so step counts below convert to wall time at 10 ms each while the game keeps up.
- **Wind chain** (game code): the Merge's own `"i"` (not a Wind lift's, a Cook's or Salt's: those set the `_GenINFO[158]` flag first) queues the chain at once, when Wind is owned and the merged 0-based Tier `< uniqueSushi - 5`: walking right from the target in row-major order, each position whose sushi is lower than the one before it (as they were at the Merge), not empty, on an owned Slot, **at most 25** (`25 > e` in the loop). Every queued chain is a list in `_GenINFO[157]`.
- **Where the chain walks** (game code, map #205's checklist): only to the right of the Merge target, by flat index `p + 1, p + 2, ...` (`i = row*15 + col`). So it **wraps** from a row's last Slot (c14) into the next row's first (c0), and across the wrap it compares r(n+1)c0 with r(n)c14. Sushi left of the target in its own row is never lifted; sushi left of it one row down can be. It never wraps from the last row back to the first: past position 119 the game reads a missing entry as 0, so on an account whose r7c14 is owned a chain reaching it may queue a phantom position 120 beyond the Board (`guess` what that does; harmless to the Board). A locked Slot (`Sushi[1] = -1`) ends the chain, it is not skipped; so does an empty one. Live: run `d863bc33` saw one wrap, r5c14 T38 to r6c0 T28.
- **Lift timing** (game code): while the SUSHI tab is open (`_GenINFO[142] == 0`), a counter (`_GenINFO[159]`) runs down every step and resets to 7 below 0, so every **8 steps = 80 ms** each queued chain lifts its first position through `"i"`, if that sushi is still lower than the one to its left and not empty, and drops it from its list. So the lifts land **one after another, left to right, 80 ms apart**; the first lands **10-80 ms** after the Merge (the counter's phase), the last of `n` at most `80 n` ms after it. Two chains queued by two Merges lift side by side. With another tab open the chains wait.
- **The next drag cuts a running chain** (game code): the mouse-down that picks up a Board sushi (or, with MOVE on, an empty Slot) sets `_GenINFO[157] = []`, dropping every queued lift. This is why #244 pass 2 (no chain wait yet) read the tail of long chains one Tier short. A chain whose first position fails the check (its left neighbour changed, or it was emptied) stays queued and is tried again every pass until the next pick-up (game code; whether that ever happens in a Burst: **unknown**).
- **Sprite pop-in** (game code): each `"i"` replaces the sushi's sprite with a new one at 15% size that grows to 100% over 1.7 s with the engine's `elasticOut` (`1 + 2^(-10x) sin(2π(3.333x - 0.25))`): it overshoots to about 130% at 0.26 s and stays within 5% of its size from **0.70 s** on, within 10% from 0.53 s (computed from that curve). A Board read of a just-lifted Slot can lag its lift by that much (`guess` that the reader needs it within 5-10%; #259 waits out the animation around a Slot acted on).
- **Combo window** (game code): every `"i"` with the Combo Meter owned adds the new 1-based Tier to the running Combo `_GenINFO[210]` if the Combo timer `_GenINFO[211]` is above 0, else starts a new Combo at that Tier; then it sets the timer to **180**. Each step takes 0.3 off the timer, so the window is **600 steps = 6.0 s** after the last Tier-up. **Every Tier-up refills it**: a Merge and each Wind lift (a Cook and Salt then zero it, below). A new best goes to `Sushi[4][8]` at once. #244 pass 1 measured about 5.6 s.
- **A Cook ends the Combo** (game code): after its `"i"`, the Cook handler sets the Combo and the timer to 0. **Salt** does the same before and after its lifts, so Salt is one Combo of its own and leaves no window for the next Merge.
- **Salt timing** (game code): Salt rolls and lifts every occupied position in one loop, so **all its lifts land in the same step**; none starts a Wind chain.
- **The planner's model** (`src/shared/sushi/planner.ts`): `LIFT_MS` = 80 (code) and `CHAIN_BASE_MS` = 150 ms (**guess**: room for the posted mouse-up to reach the game's next step), so the **chain wait** after a Merge with `n` predicted lifts is `150 + 80 n` ms, at least the `80 n` the code allows; nothing is sent before it is out unless a read already shows the whole Prediction. `COMBO_WINDOW_MS` = 6000 (code). The window is counted from the chain's last lift, no earlier than `80 (n - 1)` ms after the drag, so a chain wait charges the next Merge only `150 + 80` ms whatever its length (`msSinceRefillAfterWait`); the Script moves its own window start to the last lift the read shows. Salt waits `SALT_SETTLE_MS` = 850 ms (0.70 s pop-in plus the base) whatever its lift count. Each Merge's `Wind chain —` line and the `Salt —` line log the wait, when it ended and the lifts seen then.
- **Measured live** (#244 pass 3, run `d863bc33`, 2026-12-20, with the code's timings): 39 Merges of a full-Board Burst, 159 Wind lifts, chains of 1-8 lifts. Every chain read whole and as predicted, none short; 38 of 39 chain waits ended early, when a read showed the whole Prediction, at 28 ms for 1 lift, 123-192 ms for 2, 252-258 for 3, 255-397 for 4, 387-477 for 5, 447-479 for 6, 530-586 for 7 and 600-656 for 8: about 80 ms a lift, as the code says. 0 re-plans (pass 2, before the chain wait: about 40 in 51 s). Salt's 89 lifts read whole 1607 ms after the click (its 850 ms wait plus the read). No chain passed 8, so the 25-lift cap was not reached. One chain wrapped from the end of a row to the next (r5c14 to r6c0); the others stopped at a row's end because the next row's first sushi, the parked layout's highest, was not lower.
- Every tier-up (Merge result, Wind lift, Salt, Copper, Cook) goes through the `"i"` trigger: `Sushi[0][p] = min(63, Sushi[0][p] + 1)` (#223 code). No sushi passes Tier 64.
- Mouse-up with MOVE off on a Slot: equal Tiers merge (the dragged sushi becomes `-1`, the target lifts), else the two swap (a Move onto an empty Slot). A **Tier 64 + Tier 64** drag is a Merge that loses one sushi and scores 64 Combo points (#223 code). the Cook Script never makes it.

## Fuel

- **Generation per hour** (verified): `50 * (1 + bundle bon_v) * (1 + (Q8+Q9+Q10+Q11+Q12)/100) * (1 + Charcoal/100) * (1 + Knowledge[4]/100) * (1 + KS(27)/100) * (1 + KS(36)/100) * (1 + KS(45)/100) * prod over 9..12 of (1 + L/100)`.
- **Charcoal** = sum over every occupied position above a Charcoal Fire of `(t + 1) * (1 + Knowledge[9]/100) * (1 + sparkMulti/100)`: +1 % fuel gen per 1-based Tier in the column.
- **Cap** (verified): `(200 + Knowledge[3]) * (1 + bon_v) * (1 + 9 * eventShop(66)) * (1 + (Q1+...+Q5)/100) * prod over 2..5 of (1 + L/100)`.
- **What a bigger cap costs** (#361, the soak 12 Save: Fuel Capacity I-V at Lv 977, 746, 525, 328 and 4, cap 4.475e10, about 2.4e36 bucks an hour; computed from the formulas above, not bought live): one level of Fuel Capacity V costs 1.15e25 bucks and adds 2.1 % cap. By the cheapest levels first, 2x the cap costs 2.0e28 bucks, 4x 5.9e31, 6x 2.1e34 (30 s of bucks), 8x 4.6e35 (12 min) and 12x 2.5e37 (10 h). Row 40 needs Research 67; the soak's gate was open to row 41.
- **Fuel lost at the cap** (#361): a held Cycle of soak 12 made 61 Cooks of Tier 34, about 2.8e11 fuel. The bench on the recorded Boards, fitted to those Cycles, generates about 6.4e11 a Cycle and loses 3.5e11 of it, with the fuel at the cap 53 % of the hour. With Overtuned Fuel owned that loss goes to `[4][1]`, 1.26e15 at soak 12's end, where a Cycle's worth adds under 0.01 % bucks.
- **On screen** (soak 6 Frames, 2026-12-21): the panel under the Cook cost shows "Fuel: 28.4B" and a flame, centred, glyph tops on row 210 of the 960x572 Frame, between x 812 and 897. Seen: three significant digits with the point ("43.7B", "15.6B") and "39B" with none. The cap showed 43.7B for a cap of 4.3645e10 in the Save, so the game rounds up or the cap is a little higher than the formula: `guess`. Units other than "B" were never seen; that a fuel under 1000 shows with no unit is a `guess`. The Cook Script reads it (ADR 0041). During full-Board Bursts the fuel sat at the cap on 16 of 27 Frames. A fuel of 100B or more is expected to show three digits and no point ("288B"): `guess`, from the three significant digits; Auto reads it on a Frame composed from those glyphs (#374).
- **`Sushi[4][0]` as a fuel count** (#293): the value is the fuel at the game's last cloud write, not at the time the Save is received. Taken as the fuel at receipt, it was 0.5 of a Cook above the screen at one Cycle start of soak 6.
- **Overtuned**: with Overtuned Fuel owned, fuel generated at the cap goes to `Sushi[4][1]`; its bucks multi is `5*log2(x/1e6) + 10*log10(x/1e6)` percent when `x > 1e6` (verified).

## Bucks

- **Per sushi per hour** = `perTier(t) * Plate * Fire * CurrencyMulti` (verified as a board total).
- `perTier(t)`: `t < 10` → `[1, 3, 8, 20, 50, 115, 250, 560, 1220, 2650][t]`; `t < 16` → `(2.46 - t/100)^t + 5t + t^2`; else `2.31^t`.
- **CurrencyMulti** (verified): the product of arcade, ore muncher, event shop, **ComboMulti**, `1.1^uniqueSushi`, bundles, `(1 + (Q30..Q34 + 100*superbit67)/100)`, `(1 + Knowledge[0]/100)`, research grid 189, `(1 + Q40/100)`, minehead (max 1.25x), `(1 + (Q41 + Q43)/100)`, Overtuned, atom 14, button 2, artifact 39 (ITB `currencyMulti`). Those inputs come from other Save keys (`ArcadeUpg`, `Atoms`, `BundlesReceived`, `Gaming`, `OptLacc`, `Research`, `Sailing`, `WeeklyBoss`, the `companion` document), which this doc does not map; their JSDoc in `src/types/raw-json.ts` says what is read.
- **ComboMulti** (#222 code) = `1 + min(10, best^0.3) + 90 * o/(20000 + o)` with `o = max(0, best - 1500)`, `best` = `Sushi[4][8]`. Tends to 101x. Verified live in #244 pass 2: the Combo Meter showed 8.11x at best 692 and 44.08x at best 13123, as the formula gives.
- **On screen** (#349, ADR 0047): the side panel shows the bucks owned over the Shakers (x 849-944, rows 91-110, white on green, right-aligned) in e-notation, "2.16e35". Trailing zeros are dropped ("9.3e34", "3e34", "1e35"), so the game shows three significant digits (`guess`: from those forms; whether it rounds or truncates is unknown). Only e-notation has been seen, at 1e34 and over; the form under that is unknown. The Save's `Sushi[4][3]` trails it by a cloud write, so the Upgrade Script reads the screen (glyphs in `resources/assets/ui/map/world-7/sushi-station/bucks-text`).
- **Quickpay Fee**: a created sushi pays `Q(35)` minutes of its own bucks at once (text). The game never reads `Q(35)` but to draw the row's text, so by the code the upgrade pays nothing (#377). What is paid at each tier-up is `NewSushiInstaMoney` = `round(Q(22) / 60)` **hours** of the new sushi's own bucks (`CurrencyPerSlot`, an hourly rate), with `Q(22)` Sasaphrax Saffron (#222, #377 code; looks like a game-side slip). Sasaphrax stops at Lv 23, so this is `round(23/60) = 0` for everyone without a Doubler on it; with one, from Lv 15 up `Q(22) >= 30` and it is **1**: every tier-up (Merge, Wind lift, Salt lift, Cook) would pay a whole hour of that sushi's bucks. Game code only, not seen live.

## Plates

`slotEffectBase = 1 + Knowledge[8]/100`.

| `Sushi[1]` | Plate           | Colour (#209)     | Effect                                                                                             | Confidence |
| ---------- | --------------- | ----------------- | -------------------------------------------------------------------------------------------------- | ---------- |
| `-1`       | locked position | panel background  | none                                                                                               | verified   |
| `0`        | regular         | dark green square | none                                                                                               | verified   |
| `1`        | Hot             | dark red          | bucks x`(1 + 0.5 * slotEffectBase)` (1.5x at base)                                                 | verified   |
| `2`        | Cold            | blue              | `+0.2 * slotEffectBase` Knowledge EXP/day to every sushi type of a lower Tier than the sushi on it | game code  |
| `3`        | Milktoast       | brown-gold        | `+1 * slotEffectBase` Knowledge EXP/day to the sushi type on it                                    | game code  |

## Fires

`fireEffectBase = (1 + Knowledge[9]/100) * (1 + sparkMulti/100)`, `sparkMulti = 0.2*log2(sparks) + log10(sparks)` percent (verified).

| `Sushi[3]` | Fire      | Colour | Effect                                                                                                   | Confidence |
| ---------- | --------- | ------ | -------------------------------------------------------------------------------------------------------- | ---------- |
| `-1`       | none      | -      | unlit column                                                                                             | game code  |
| `0`        | Charcoal  | orange | +1 % fuel gen per 1-based Tier in the column, x fireEffectBase                                           | verified   |
| `1`        | Barium    | green  | bucks x`(1 + 1.5 * fireEffectBase)` (2.5x at base)                                                       | verified   |
| `2`        | Copper    | blue   | `20 * fireEffectBase` % chance that a lift in the column adds one more Tier                              | game code  |
| `3`        | Lithium   | pink   | Knowledge EXP x`(1 + 1 * fireEffectBase)` (2x at base)                                                   | game code  |
| `4`        | Potassium | purple | no effect of its own (`FireplaceEffect(4)` is 0); +1 Spark a second, which raises fireEffectBase (below) | game code  |

- **Sparks** (`N.js` of 2026-12-20, `_customEvent_ResearchStuffs`): every Research tick, for each column with `Sushi[3][c] == 4`, `Sushi[4][2] += Research[7][3]`, the seconds since the last tick (offline time at the AFK rate). So each purple Fire adds 1 Spark a second; the game never subtracts Sparks. With no Sparks, one purple Fire for 24 h gives 86,400 Sparks: sparkMulti 8.2 %, green's bucks x2.5 to x2.62. Auto values them over the Bonus horizon (ADR 0022).
- The Save's `Sushi[3]` trails the Fires on screen by minutes (#348, #244 soak 7): Cycle 1 set 12 Fires from purple to orange, and Cycle 2, 2.5 min later, still read a Save from before Cycle 1's Cooks, purple Fires included; Cycle 3 read them orange. The Cook Script reads the Fires from the screen for anything that changes with them in the Cycle it runs (the Cook tier pick, ADR 0045; the fuel clock and the park already did).
- Clicking a Fire cycles its type by a count, not a set (game code): a click sets `type + 1` if `type < FireTypesUnlocked`, else `0`, with `FireTypesUnlocked = min(1,Q24) + min(1,Q25) + min(1,Q26) + min(1,Q27)`. The shop gates those rows in order (Barium, Copper, Lithium, Potassium), so the owned types are `0..count`: with Potassium, orange, green, blue, pink, purple, orange. Seen live in #208 without Potassium: green, blue, pink, orange, green. Pink = Lithium is **inferred** from the colour names.
- On screen each Fire sits at `(49 + 47c, 465)` (#209). Its flame's bright, saturated pixels (S and V >= 150, OpenCV H 0-179) tell the type: orange H 14-21, green H 74, blue H 99-106, pink H 169 (measured on the #208 and #209 Frames), purple H 134 (measured live in #244 on 2026-12-20, inside the band H 130-155). A click shows on the flame 150-250 ms later (measured live in #244): a read at about 190 ms still saw the old type, so `setFires` reads a clicked Fire again until it shows the next type, up to 8 reads 100 ms apart. `src/bun/scripts/world7/sushi-station/fires.ts` reads them; the click order is taken as the owned types in `Sushi[3]` code order (inferred from the one live cycle).
- While a daily gift waits, the game draws a "Your daily gift is ready! CLAIM" banner at about `(5-235, 482-506)`, under the Fires of columns 1-5 (#244 live pass 2, 2026-12-20). Its CLAIM button takes clicks well above where it is drawn: a click on column 4's Fire at `(190, 465)` opened the gift panel over the station, while columns 2 and 3 at `(96, 465)` and `(143, 465)` did not. Every Construction mode keeps off it too (`src/bun/scripts/_shared/gift-bar.ts`, #599). It reads the banner from four pixels (the button's orange, H 17-23, and the banner's pink, H 157-162) and leaves the Fires of columns 4 and 5 alone while it shows.
- Which column a new Charcoal Fireplace lights: **unknown**.

## Movement Mittens (MOVE)

Live in #209: with MOVE on, an **empty** Slot can be dragged onto another empty Slot (the two swap) or onto a locked position (it moves there; the old position becomes locked). An occupied Slot does not move and the sushi never travels with its Slot. `Sushi[1]` records the new positions.

## Shakers

From #222 (code and live):

- Uses in `Sushi[4][5..7]`. A click needs 1 use or more; the "once per day" text is **not** enforced. The daily reset adds `1 + Grid_Bonus(188, 1)` to each unlocked Shaker, uncapped (game code, #222). Which of the game's clocks that reset runs on was not read: that it is the one `TimeAway.ShopRestock` counts down to ([research.md](research.md#clocks)) is a `guess`. Whether a long absence adds once per day missed was not read either; once per reset is a `guess`. Buying a Shaker adds 4 uses.
- **Free use** chance = `min(0.6, (Q(21) + Knowledge[5] + Grid_Bonus(188,0)) / 100)`.
- **Shake N' Bake**: each use adds one hour of fuel gen (10 h with chance `Q(20)` %), not capped on the spot.
- **Salt**: each occupied Slot lifts one Tier with `P = 0.5 ^ max(0, t - (min(uniqueSushi, 53) - 8))`, all in one engine step (2026-12-20 code); it is one Combo of its own (ends a running one and leaves no window), never starts a Wind chain, and updates `Sushi[4][8]`.
- **Pepper**: one Perfecto roll per occupied piece whose Tier is not yet Perfecto (`PerfectOdds(t)`), sets `Sushi[5][t] = 1`. Seen live (#244, 2026-12-20): one use on a full Board took the count from 12 to 11 and left every Tier label reading as before, from 34 ms to 4.5 s after the click. The Auto, gone since ADR 0119, used it on the held full Board right before its Burst, with Salt: a Fill-hold Cycle never ends on a full Board. `PerfectOdds(t)` is not read by the app: it takes any roll for a gain, and that one is worth a use is a `guess`.
- **Saffron**: bucks `+= round(1 + Q(22)) * CurrencyPerHour` (current board, best Combo multi). Verified live in #244 pass 2: Sasaphrax Saffron Lv 14 (`Sushi[2][22] = 14`), the game showing 1.53e34 bucks/hr; the Save written 5 s after one use held 2.31e35 bucks: 13-15 hours' worth (the bucks before the use were not read), against 15 by the formula. Soaks 7 and 8 (#349) saw the app's count after a use short of the screen: about half (soak 7, 8.14e36 shown) and 0.7 % (soak 8, 1.1e35 of 1.71e37). Auto rated the use on the Save's Board then; "current board" is the Board the game holds, so `guess`: soak 8's gap is the parked Board's higher rate. Soak 7's is unknown.

**What the Dashboard alerts and the Spice Script read** (ADR 0120, `src/shared/sushi/look.ts`, `shakerOnFilled`):

- Uses `Sushi[4][5..7]`, owned by `Sushi[2][17..19]` (Salt, Pepper, Saffron), the Board `Sushi[0]`, `[1]`, `[3]`, Perfectos `Sushi[5]`, fuel `Sushi[4][0]` with the cap and the generation of [Fuel](#fuel), and the Tier on the fuel bar `Sushi[4][4]`. The Script takes the uses, the Board, the fuel and the fuel bar from the screen.
- A use counts as a gain when: for Salt one lift or more is expected on the full Board; for Pepper the full Board holds a Tier that is no Perfecto; for both the Board is full or the fuel on hand pays for a Cook in every empty Slot, which the Spice Script then Cooks first, because Cook ends with few sushi on the Board and both act on every sushi there; for Saffron a sushi is on the Board. With Shake N' Bake (20) and without Overtuned Fuel it waits for room for 10 h of fuel, unless the cap never holds that or 7 uses are left. The 10 h, the 7 uses and the full Board are the app's rules, not the game's. The fuel made since the Save is not counted.
- What a Saffron pays, in its alert, is `round(1 + Q(22))` hours at the bucks per hour of the Save's Board.
- The Upgrade alert scores the shop as the Upgrade Script does, from `Sushi`, bucks `Sushi[4][3]` and the highest `Lv0_<char>[20]`, but takes the bucks from the Save, not the screen.
- No alert is raised while the active character cannot get to the World 7 town, by the keys of [world-map.md](world-map.md#keys).

## Knowledge

From #245 (game code, build of 2026-12-19). Read by `src/parsers/sushi-station-formulas.ts` and `src/shared/sushi/knowledge.ts`.

- Per Tier `t`: category `Research[33][t]` (59 entries; Tiers 60-64 are missing and fall to category 0, bucks), value per level `Research[35][category]`. `KS(t) = value * Sushi[7][t] * min(2, 1 + Sushi[5][t]) * (1 + t/30)` (game code). Perfecto doubles it; an undiscovered Tier gives 0.
- `Knowledge[c]` (`KnowledgeBonusTOT`) = sum of `KS(t)` over `t = 0..MaxTier` (63) of category `c` (game code).

| Cat | Text (`Research[34]`)                  | Value per level (`Research[35]`) | Read by                                                                            | Tiers (1-based)                | Confidence |
| --- | -------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------ | ---------- |
| 0   | +% more Bucks generated                | 20                               | CurrencyMulti: x`(1 + K0/100)`                                                     | 1, 4, 8, 12, 18, 25, 33, 60-64 | game code  |
| 1   | +% bonus Knowledge XP                  | 2                                | `KnowledgeXP_multi`: x`(1 + K1/100)`                                               | 2, 7, 13, 23, 31, 41           | game code  |
| 2   | +% chance for +1 Tier for cooked sushi | 0.1                              | `BonusCookTierPCT` = `Q(7) + K2`                                                   | 3, 5, 9, 15, 21, 27, 36, 45    | game code  |
| 3   | x higher Fuel Capacity                 | 10                               | Fuel cap: `(200 + K3) * ...`                                                       | 6, 11, 17, 20, 29, 40, 49, 55  | game code  |
| 4   | +% faster Fuel generation              | 3                                | Fuel gen: x`(1 + K4/100)`                                                          | 10, 16, 24, 34, 43             | game code  |
| 5   | +% chance for free shaker usage        | 0.05                             | Free Shaker (cap 60 %)                                                             | 14, 22, 30, 38, 47, 56, 59     | game code  |
| 6   | +% cheaper upgrades                    | 1                                | Upgrade cost: `/(1 + K6/100)`                                                      | 19, 26, 32, 39, 51             | game code  |
| 7   | x faster Fuel generation               | 2                                | Fuel gen: x`(1 + KS(t)/100)` for Tiers 28, 37 and 46 each; Tier 58's is never read | 28, 37, 46, 58                 | game code  |
| 8   | +% bigger effects from Slots           | 0.2                              | `slotEffectBase` (Hot, Cold, Milktoast)                                            | 35, 42, 48, 53, 57             | game code  |
| 9   | +% bigger effects from Fireplaces      | 0.2                              | `fireEffectBase`                                                                   | 44, 52                         | game code  |
| 10  | x higher chance to Perfecto all sushi  | 100                              | Perfecto odds: x`(1 + K10/100)`                                                    | 50, 54                         | game code  |

- **EXP to the next level** (`KnowledgeXP_req`, game code): `(3 + L + L^1.5) * 1.5^max(0, L-2)`, the same for every Tier.
- **Pending levels**: while the BONUS tab is open, every 10 frames each Tier with `Sushi[6][t] >= KnowledgeXP_req(Sushi[7][t])` loses that much EXP and gains one level (game code). With the tab closed EXP only piles up.
- **EXP per Creation** (game code): each Creation (a Cook, a Merge target, a Wind lift, a Salt lift) adds to its new Tier `(1 + Q(37)/10) * (1 + Q(38)/100) * (1 + Lithium) * (1 + K1/100)`, where `Lithium = fireEffectBase` (`FireplaceEffect(3)/100`) when the Fire under its column is Lithium, else 0. Nothing before Seared Knowledge (`Q(13) >= 1`). The Sample Save gives 98 EXP a Creation, 216 in a Lithium column. Live in #244 pass 2 (no Lithium Fire): every Creation of a 87-Merge Burst, and every Cook, added exactly 103.3 EXP to its Tier in the next Save (30 Tiers, counts 1 to 76); the Save's per-Tier EXP gains are the game's own Creation counts.
- **Plates, once a day** (#245 code read): a Cold Plate gives `0.2 * slotEffectBase * multi` to every Tier below its sushi, a Milktoast Plate `1 * slotEffectBase * multi` to its own, with `multi = (1 + Q(38)/100) * (1 + Lithium) * (1 + K1/100)`. No Seared Knowledge needed.
- Sushi Service ("rest of game") bonuses: Tier index `i` gives `research[37][i]` once Unique sushi > `i` (verified); texts in `research[36]`. Bonuses 26 and 44 cut upgrade costs.

## Still unknown

1. `Sushi[2][46..49]`, `Sushi[4][9..19]` and the Tier arrays past index 63.
2. Whether the Research gate uses the active character or the max over characters.
3. Which column a new Charcoal Fireplace lights.
4. The Fuel-per-Cook formula against the screen. (The cost line matches it to three digits: "Cost: 2.51B" for Tier 33 and "4.59B" for Tier 34.)
5. The fuel line's units below 1B and its rounding.
6. Everything about Doublers on the live game: no account seen owns one.
