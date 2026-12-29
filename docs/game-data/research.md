# Research (World 7)

What the Save's `Research` key holds, the per-character keys behind it, what the companions add, and the game's formulas. Read by `src/parsers/research.ts`, `src/parsers/research-grid.ts`, `src/parsers/square-conditions.ts` and `src/parsers/chest.ts`; the formulas are `src/shared/research/rules.ts`, where the Lenses are on screen `src/shared/research/lens-moves.ts`, the rule for who owns a square `src/shared/research/shapes.ts` (the Grid shape plan and its moves build on it: `shape-plan.ts` and `shape-moves.ts` beside it) and the game's tables `src/shared/research/tables.ts`. `src/bun/local-save/local-save.ts` reads `UserInfo[0]`, `GetPlayersUsernames`, `CloudsaveTimer` and `MinimizeTime` from the Local save (#488). The **Dashboard alerts** (`src/shared/research/look.ts`, #791) read the same fields through the same parsers, and whether World 7 is open and an Observation can be reached from the fields in [world-map.md](world-map.md#keys). Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar`, `distBuild/static/game/N.js` (file dated 2026-12-20), read on 2026-12-22 for #363 and #364 and on 2026-12-23 for #402 (companions, `PTimeAway`), #455 (the active character and the list of names) and #403 (Stickers, Button, Jelly bonuses, the tables), and #404 (Grid shapes: `CustomLists.Research[0]`, `[1]` and step `f` of `_customEvent_ResearchStuffs`), and #411 (how the Research screen takes Lenses, `EmporiumBonus`), and on 2026-12-29 for #795 (who gets Research EXP and levels). Research is `_customBlock_ResearchStuff`.
- **ITB**: IdleonToolbox at commit `62db782f00`, `parsers/world-7/research.ts` and its live test (game 2.3.561). Its Research formulas agree with N.js.
- **Saves**: Local saves the running game wrote about 3 minutes apart on 2026-12-22 (#363, #364). `verified` here means that a number of the running game agrees: one it wrote to its Save, or one on its screen.
- **Live**: the Research screens (#365), the Observation panel and one roll (#366, #394), all on 2026-12-22.
- Research write-ups, on the branches `research/research-save-and-formulas`, `research-accrual`, `research-screens`, `research-observations` and `research-sparkles`.

The game also has its own data list called `Research` (`CustomLists.Research`), which [sushi-station.md](sushi-station.md) cites as `Research[33]` and the like. That is not the Save key.

## `Research`

A JSON string: an array of 21 arrays. Minehead, Stickers, the Jelly Operator and other minigames share it.

| Key             | Type / unit         | Meaning                                                                                                                                                   | How we know                                                            | Confidence | Checked    |
| --------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- | ---------- |
| `[0][i]`        | int, 240            | Level of **Grid square** `i`, 20 a row from the top left                                                                                                  | The rates on screen follow from it (#365)                              | verified   | 2026-12-22 |
| `[1][i]`        | int, 240            | Number of the **Grid shape** that boosts square `i`, `-1` none                                                                                            | As above; moving a shape changed the rate by its share                 | verified   | 2026-12-22 |
| `[2][o]`        | int, 80             | `>= 1`: **Observation** `o` is found. The game has 43 (0 to 42); the rest are spare                                                                       | The screen's count agrees: 26                                          | verified   | 2026-12-22 |
| `[3][o]`        | number, 80          | **Insight** EXP towards the next level                                                                                                                    | Its rise between two Saves matches the formula to all digits           | verified   | 2026-12-22 |
| `[4][o]`        | int, 80             | **Insight** level                                                                                                                                         | N.js; the rates on screen follow from it                               | verified   | 2026-12-22 |
| `[5][4k..4k+3]` | int, 80 x 4         | **Lens** slot `k`: x, y, Observation (`-1` beside all of them), kind (0 Magnifying Glass, 1 Optical Monocle, 2 Kaleidoscope). A payout reads all 80 slots | The rates on screen; Lenses moved live (#365)                          | verified   | 2026-12-22 |
| `[6][4s..4s+2]` | int, 20 x 4         | **Grid shape** `s`: x, y, angle in degrees                                                                                                                | The screen's "Located at (416,145) with a 0° rotation"                 | verified   | 2026-12-22 |
| `[6][4s+3]`     | int                 | **unknown**, 0 in every Save seen                                                                                                                         | No use found                                                           | unknown    | -          |
| `[7][0]`        | int                 | **unknown**                                                                                                                                               | No use found                                                           | unknown    | -          |
| `[7][1]`        | 0 to 100            | Opacity of the shapes on screen (a slider)                                                                                                                | N.js                                                                   | game code  | 2026-12-22 |
| `[7][2]`        | int                 | **Observation rolls** left today                                                                                                                          | The panel over the sparkles; one roll took 1 off (#394)                | verified   | 2026-12-22 |
| `[7][3]`        | number, s           | Research time earned and not paid yet. 0 while the game runs: it pays each second                                                                         | N.js; 0 in every live Save (#364)                                      | game code  | 2026-12-22 |
| `[7][4]`        | int                 | Minehead, **Opponents** beaten: [minehead.md](minehead.md#research)                                                                                       | -                                                                      | verified   | 2026-12-24 |
| `[7][5]`        | number              | Minehead, **Mine Currency**: [minehead.md](minehead.md#research)                                                                                          | -                                                                      | game code  | 2026-12-24 |
| `[7][6]`        | number              | Minehead, best **Hit**: [minehead.md](minehead.md#research)                                                                                               | -                                                                      | game code  | 2026-12-24 |
| `[7][7]`        | int                 | How many **Lens** slots have a kind. A new Lens gets one when the Research screen opens, so it is counted late                                            | N.js; 14, as many as the formula gives; 15 on 2026-12-26 and 28 (#757) | game code  | 2026-12-28 |
| `[7][8]`        | int                 | Minehead, **daily tries** left: [minehead.md](minehead.md#research)                                                                                       | -                                                                      | game code  | 2026-12-24 |
| `[7][9]`        | int                 | Jelly Operator bosses beaten                                                                                                                              | N.js                                                                   | game code  | 2026-12-22 |
| `[7][10]`       | int                 | Jelly operations left today                                                                                                                               | N.js                                                                   | game code  | 2026-12-22 |
| `[7][11]`       | number              | Jelly Operator currency (Bloodcells)                                                                                                                      | N.js                                                                   | game code  | 2026-12-22 |
| `[7][12]`       | number              | Best Jelly Operator damage                                                                                                                                | N.js                                                                   | game code  | 2026-12-22 |
| `[7][13]`       | int                 | Jelly Operator fever chosen                                                                                                                               | N.js                                                                   | game code  | 2026-12-22 |
| `[7][14]`       | number              | Best Bloodcell run                                                                                                                                        | N.js                                                                   | game code  | 2026-12-22 |
| `[7][15..19]`   | int                 | **unknown**, 0 here                                                                                                                                       | No use found                                                           | unknown    | -          |
| `[8]`           | int, 50             | Levels of the **Minehead upgrades**: [minehead.md](minehead.md#research)                                                                                  | -                                                                      | game code  | 2026-12-24 |
| `[9][t]`        | int, 12             | Stickers owned per type; type 1 raises Research EXP (read, #415)                                                                                          | N.js                                                                   | game code  | 2026-12-22 |
| `[10]`          | int, 36             | **unknown**. Set to 0 per farming plot; all 0 here                                                                                                        | N.js shows only the reset                                              | unknown    | -          |
| `[11]`          | string[]            | Rat King crowns, one entry each; square 68 needs their number (read, #415)                                                                                | N.js                                                                   | game code  | 2026-12-22 |
| `[12]`          | int, 40             | Glimbo trades per item                                                                                                                                    | N.js                                                                   | game code  | 2026-12-22 |
| `[13]`          | int, 150            | One entry per tournament; decides how many rewards show. What a value means is **unknown**                                                                | N.js, in part                                                          | unknown    | -          |
| `[14]`          | int, 180            | Jelly Operator board, 18 a row, `-1` empty                                                                                                                | N.js                                                                   | game code  | 2026-12-22 |
| `[15]`, `[16]`  | number, 10; int, 10 | Jelly cell EXP; level                                                                                                                                     | N.js                                                                   | game code  | 2026-12-22 |
| `[17]`          | int, 100            | Jelly Operator upgrade levels                                                                                                                             | N.js                                                                   | game code  | 2026-12-22 |
| `[18]`          | int, 3              | Jelly Operator board plots bought                                                                                                                         | N.js                                                                   | game code  | 2026-12-22 |
| `[19]`          | int, 14             | Ore Munchers, 2 values each: rank, then EXP towards the next rank                                                                                         | N.js: a claim adds the hourly EXP, a rank takes its cost off           | game code  | 2026-12-23 |
| `[20]`          | int, 35             | Ore Munchers, 5 upgrade levels each                                                                                                                       | N.js                                                                   | game code  | 2026-12-22 |

A Grid square's level says what was bought; which squares can be bought, and how many Lenses and Grid shapes are owned, follow from the level (below). Places in `[5]` and `[6]` are Frame points with y smaller by 32, the title bar.

**Two totals are counted late** (game code, 2026-12-23): square 94 multiplies by the Insight levels in `[4]` and square 112 by the finds in `[2]`, but the game keeps both sums in memory, not in the Save. It counts them on first use after a start (inferred), when the Research screen opens, and the finds also when square 112 is bought. So a new Insight level or a new find raises Research EXP through these two squares only once the screen was opened. The Insight level's own part (square 93) counts at once. Seen live for square 94 (2026-12-23, #415): with one Insight level gained while the screen was open, the rates after three Grid shape moves fitted the old count to the digit and missed the new one by 0.02%; the screen opened again gave the new count.

## Characters

| Key                                                   | Type / unit    | Meaning                                                                                                                                                                                                                                   | How we know                                                                                                       | Confidence | Checked    |
| ----------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| `PTimeAway_<char>`                                    | number, 1000 s | The game's clock (Unix time / 1000) when the character was last saved in play. A cloud write sets only the active character's. The **largest marks the active character**; after a switch it names the old one until the next cloud write | N.js writes `TimeAway.Player / 1e3`; the level on screen was that character's; the switch by game code (#455)     | verified   | 2026-12-23 |
| `Lv0_<char>[14]`                                      | int, level     | Divinity level. King Doot needs 2 on the active character                                                                                                                                                                                 | N.js                                                                                                              | game code  | 2026-12-22 |
| `Lv0_<char>[20]`                                      | int, level     | Research level. The game reads only the active character's, and keeps that at the highest of all: [one level for the account](#one-level-for-the-account)                                                                                 | "Lv. 68" on the Research screen; that it is kept at the highest is read from N.js and was not watched live (#795) | verified   | 2026-12-29 |
| `Lv0_<char>[8]`                                       | int, level     | Construction level: [construction.md](construction.md#fields-of-other-features)                                                                                                                                                           | The Yin and Yang numbers (#463)                                                                                   | verified   | 2026-12-23 |
| `Lv0_<char>[0..7]`, `[9..13]`, `[15..19]`, `[21..24]` | int            | Other skill levels: not mapped                                                                                                                                                                                                            | -                                                                                                                 | unknown    | -          |
| `Exp0_<char>[20]`                                     | number         | Research EXP towards the next level. Every character gets the same EXP; only the active one turns it into levels ([more](#one-level-for-the-account))                                                                                     | All 11 rose by the same amount                                                                                    | verified   | 2026-12-22 |
| `ExpReq0_<char>[20]`                                  | number         | Research EXP the level needs, as last worked out for that character                                                                                                                                                                       | Matches the formula at levels 60, 67 and 68                                                                       | verified   | 2026-12-22 |
| `Exp0_<char>`, `ExpReq0_<char>`, other indices        | number         | The same for other skills: not mapped, but for `Exp0_<char>[8]`: [construction.md](construction.md#construction-exp)                                                                                                                      | Same layout as `Lv0_<char>`                                                                                       | guess      | -          |
| `UserInfo[0]` (**Local save only**)                   | string or null | Name of the character in play when the game saved. null with nobody picked on the main menu                                                                                                                                               | N.js; the same character as the largest `PTimeAway` in 3 Local saves (#455)                                       | verified   | 2026-12-23 |
| `GetPlayersUsernames` (**Local save only**)           | string[]       | The account's character names. A name's place here is its `<char>` index in the Save and its place on the main menu and the Players screen, 6 a page. A new character goes to the end                                                     | N.js, `lib/firebase.js` (#455)                                                                                    | game code  | 2026-12-23 |
| `OptionsList[15]` (**Local save only**)               | int            | Index last picked on the Players screen. A pick on the main menu does not set it, so it does **not** name the active character                                                                                                            | N.js; 0 in 3 Local saves with character 2 in play (#455)                                                          | verified   | 2026-12-23 |
| `PlayerAutoMoveTOGGLE` (**Local save only**)          | 0 or 1         | AUTO of the character in play; each character has its own in `PlayerDATABASE`. A character away for more than 120 s comes back with AUTO **off**, whatever is saved                                                                       | N.js, the load of a map after a start; only 0 seen, in 3 Local saves (#461)                                       | game code  | 2026-12-23 |

A character is one with a `Lv0_<char>` key. The Sample Save has 11, `Lv0_0` to `Lv0_10`, each an array of 25.

### One level for the account

Research has in effect one level for the account: the **highest of any character's**. The app goes by it, whoever is active (`accountLevelOf` in `src/parsers/characters.ts`), with the most EXP of those at that level.

- **EXP** (game code): the payout calls `giveEXP(20, ...)`, its only caller for this skill. That adds the same EXP to the active character and to every other one, as for the skills 13, 15, 16 and 18.
- **Levels** (game code): `_event_LevelUps` looks at the active character every 150 ms and gives one level while its EXP is enough. The others keep the EXP and stay at their level.
- **Catching up** (game code): `ReSync_Skill_Type_N1` for skill 20 sets the active character's level to the highest of all, when its own is lower, and its EXP to the most of those at that level. It runs 2 s after a map load (in the behaviour the game names `EveryScene`) for a character at level 1 or more, and 1 s after the World 7 town loads for any. That town first sets a level below 1 to 1. So a character that is behind is so for about 2 s once it is played, and a new one until it is in that town.
- **The owner's word** (#795): all characters have the same level, unless one leveled up and the others were not played since.
- **Saves**: in the Sample Save the active character has level 68, nine others 60 and one, not played since, 0. In a live Save looked at for #795 all 11 have 68.
- The catch-up itself was not watched live. That a trip or a job is never fast enough to meet the lower level is a `guess`: a teleport and the first looks take longer than 2 s.

## Clocks

| Key                                  | Type / unit | Meaning                                                                                                                                                                               | How we know                                                                                                                                                                  | Confidence | Checked    |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| `TimeAway.ShopRestock`               | number, s   | Seconds of the game's clock to the daily reset. The rolls are then **set** to the daily number; unused ones are lost                                                                  | N.js: the shops' "resets in" text and the reset                                                                                                                              | game code  | 2026-12-22 |
| `TimeAway.Player`                    | number, s   | The game's clock when last saved in play (see `PTimeAway`)                                                                                                                            | N.js                                                                                                                                                                         | game code  | 2026-12-22 |
| `TimeAway.Sailing`                   | number, s   | Research's clock for time away: the gap to now is paid at the AFK rate after a login                                                                                                  | N.js (#364)                                                                                                                                                                  | game code  | 2026-12-22 |
| `TimeAway.GlobalTime`                | number, s   | The game's clock, Unix time. It can run slower than real time                                                                                                                         | Seen at 76% and 88% of real time (#364, #365). A returned Auto and the Daily plan wait until it moves on; the plan's Game day ends when it passes the noted reset (ADR 0091) | verified   | 2026-12-22 |
| `CloudsaveTimer`                     | number, s   | The game's own clock: 1 more per game second in play, so it stands still when the game does. At a start the cloud save replaces the Local save only if its number is at least as high | N.js, the once-a-second tick; no change between two Local saves of a Frozen game (#452); the start by game code (#454)                                                       | verified   | 2026-12-23 |
| `MinimizeTime` (**Local save only**) | number, s   | The PC's clock (Unix time), written every 0.25 s by the game loop in play: the game's heartbeat                                                                                       | N.js; stood at the moment the game froze (#452)                                                                                                                              | verified   | 2026-12-23 |
| `TimeAway`, other fields             | number      | Not mapped                                                                                                                                                                            | -                                                                                                                                                                            | unknown    | -          |

`TimeAway` is a JSON string of an object.

One reading of how far the clocks lie apart: `TimeAway.GlobalTime` was about 65 minutes behind the PC's clock, so the daily reset was expected at about 04:10 PC time and not at 03:10 (read by the Minehead session against the PC clock, 26/27 December). It is one reading, not a rule: the reset comes later by the PC's clock as the game's falls behind. What the game does with `ShopRestock` when its clock is set right again is `unknown`. The Daily plan therefore tells the day by the Save's clocks alone (ADR 0091), and uses the PC's clock only to measure how long ago a Save came.

## Clouds

| Key                               | Type / unit | Meaning                                                                                                 | How we know | Confidence | Checked    |
| --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ---------- |
| `WeeklyBoss.d_71`, `d_72`, `d_76` | int         | Equinox clouds: `-1` when finished, else its progress. Each finished one adds 1 to the all-grid percent | N.js; ITB   | game code  | 2026-12-22 |
| `WeeklyBoss`, other fields        | -           | Not mapped                                                                                              | -           | unknown    | -          |

`WeeklyBoss` is a JSON string of an object.

## Emporium

| Key                    | Type / unit | Meaning                                                                                                                                                     | How we know                                                                        | Confidence | Checked    |
| ---------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- | ---------- |
| `Ninja[102][9]`        | string      | The Jade Emporium bonuses bought, one character each: bonus `t` is bought when the game's `Number2Letter[t]` is in it. Research reads bonus 46, a capital T | N.js (`EmporiumBonus`); the letter from ITB's `number2letter`, `_` at 0, `S` at 45 | game code  | 2026-12-23 |
| `Ninja`, other indices | -           | Not mapped                                                                                                                                                  | -                                                                                  | unknown    | -          |

`Ninja` is a JSON string of an array. The rates on screen in #365 need bonus 46 on that account, but its `Ninja` was not kept, so the letter was **not** checked against them.

**Sushi bonus 53** is on with more than 53 kinds of Sushi found, by `Sushi[5]` ([sushi-station.md](sushi-station.md)).

## Options

`OptLacc` stays `unknown` in the key index, so the Sample Save carries none of it (it also holds purchases). Of these, the parsers read the marked rows for Research.

| Key                     | Type / unit | Meaning                                                                                                     | How we know                               | Confidence | Checked    |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------- | ---------- |
| `OptLacc[311]` (read)   | string      | A letter for each Event Shop bonus owned; `J` is bonus 36, a Grid shape                                     | N.js, `EventShopOwned`                    | game code  | 2026-12-23 |
| `OptLacc[499]`, `[500]` | number      | Totals that squares 150 and 151 add to daily: Masterclass cost cut, Spelunking POW                          | N.js                                      | game code  | 2026-12-22 |
| `OptLacc[501]`          | int         | 1 once today's boosted "All Quick" is used (square 170)                                                     | N.js                                      | game code  | 2026-12-22 |
| `OptLacc[512]`          | int         | Tutorial step: 1 found an Observation, 2 placed a Lens, 3 bought a square. No square can be bought below 2  | N.js                                      | game code  | 2026-12-22 |
| `OptLacc[514]` (read)   | int         | Failed rolls in a row. A find sets it to 0                                                                  | N.js; one miss took it from 0 to 1 (#394) | verified   | 2026-12-22 |
| `OptLacc[594]` (read)   | int         | Presses of the Button on the Mantaray map, 5 for each of its 9 bonuses in turn. Bonus 0 raises Research EXP | N.js                                      | game code  | 2026-12-23 |
| `OptLacc[606]` (read)   | string      | Companion ids that a pet bonus token turns on, a comma list; empty or 0 for none                            | N.js                                      | game code  | 2026-12-22 |

## What some Grid squares wait for

These squares do nothing before the player has something elsewhere, so the buy list passes them over until then (#412). All read in N.js on 2026-12-23. `src/parsers/square-conditions.ts` reads them; a missing key is "not known", not "not met".

| Key                           | Type / unit | Meaning                                                                                                                                           | Squares     | How we know                                          | Confidence | Checked    |
| ----------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------- | ---------- | ---------- |
| `Research[11]`                | string[]    | Rat King crowns: the bonus of these squares is multiplied by how many there are                                                                   | 67, 68, 107 | N.js, `Grid_Bonus`                                   | game code  | 2026-12-23 |
| `Spelunk[0][6]`               | int         | `>= 1`: Lore Boss 7 is beaten, which opens the Eclectic Sigils                                                                                    | 127, 128    | N.js, `DoWeHaveLoreN1` 6 in `GreenSigilsUnlocked`    | game code  | 2026-12-23 |
| `Boats[b][3]`, `[5]`          | int, levels | The two levels of boat `b`. The boat's level is their sum, and the square asks for 400                                                            | 105         | N.js, `BoatFrame` and the factor at 100,000 - 99,600 | game code  | 2026-12-23 |
| `OptLacc[594]`                | int         | Presses of the Button. That none makes these squares useless follows from what they raise                                                         | 125, 126    | N.js                                                 | inferred   | 2026-12-23 |
| `Rift[0]`                     | int         | Rift progress. Above 58, or with companion 87, Cooking Mastery is open. The game's texts call that Rift 61; why the numbers differ is **unknown** | 190         | N.js, `isMasteryUnlocked`                            | game code  | 2026-12-23 |
| `Boats`, `Rift`, other fields | -           | Not mapped                                                                                                                                        | -           | -                                                    | unknown    | -          |

That the first is its loot level and the second its speed level is a `guess`; only the sum is used. `Boats` is a JSON string of an array of arrays, `Rift` an array. `Boats` stays `unknown` in the key index until the Sample Save takes it from a raw Save, so it does not carry its value.

## The storage chest

| Key                | Type / unit | Meaning                                                                                                                                  | How we know                      | Confidence | Checked    |
| ------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------- | ---------- |
| `ChestOrder[s]`    | string      | The item in chest slot `s`, by the game's own name. `Blank` for an empty slot, `LockedInvSpace` for one not owned                        | N.js                             | game code  | 2026-12-23 |
| `ChestQuantity[s]` | number      | How many of it. `Quest115` items ("2 Hours of Research progress") each add 7,200 s to `Research[7][3]` when used, which cannot be undone | N.js; 4 on the known Save (#364) | game code  | 2026-12-23 |

Both stay `unknown` in the key index, so the Sample Save does not carry a player's whole chest: its two lists are empty.

## Maps of the Observations

Not in the Save: which map an Observation is on is in `src/shared/research/tables.ts`. Where the maps are, and which of them a character can reach, is in [world-map.md](world-map.md).

**The sparkles after an arrival** (worked out from the game's own maps in #394; seen live for Observations 26, 27 and 28). Where the character arrives depends on the map it comes from, and the camera follows it, so the same sparkles are in view after one way and not after another. `src/shared/research/arrivals.ts` holds each Observation's point on the Frame by the map before it.

- They can leave that point while the character stays: at Observation 28 the panel went 1.6 s after a miss, and minutes later the sparkles did not answer at the arrival's point or 40 pixels around it. After a new arrival they did (24 December 2026, 2 of 2). Why is `unknown`; a character that is pushed, and the camera with it, is a `guess`.
- The panel stands above the sparkles: its first line 84 pixels up, its right end 91 pixels to the right. Observation 33's panel is always behind the top of the Game window, so its number cannot be read and it is left to the player, like 13 and 17, which are on maps without a point.
- Observation 4 is never in view on arrival: the character has to go down a rope. The click for it is worked out, not tried (`guess`).

**The panel** (game code, and seen live): `OBSERVATION #<o + 1>`, the roll it needs, and `ROLLS LEFT: <Research[7][2]>`, or `NO ROLLS LEFT` at 0. It is there while the mouse is on the sparkles and no menu is open.

**A roll and its answer** (game code, and seen live 2026-12-23, #408): the click takes 1 off `[7][2]` at once, whatever the roll gives. The answer comes later: a miss shows its number, and a find shows "OBSERVATION FOUND!" while the panel stays for about 4 s more and takes no other click. So a count that dropped does not tell a miss from a find; the panel going does, or `[2][o]` in a Save. At 0 a miss leaves the panel there, with "COME BACK TOMORROW" under it.

**Which place a press goes by at the sparkles** (#803). What is known, and what is not:

- The game takes only the first mouse move after a click (seen live, #394). So the Observations Script clicks at Frame point 280, 540 before it moves the mouse to the sparkles, and the first of its two moves away counts after a roll click.
- At 280, 540 are the HP bars. The clicks there in #394 and in the trips since showed no effect; that a click there never does anything is a `guess`. What the game has there by its code was not looked up, so no hitbox is mapped.
- No sparkles reach that point, by the places worked out for an arrival (`arrivals.ts`; most not seen live): the nearest are Observation 8's, at 195, 454, and the lowest at 611, 490. They answer about 44 pixels to each side and 42 up and down (#394). Sparkles that left their place after the arrival could be nearer: that they never reach it is a `guess`.
- The app sends a press with its place, and no mouse move before it (the app's own code).
- On the Research screen the game went by the place that came with the press (seen live, 27 of 27, #415), and the panels there by the move before the last one (seen live, #411); see [Lenses on the Research screen](#lenses-on-the-research-screen).
- At the sparkles neither was tried. That a press elsewhere takes no roll while the mouse was last on them is a `guess`. So is that two moves away take the mouse off them for the game.
- That the panel is in view only while the game has the mouse on the sparkles is game code. So a Script sends no click that is no roll while it is in view.
- To settle it: a watched Observations Run, with the rolls left read before and after the first click that follows a roll.

## Companions

The `companion` document's `l` lists the owned companions, one string a copy. It stays `unknown` in the key index, so the Sample Save carries no purchases.

| Key               | Type / unit | Meaning                    | How we know           | Confidence | Checked    |
| ----------------- | ----------- | -------------------------- | --------------------- | ---------- | ---------- |
| `l[i]` field 0    | int         | Companion id               | N.js                  | game code  | 2026-12-23 |
| `l[i]` fields 1-3 | int         | **unknown**                | Not looked for        | unknown    | -          |
| `l[i]` field 4    | int         | Level: 0 plain, 1 upgraded | N.js (`CompanionLVz`) | game code  | 2026-12-23 |

- **Upgraded** (game code): the game takes the highest field 4 over all copies of an id. At 1 the companion gives its upgraded bonus.
- **Tokens** (game code): an id in `OptLacc[606]` gives the plain bonus without being owned. By the code a token on an owned, upgraded companion would give the plain bonus too, since the tokens are read last. That was never seen, and `companionBonus` keeps the upgraded one.
- **King Doot** (game code): companion 0 gives nothing below Divinity level 2 on the active character.

| Id  | Name                      | Plain (`CompanionDB[id][2]`) | Upgraded (`[11]`) | What Research takes from it                                                                                           | Upgraded adds                                  |
| --- | ------------------------- | ---------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 0   | King Doot                 | 1                            | 1                 | +5 to the all-grid percent if square 173 has a level                                                                  | -                                              |
| 27  | Spirit Reindeer           | 1                            | 1.5               | Arcade bonuses x2, so Arcade 63                                                                                       | **unknown**, see below                         |
| 28  | `w7d1`                    | 30                           | 40                | AFK rate +30% / +40%                                                                                                  | -                                              |
| 52  | `w7b5`                    | 0.5                          | 0.8               | EXP x1.5 / x1.8                                                                                                       | -                                              |
| 54  | `w7b6b`                   | 1                            | 1                 | One more Grid shape from level 20                                                                                     | EXP x1.5                                       |
| 55  | Pirate Deckhand (`w7b11`) | 15                           | 25                | +15 / +25 to the all-grid percent                                                                                     | -                                              |
| 87  | `rift1`                   | 1                            | 1.5               | Opens Cooking Mastery, so square 190 does something                                                                   | **unknown** for Research                       |
| 88  | `rift4`                   | 1                            | 1.5               | Nothing: Prisma bubbles, 50 or 75 percent ([alchemy.md](alchemy.md#the-multiplier-of-prisma-bubbles))                 | -                                              |
| 147 | Mantaray (`w7b7`)         | 50                           | 75                | Button bonuses x1.5 / x1.75, so Button 0                                                                              | -                                              |
| 153 | `rift5`                   | 1                            | 1                 | +10 points, +20% AFK rate, EXP x2, +1 Lens                                                                            | +5 points, +10% AFK rate, EXP x3 instead of x2 |
| 178 | `w7c3`                    | 1                            | 2                 | Nothing: an Arcade bonus at level 102 is x7 or x8, not x6 ([alchemy.md](alchemy.md#the-multiplier-of-prisma-bubbles)) | -                                              |

**An upgraded 27**: its text says the Arcade bonuses are 2.5x, but `ArcadeBonus` doubles only when the bonus is exactly 1, and the upgraded one is 1.5. By the code it would then give no doubling at all. What the running game does is **unknown**; the Sushi Station and alchemy parsers keep x2.

**A token on 27**: the parsers differ here, and which is right in the running game is **unknown**. `companionBonus`, which the Research parser uses, counts 27 when only a token turns it on, as the game code does. The Sushi Station and alchemy parsers count it only when a copy is owned (`isCompanionAcquired`). No Save with such a token was seen.

The supervisor's account has 0, 27 and 153, all plain.

## Formulas

From N.js. `L` is the Research level ([the account's](#one-level-for-the-account)), `o` an Observation, `G52` the bonus of square 52, `min1(x) = min(1, floor(x))`.

- **Grid bonus** (verified through the rates): `base * level * (1 + shapePct/100) * allGrid`. `shapePct` by shape: 25, 15, 50, 20, 20, 35, 25, 30, 35, 60. `allGrid = 1 + (Comp55 + 5 * min(1, level of 173 * King Doot) + clouds 71, 72, 76 + Sushi bonus 53) / 100`.
- **Research EXP per hour** (verified on screen, with the multiplier measured, ADR 0051):

  ```
  base(o)  = (4 + o/2 + floor(o/4)) * (1 + o^(1 + 0.4*o/15)/10) + o^1.5 + 1.5*o
  kaleiB   = (30 + G52 + G72 + 6*Emporium46 + Jelly25)/100
  kalei(o) = 1 + kaleiB * (Kaleidoscopes on the Observations left, right, above, below; 8 a row)
  EXP/h    = multiplier * sum over o of glasses(o) * base(o) * (1 + G93*Insight(o)/100) * kalei(o)
  ```

- **The parts of the multiplier a plan can change** (game code; the grid's share verified at four layouts on screen): in the Additive part, `G31 + G50 + G51 + G90 + G110 + G94 * (Insight levels of the open Observations) + G112 * (those found) + Sticker 1`; as factors, `1 + G70/100` and `1 + Button0/100`. On the known Save the Additive part is 1639.056 percent points, and the multiplier 779.668.
- **Sticker 1** (game code): `5 * Research[9][1] * (1 + (G68 * crowns + 30*Event 37)/100) * (1 + 20*Superbit 62/100)`, with the crowns counted in `Research[11]`. With Menagerie unlock 22 it leaves the Additive part and is a factor of its own. The parser reads the Stickers and the crowns; Event 37, Superbit 62, the unlock and Button 0 it does not, so they count as 0 and are named as missing. On the known Save, with its 26 crowns, a Grid shape that leaves square 68 lowers the rate by 0.14% more than a count of 0 crowns predicts (from the formula, which gives the rates seen in #365).
- **Button 0** (game code): what the presses give (`OptLacc[594]`) `* (1 + Comp147/100) * (1 + G125/100)`.
- **Jelly bonus** `b` (game code) is on when `Research[7][9]` is above `b`: Jelly 7 gives 40, Jelly 25 gives 1. The known Save has 10 bosses beaten, so Jelly 7 counts there, and the Insight rates need it.
- **Insight EXP per hour** (verified, all digits): `3 * monocles(o) * (1 + (G91 + G92)/100) * (1 + 0.35*Emporium46) * (1 + Jelly7/100) * kalei(o)`. The Research multiplier does not touch it, though the screen's "Insight rate" shows it multiplied.
- **Insight EXP to level** (game code): `(2 + 0.7*o) * (1.75 + o/200)^lv * (1 + o^2/100) + lv`.
- **Research EXP to level** (verified at 60, 67 and 68): `10*max(0, L-1) + 10*(1 + L^(1 + 0.04*L)/10) * 1.1^L * A^max(0, L-20)`, with the server variable `A_ResXP = 1.01`.
- **Research Points earned** (game code; 11 left agrees with the screen): `L + floor(L/10) * (1 + min1(L/60) + level of square 50) + 10*Comp153 + 5*Comp153 upgraded + Sushi 3 + Sushi 13 + min(10, Sailing[3][37]) + TaskZZ2[6][3] + Jelly 4 + Jelly 57 + 5*ban_k + Event 64 + Mastery 2 + Mastery 4`. Points left are these less the sum of `Research[0]`.
- **Lenses owned** (game code): `min(80, 1 + Kaleidoscopes + Monocles + Minehead 2, 12, 20 + Event 34 + Comp153 + Sushi 8 + min1(L/10) + min1(L/100) + min1(L/130) + min1(L/140))`; Monocles = level of 91; Kaleidoscopes = level of 72 + Event 33. One fits on an Observation, and one more at levels 40, 70 and 120; at most 4.
- **Grid shapes owned** (game code): one each at levels 20, 30, 50, 80 and 110, plus `ban_m` (`BundlesReceived.ban_m == 1`), Event 36 (`OptLacc[311]` holds the letter `J`), Comp54 (from 20), `DoWeHaveLoreN1` 7 (from 20; `Spelunk[0][7] >= 1`, one further than the Lore Boss 7 above); at most 10. The parser reads all of these. `[6]` has a place for every shape, owned or not, so it does not tell which are. On the known account the fourth comes from `Spelunk[0][7]` (verified 2026-12-23, #415: owned with no square under it). They turn from level 90.
- **Rolls** (game code): a day `3 + level of 90 + 3*Event 35 + Sushi 2`; highest `100 + level of 51 + Sushi 30 + Jelly 12 + Mastery 6`; lowest `1 + min(OptLacc[514] * level of 31, 25 * level of 31) + Mastery 1`. A roll finds the Observation when it is at least the number needed.
- **Observations open** (game code): `min(43, 5*floor((L+10)/10) - floor(L/20) - floor(L/30) - floor(L/50))`. None at level 0, and only the first until that one is found (`Research[2][0]`). A Lens also needs the Observation's own level.
- **AFK rate** (game code), at most 1: `0.01 + (Comp28 + Gambit 15 + Minehead 1, 10 + G71 + G111 + min(6, Sailing[3][36]) + min(10, card w7b11) + 20*Comp153 + 10*Comp153 upgraded + 2*GemItemsPurchased[45] + Sushi 4, 24)/100`. With the game open, time counts in full.
- **What can be bought** (game code): the start squares 109, 110, 129 and 130, a square with a level, and a named square with a bought neighbour left, right, above or below; under its maximum, with a point left.

**EXP squares**: 31, 50, 51, 52, 68, 70, 72, 90, 91, 92, 93, 94, 110, 112 and 125, with 173 raising them all.

### Which Grid shape owns a square

From N.js, step `f` of `_customEvent_ResearchStuffs`, read for #388 and #404 on 2026-12-23. `src/shared/research/shapes.ts` gave the same owners as that code on 1,500 random grids (35,000 passes). On the known Save it gives the rates seen on screen while the hexagon was moved (#365): 12,109,129 after the drag, 12,721,648 after a press on it, 13,095,199 once it was back.

- **Outline** (game code): `CustomLists.Research[0]` has each shape's corners and `[1]` the size of its picture. The shape turns about the middle of the picture, and each corner is rounded to a whole number.
- **Touching** (game code): square `i` has four points, at x `18 + 30*(i mod 20)` and 21 more, y `27 + 30*floor(i/20)` and 21 more. A shape touches it when one of them is inside the outline.
- **A pass** (game code): at most every 10 of the game's frames while a shape is held, and once more after a drop. It looks only at squares that can be bought or have a level, and of those only at the ones with no shape (`-1`) or with the shape pressed last.
  1. The pressed shape takes every such square it touches.
  2. A square it no longer touches goes to the highest-numbered shape on its bottom right point, or to none.
  3. The next pass that looks at that square offers it once more, to every shape by all four points: the last point any shape touches decides, and the highest number wins there. If none touches it, it keeps what it had. The Save does not show which squares are due for this.
- So a square just bought, and those it opens, have no shape until the one on them is pressed.
- **Selecting** (game code): a press selects the shape whose outline holds the mouse, and the highest number where several do. So a shape wholly under higher-numbered ones cannot be pressed.
- **A held shape follows the mouse as the game draws** (game code): in each drawn frame the pass, when one is due, comes before the shape's move. So a frame drawn between the press and an `instant` drag can make a pass at the old place, and none does when both fall into one frame. Both can happen, also within one Run.
- **The shapes mode** (game code): ADJUST SHAPES turns it on and off, not while a Grid square is selected. Opening the Research screen turns it off. Only outside it does a press on the grid select a square, and UPGRADE is there only with a square selected. A press beside every shape leaves the last one selected.
- **The panel under the grid** (verified on the Frames of #365): in the shapes mode "Drag shapes around to boost your grid bonuses!", and once a shape was pressed its name and "Located at (416,145) with a 0° rotation", which are the `x`, `y` and angle of `Research[6]`. "Available Points" is hidden in that mode. The total rate can follow a drag later than this line (#365).
- **Limits of a drag** (game code): x from 10, x plus the picture's width up to 616, y from 20, y plus its height up to 375, with the size of the picture as it lies unturned, also for a turned shape. A step over a limit is ignored on that axis.

## Lenses on the Research screen

From N.js (#411), which the Frames of #365 agree with where they show it. The game's own points; on the Frame `y` is 32 more. A Script reads and moves by them (`src/shared/research/lens-moves.ts`).

- **Drawn at** `640 + dx + 38*(o%8)`, `37 + dy + 40*floor(o/8)`, its upper left corner, which is also the `x`, `y` of `Research[5]`. With more Lenses on one Observation, by slot order: 2 at `-6,-6` and `6,6` (82% of the size); 3 at `-8,-4`, `7,-6` and `6,7` (74%); 4 at `-9,-8`, `7,-8`, `-9,8` and `7,8` (70%). Three and four were not seen live.
- **A press takes** the first Lens by slot whose middle (`x + 18`, `y + 18`) is within 17 pixels, times the size. It is off its Observation from that moment.
- **The size counts as it is drawn at that moment** (game code, read 2026-12-28 for #796): a press grows the Lens to 135% in 0.12 s, and a drop on an Observation brings it back in 0.6 s, so for that time it is taken from up to 23 pixels away. Frames of that day show a dropped Lens still larger at a time that looks longer than that (from the log's times, not measured).
- **A press half a pixel out of reach took a Lens** (seen live 2026-12-28, #796): slot 5 lay on Observation 1 with its middle at 696, 87, and slot 7 on no Observation with its middle at 699, 91 (Frame points). The press for slot 7, worked out as 713, 91, is 17.46 pixels from slot 5, and the game took slot 5. Put together from the plan played again, the Frames and the Save after it. Why is a `guess`: the mouse was a pixel off, or slot 5 was still larger. By the 0.6 s of the game code it was not: the Script's own waits put 0.9 s or more between its drop and that press. A Script counts a Lens as in reach 1.5 pixels farther, and one just dropped at 140%.
- **Shopping Oyseter (Observation 1) takes a Lens like any other**: the Run of 2026-12-28 23:10 dropped a Monocle there, and its check that the "Insight rate" reads as predicted, not 0, passed (#796; from its log, no Frame shows the line). It read 0 earlier that day because the Monocle drawn on it lay on no Observation.
- **A drop** is placed by the mouse, inside `x` 642 to 942 and `y` 39 to 365: on `floor((x-642)/38) + 8*floor((y-39)/40)`. A full Observation pushes out a random other Lens; one that is not found, or above the character's level, sends the Lens to a random empty spot. Anywhere else it stays, on no Observation.
- **Where the game puts a Lens by itself** (game code, read 2026-12-28 for #757), its upper left corner: a new slot at `x` 650 to 900 and `y` 280 to 325; one that is pushed out, or dropped where no Observation is open, at `x` 680 to 900 and `y` 100 to 300. So its middle is always on the clipboard, and never over the Grid squares. Only the player can drop one there.
- **Which place the mouse has** (game code, read again 2026-12-28 for #757): the one at the moment the game gets to the release, not the one the release was sent at. A later click that falls into the same stall moves it. The Lens then lies on no Observation: at its old place when the game drew nothing since the press, at the target when it did, since a held Lens is moved by the draw. Frames of 2026-12-28 show both, and the Save has the Lens with Observation `-1`. That the stall was the reason on that day is not measured. It follows that a mouse on another Observation by then drops the Lens there; not seen live.
- **A Lens keeps its slot** in `Research[5]` when it is dragged (`guess`: it fits the Save after the Run of #796, where slot 5 had moved and slot 7 had not; no test was made for it). So a Save tells which of two alike Lenses was taken, and where a loose one lies. A Script goes on by that (#784).
- **A Lens on no Observation earns nothing**: the rates count only those on one. The total rate does not show a Monocle at all. A Monocle off a pair halves the "Insight rate" of its Observation to the digit (seen live 2026-12-26 and 28).
- A held Lens follows the mouse only as the game draws, so one dropped at once on the empty clipboard may stay near where it was taken (`guess`: from the code). Live, six of six lay where they were dropped (2026-12-23, #411).
- **The panel of an Observation** opens for the mouse move before the last one: after a click, one move alone opened it 2 times of 24, the same point twice 6 of 24, and a move one pixel beside it first 72 of 72 (seen live 2026-12-23, #411; why is not known). The `shapes` mode does not hover: it reads the panel under the grid and the total rate, which need no mouse on them. Its drags and presses carry their place with the button; the game goes by that place, and not by an older move: 27 of 27 Grid shape drags took the shape meant (seen live 2026-12-23, #415), 25 to the exact pixel and two, both of the Blue Circle, one pixel off (why is not known). One press of 500 ms settled the squares each time.
- **The rates on screen** are whole numbers with commas under 1e9 and a short form above. The panel's "Insight rate" is what is paid times the Research multiplier.

## Buying a Grid square on screen

From N.js, the click and draw handlers under `MenuType2 == 96`, read for #413 on 2026-12-23. No buy was seen live yet. Points are on the Frame. `src/bun/scripts/world7/research/grid-screen.ts` reads and clicks by them.

- **The screen opens** with no square selected and neither the shapes nor the Posty Notes open (game code). Only then do the Grid squares take a click.
- **Selecting** (game code, and seen in #365): a click on a square that can be bought or has a level selects it, and a second click lets go of it. Its middle is `29 + 30*(i mod 20)`, `70 + 30*floor(i/20)`.
- **The panel** (game code; three squares read on the Frames of #365): with a square selected it has the square's name in font 472, centred on x 297, and "Lv a/b" in font 319 at level 0, 323 between, 324 at the maximum. "Available Points" is drawn only with none selected, so the points and a square's level are never on one Frame.
- **UPGRADE** (game code), x 507 to 602, y 443 to 480: buys one level at once, without a question, when the level is under its maximum, a point is left and `OptLacc[512]` is 2 or more. It does nothing with no square selected. The square stays selected. Seen live 2026-12-23 (#413): squares 48 and 71 each went up one level for one point, and the next Save had both.
- **After a buy** (game code) the points on screen are counted anew. What was earned follows the Research level each time it is drawn, so a new level shows at once. Square 50 gives `floor(L/10)` more with its level. Squares 72 and 91 close the Research screen, and a character speaks of the new Lens. Squares 90, 147 and 186 add 1 to `[7][2]`, `[7][8]` and `[7][10]`.

## Open questions

1. What `[6][4s+3]`, `[7][0]`, `[7][15..19]`, `[10]` and `[13]` hold.
2. What fields 1 to 3 of a `companion.l` entry hold, what an upgraded companion 27 gives, and whether a pet bonus token turns 27's Arcade doubling on: the Research parser says yes, the Sushi Station and alchemy parsers no.
3. The real AFK rate: about 73% by the formula on the supervisor's account, not measured.
4. How often the game makes a pass over the Grid squares at a shape's old place between the press and an `instant` drag. By its code it depends on whether it draws a frame in between (#415); not seen live. The `shapes` mode logs which it was where the total rate tells. That needs a bought square with no shape under the one pressed: of 856 random layouts reached from the known Save, whose squares are settled, none gives two results by the rules (#415). The Grid shape plan (#414) plays every move both ways: an order is as planned only when both end that way, and is worth the lower of the two. It also takes no square as still due for another offer when it starts, since the Save does not say.
