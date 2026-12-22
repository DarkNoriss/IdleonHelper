# Research: what the Save and the companions hold, and the game's formulas

Research for wayfinder ticket #363 (map #362). Raw material for `docs/game-data/research.md`.

## Sources and versions

- **N.js**: the installed Steam game, `resources/app.asar` (file dated 2026-12-20), `distBuild/static/game/N.js`, read 2026-12-22. Functions are named where used; `ResearchStuff` is `_customBlock_ResearchStuff`.
- **ITB**: IdleonToolbox at `62db782f00`, `parsers/world-7/research.ts` and its live test (game 2.3.561). Every ITB formula used below was compared with N.js and agrees, except where noted.
- **Save**: the supervisor's Local save, read-only with the #224 prototype: five copies the game wrote 150 to 180 s apart on 2026-12-22, and companions from the app's stored copy.

Confidence: **verified** = the formula reproduces a number the running game wrote to its own save; **game code** = read in N.js; **guess**, **unknown** as stated. Nothing here was read from the screen: the app was not running, so no Probe could run.

## Short answer

1. The Save holds everything a plan needs. Companions are the one input from outside it.
2. A plan does **not** need the ~40 EXP sources one by one. It needs the total multiplier and its additive part. The total can be **measured** from two Saves (below).
3. Every character gets the same Research EXP, but only the one being played levels up. Levels, points, Lenses and unlocks all follow the **active** character's level.
4. The formulas for Insight per hour, EXP to level and the grid bonuses match the running game to all digits. The full EXP multiplier built from its sources is 5% low; the missing part is named under "Check".

## The Save: `Research`

A JSON string: an array of 21 arrays.

| Key | Type | Meaning | Confidence |
|---|---|---|---|
| `[0][i]` | int, 240 | Level of Grid square `i`; 20 wide, row-major from the top left | verified (bonuses) |
| `[1][i]` | int, 240 | Grid shape boosting square `i`, `-1` none | verified (bonuses) |
| `[2][o]` | int, 80 | `>= 1`: Observation `o` found. The list has 43 real Observations (0 to 42) | game code |
| `[3][o]` | number, 80 | Insight EXP towards the next level | verified |
| `[4][o]` | int, 80 | Insight level | game code |
| `[5][4k..4k+3]` | int, 320 | Lens slot `k` of 80: x, y, Observation (`-1` not placed), type (0 Magnifying Glass, 1 Optical Monocle, 2 Kaleidoscope). Only the first `MagnifiersOwned` slots count | verified (rates) |
| `[6][4s..4s+3]` | int, 80 | Grid shape `s`: x, y, angle in degrees, and a fourth value (0 here, **unknown**). The step is **4**, not 3. Only the first `ShapesOwned` count | game code |
| `[7][0]` | int | **unknown**, no use found | - |
| `[7][1]` | 0..100 | Opacity of the shapes on screen (a slider) | game code |
| `[7][2]` | int | Observation rolls left today | game code |
| `[7][3]` | number, s | Banked research time not paid yet | game code |
| `[7][4]` | int | Minehead opponents beaten | game code |
| `[7][5]` | number | Minehead currency | game code |
| `[7][6]` | number | Best Minehead hit | game code |
| `[7][7]` | int | How many Lens slots already have a type; new slots are typed when the screen opens | game code |
| `[7][8]` | int | Minehead games left today | game code |
| `[7][9]` | int | Jelly Operator bosses beaten | game code |
| `[7][10]` | int | Jelly operations left today | game code |
| `[7][11]` | number | Bloodcells | game code |
| `[7][12]`, `[13]`, `[14]` | number | Jelly Operator: best damage, chosen fever, best Bloodcell run | game code |
| `[7][15..19]` | int | **unknown**, 0 here | - |
| `[8]` | int, 50 | Minehead upgrade levels | game code |
| `[9][t]` | int, 12 | Stickers owned per type; type 1 raises Research EXP | game code |
| `[10]` | int, 36 | Farming, set to 0 per plot: meaning **unknown** | - |
| `[11]` | string[] | Rat King crowns, one entry each | game code |
| `[12]` | int, 40 | Glimbo trades per item | game code |
| `[13]` | int, 150 | Written with tournament data (`OptLacc[498]`, `[519]`): meaning **unknown** | - |
| `[14]` | int, 180 | Jelly Operator board, 18 wide, `-1` empty | game code |
| `[15]`, `[16]` | 10 each | Jelly cell EXP, level | game code |
| `[17]`, `[18]` | int | Jelly upgrade levels; board plots bought | game code |
| `[19]`, `[20]` | int | Ore Munchers: 2 values each (rank first); 5 upgrade levels each | game code |

## Other Save keys

| Key | Meaning | Confidence |
|---|---|---|
| `Lv0_<c>[20]` | Research level of character `c`. The game reads only the active character's | game code |
| `Exp0_<c>[20]` | Research EXP towards the next level. EXP is added to every character (`giveEXP(20)`) | verified: all 11 rose by the same amount |
| `ExpReq0_<c>[20]` | EXP the level needs, as last computed for that character | verified |
| `PTimeAway_<c>` | The largest one marks the active (last played) character | verified on this Save |
| `Lv0_<c>[14]` | Divinity level; King Doot counts only at 2 or more on the active character | game code |
| `OptLacc[499]`, `[500]` | Totals grid 150 and 151 add daily: Masterclass cost cut, Spelunking POW | game code |
| `OptLacc[501]` | 1 once today's boosted "All Quick" is used (grid 170) | game code |
| `OptLacc[512]` | Research tutorial step: 1 found an Observation, 2 placed a Lens, 3 bought a square. A square cannot be bought below 2 | game code |
| `OptLacc[514]` | Failed rolls in a row (Smart Eye); 0 after a success | game code |
| `OptLacc[311]` | Event shop purchases, one letter each | game code |

## Companions

| Id | Plain | Upgraded |
|---|---|---|
| 0 King Doot | +5 to all-grid % if square 173 is bought | same |
| 28 (`w7d1`) | +30% AFK rate | +40% |
| 52 (`w7b5`) | EXP x1.5 | x1.8 |
| 54 (`w7b6b`) | one more Grid shape from level 20 | also EXP x1.5 |
| 55 (`w7b11`) | +15 to all-grid % | +25 |
| 153 (`rift5`) | +10 points, +20% AFK, EXP x2, +1 Lens | +15 points, +30% AFK, x3, +1 Lens |
| 147, 27 | indirect: Button bonuses x1.5, Arcade bonuses x2 | x1.75, x2 (see below) |

**The companion document does tell an upgraded one.** Each entry of `companion.l` is `"id,?,?,?,level"`; the game takes field 4, the highest over all copies, and reads the upgraded bonus at level 1. For 27 the upgraded text says 2.5x, but `ArcadeBonus` tests the bonus for exactly 1, so what an upgraded 27 does to Arcade 63 is **unknown**. Ids in `OptLacc[606]` (Pet Bonus Tokens) count as owned too (#224).

The supervisor owns 0, 27 and 153, all plain, and not 28, 52, 54, 55 or 147.

`src/parsers/companions.ts` and `research-grid.ts` know neither the upgrade nor the Divinity condition for 0. The build ticket should fix both.

## Formulas

`L` is the active character's Research level, `o` an Observation index, `min1(x) = min(1, floor(x))`.

**Grid bonus** (verified through the rates below): `base * level * (1 + shapePct/100) * allGrid`, with `shapePct` = 25, 15, 50, 20, 20, 35, 25, 30, 35, 60 by shape and
`allGrid = 1 + (Comp55 + 5 (square 173 and King Doot) + clouds 71, 72, 76 + Sushi bonus 53)/100`. It is 1.06 on this account.

**Research EXP per hour** (game code; the live value is matched but for the 5% gap):

```
base(o)  = (4 + o/2 + floor(o/4)) * (1 + o^(1 + 0.4*o/15)/10) + o^1.5 + 1.5*o
kaleiB   = (30 + G52 + G72 + 6*Emporium46 + Jelly25)/100
kalei(o) = 1 + kaleiB * (Kaleidoscopes on the Observations left, right, above, below; 8 per row)
EXP/h    = multi * sum over o of glasses(o) * base(o) * (1 + G93*Insight(o)/100) * kalei(o)
```

**Insight EXP per hour** (**verified**, all digits): `3 * monocles(o) * (1 + (G91 + G92)/100) * (1 + 0.35*Emporium46) * (1 + Jelly7/100) * kalei(o)`. The EXP multiplier does not touch it.
**Insight EXP to level** (game code; ITB live-checked): `(2 + 0.7*o) * (1.75 + o/200)^lv * (1 + o^2/100) + lv`.

**Research EXP to level** (**verified**, exact at levels 60, 67, 68): `10*max(0, L-1) + 10*(1 + L^(1 + 0.04*L)/10) * 1.1^L * A^max(0, L-20)`, with server variable `A_ResXP = 1.01`. Read `ExpReq0_<c>[20]` for the current level; use the formula for later ones.

**Points earned**: `L + floor(L/10) * (1 + min1(L/60) + level of square 50) + 10*Comp153 + 5*Comp153up + Sushi 3 + Sushi 13 + min(10, Sailing[3][37]) + TaskZZ2[6][3] + Jelly 4 + Jelly 57 + 5*ban_k + Event 64 + Mastery 2 + Mastery 4`. Points left = earned - sum of `Research[0]`: every level of every square costs one point. The computed values here are 107 earned, 96 spent, 11 left; not yet seen on screen.

**Owned**
- Lenses, all types: `min(80, 1 + Kaleidoscopes + Monocles + Minehead 2, 12, 20 + Event 34 + Comp153 + Sushi 8 + min1(L/10) + min1(L/100) + min1(L/130) + min1(L/140))`; Monocles = level of 91; Kaleidoscopes = level of 72 + Event 33. (14 computed, 14 placed.)
- Lenses per Observation: 1, and one more at levels 40, 70, 120; at most 4.
- Grid shapes: one each at levels 20, 30, 50, 80, 110, plus ban_m, Event 36, Comp54 (from 20), Spelunking lore boss 7 (from 20); at most 10. Turning from level 90. (4 computed, 4 in use.)
- Rolls per day: `3 + level of 90 + 3*Event 35 + Sushi 2`. Highest roll `100 + level of 51 + Sushi 30 + Jelly 12 + Mastery 6`; lowest `1 + min(OptLacc[514] * level of 31, 25 * level of 31) + Mastery 1`. (9 computed, 9 in the Save.)
- Observations open: `min(43, 5*floor((L+10)/10) - floor(L/20) - floor(L/30) - floor(L/50))`. A Lens also needs the Observation's own level (`Occurrences[o][1]`).

**AFK rate**, at most 100%: `1 + Comp28 + Gambit 15 + Minehead 1, 10 + G71 + G111 + min(6, Sailing[3][36]) + min(10, card w7b11) + 20*Comp153 + 10*Comp153up + 2*GemItemsPurchased[45] + Sushi 4, 24` (game code). About 73% here, not measured. Time with the game open counts at 100%.

**Which squares can be bought**: the start squares (columns 9 and 10 of rows 5 to 7: 109, 110, 129, 130; 100 to 140 in the code), any square with a level, and any named square with a bought neighbour left, right, above or below. Buying needs a level under the square's maximum and a point left.

**Skill mastery** (`RiftSkillBonus,19`): needs `Rift[0] >= 15`. The rank comes from the **sum** of all characters' Research levels: 1 at 150, 2 at 200, 3 at 300, 4 at 400, 5 at 500, 6 at 750, 7 at 1000. Tier `t` is on when rank > `t`: 0 = +10% and 3 = +15% (in the sum), 5 = EXP x1.10, 1 = +1 lowest roll, 6 = highest roll, 2 and 4 = +1 point. The sum here is 608, rank 5.

## The EXP multiplier's sources

"Parsed" = something in `src/parsers` already reads that Save field for the same bonus.

**In one sum**, `1 + sum/100`:

| Source | Save | Parsed |
|---|---|---|
| Squares 31, 50, 51, 90, 110; 94 x total Insight; 112 x Observations found | `Research[0,1,2,4]` | grid reader yes, these squares no |
| Sticker 1 (raised by **square 68** x crowns, Event 37, a Gaming superbit) | `Research[9]`, `[11]` | no |
| Meal "ResearchXP" | `Meals` and the meal multipliers | no |
| Dancing Coral 4 | `Tower` | no |
| Crop depot 9 | `FarmCrop` | no |
| Zenith Market 8 | `Spelunk[45][8]` | no |
| Miniature Soul Apparatus 10 | worship totals | no |
| Slab 7 | `Cards1` | no |
| Lore bonus 7 | `Spelunk[13][2]` and the total Tome score, which is computed | no |
| Cards w7b1, w7b4, w7a11, w7b8 | `Cards0` | no |
| Prehistoric set | equipment, or `OptLacc[379..381]` | no |
| Spelunking shop 63 | `Spelunk[5]` | no |
| Pet arena 2, 8 | `Breeding`/pet arena wave (**guess**: read through a computed map) | no |
| Skill mastery 0, 3 | `Rift[0]`, `Lv0_*[20]` | no |
| Ore Muncher 1/3 | `Research[20]` | no |

**Each its own factor**: square 70; active character's gear `%_RESEARCH_EXP` (1 to 15x); sticker 1 instead of the sum once Menagerie unlock 22 is owned; mastery 5; Clam work 9 (`OptLacc[464]`); Nonstop Studies (`Dream[14]`, +3% each); Button 0 (`OptLacc[594]`, raised by **square 125** and Comp147; parsed for the Sushi Station); Arcade 63 (`ArcadeUpg[63]`; Arcade is parsed for other bonuses); Celestial skull 2 (`OptLacc[670]`); Killroy 5 (`OptLacc[469]`); companions 52, 153, 54; Sushi bonus 0 (`Sushi[5]`, parsed); Glunko 11 (`OptLacc[641]`); Fountain 2/16 (`Holes[31]`); Jelly 0, 23, 46, 54 (`Research[7][9]`); Menagerie boost 3 (`Menagerie[3][3]`); Royal Guardian outpost 1 (`RoyalG[3][2]`).

**Squares 68 and 125 also move Research EXP**, and IdleonToolbox's optimizer leaves both out. So the squares that matter to EXP are 31, 50, 51, 52, 68, 70, 72, 90, 93, 94, 110, 112 and 125, and square 173 raises all of them. For Insight: 52, 72, 91, 92. For the AFK rate: 71, 111.

## What a plan needs

- **Lens plan**: only ratios matter, and the multiplier cancels out. Needs `Research`, `L`, and the few inputs of `kaleiB` and `allGrid`.
- **Shape and buy plan**: the same, plus how large the sum is without the grid (`S`). Square 70 and 125 do not need it. An error of 5% in `S` changes the value of a sum square by about 5% of itself, for example 3.2% against 3.05% more EXP for a +50% shape on square 110.
- **EXP per hour and time to level**: the total multiplier, measured:
  `multi = (rise of Exp0[20] * 3600 / rise of CloudsaveTimer) / sum of the lens formula`.
  Valid between two Saves with the same layout, no level-up, and the game open throughout. The five copies gave the same rate to all digits.
- `S` cannot be measured from one layout. Either add up its sources, or take it from two layouts with different sum squares. This is an input to #370.

## Check against the running game

The five Local saves, level 68, layout unchanged:

| | Game | Formula |
|---|---|---|
| Insight per hour, Observation 6 | 58.248472 | 58.248472 |
| Insight per hour, Observation 10 | 19.129219 | 19.129219 |
| Research EXP per hour | 13,305,367 | 12,645,580 before mastery |

The formula side of the last row takes the grid part from this document and the other sources from one run of ITB's parser on the same Save, which picked the wrong (never played) character. The game is 1.0522 times higher. ITB's run gave 0 for skill mastery; by the game code it is +25 points of the sum. That leaves **61 points of the sum, or a factor of 1.037, unexplained**. Suspects, all **guesses**: the lore bonus 7 (ITB gave 0, the lore is owned), cards w7b4 and w7a11 (ITB counted 6 for all cards), and gear on the active character. The multiplier's structure is not in doubt from this, but its sources should not be added up in the build before the gap closes. Reading the Research screen's EXP per hour (#365) confirms the measured total.

## Read on the way, for other tickets

- **#364**: with the game open, a timer adds 1 s to `[7][3]` every second (on map 300: 0.1 s every 0.1 s) on any map, and pays it at once. So an open game collects by itself, at 100%. Only time away builds a bank: time x AFK rate, paid in one go at the first tick, with the layout saved then. Registering for the tournament with Event 46 adds 43,200 s; the item `Quest115` adds 7,200 s.
- **#364, #369**: idle characters keep the EXP but level only when played (`_event_LevelUps` runs on the active one). Playing the 10 idle characters once would lift the level sum from 608 to 673: not enough for rank 6.
- **#366**: open and not found: 26 Coralcave Coral (map 311, roll 100), 27 Unblinking Eye (map 163, roll 100), 28 Monster Decoy (map 315, roll 101). The highest roll is 105 and 9 rolls are left. `Occurrences[o]` is name, level, map, x, y, ?, roll, text.
- **#367**: buying square 90, 147 or 186 also gives today's extra roll or game at once.
