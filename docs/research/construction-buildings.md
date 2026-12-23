# Research: what the Save holds for the Buildings, and what levelling one takes

Research for wayfinder ticket #464 (map #462). Raw material for `docs/game-data/construction.md`. The Cog board's half is `construction-cog-board.md` on branch `research/construction-cog-board` (#463).

## Sources and versions

- **N.js**: the installed Steam game, `resources/app.asar` (dated 2026-12-20), `distBuild/static/game/N.js`, read 2026-12-23. `WS` is `_customBlock_WorkbenchStuff`; the clicks are in `_event_3` of `ActorEvents_481`, the payment of build rate in `_event_1secallMobDead`; the table is `na.TowerInfo`.
- **ITB**: IdleonToolbox at `62db782f00`, `parsers/world-3/construction.ts`. A cross-check only; it agrees on Build slots, Trimmed slots and the four caps it raises.
- **Save**: the supervisor's own Saves of 2026-12-20 to 2026-12-23, read only. "Now" is the latest (game clock 1798048368).

Confidence: **verified** = the Saves show it. **game code** = read in N.js. **derived** = follows from a level in the Save plus the code. **guess** and **unknown** as stated. The game window was not used: nothing was compared with the screen, and no Building was finished or bought.

## Short answer

1. **A level is built first and paid after.** It takes three clicks: put it in a Build slot, finish it when full, buy it. Nothing happens by itself.
2. **A full Building keeps its slot and wastes the rate** until someone clicks. The surplus is lost at the finish click. Finishing empties the slot, and nothing refills it.
3. **A level costs refinery salts only**, one kind per Building, from the open character's inventory and storage. No other material.
4. Taking a Building out of a slot, or moving it, keeps its progress.
5. At least **4 of the 8 Build slots are Trimmed** on this account, at x26.25.
6. Only the nine wizard towers and the last Isaccian Shrine levels are not at their cap. The towers' cap is far out of reach.
7. **What stops the account today is clicks and salts, not build rate**: three Buildings are full, six are built and unpaid, four Build slots are empty.
8. The game has no auto-build.

## The Save

`Tower` is a list of 93. `i` is the Building, 0 to 26, in the order of the [table](#the-buildings).

| Key | Type | Meaning | Confidence |
|---|---|---|---|
| `Tower[0..26]` | int | Level. 0 is not built yet | game code |
| `Tower[27..53]` | int | Levels **built**. Equal to the level: this one can take build rate. One higher: the next level is built and waits to be **bought** | game code; both states in the Save |
| `Tower[54..61]` | int | The 8 Build slots: the Building in it, `-1` empty | verified (rates) |
| `Tower[62..65]` | number | The four makers' progress (#465) | game code |
| `Tower[66..92]` | number | Build progress of Building `i`. Not capped, set to 0 by the finish click | verified: three stand above their need |
| `Shrine[s]`, `s` 0 to 8 | list of 6 | Shrine of Building `18 + s` | |
| `Shrine[s][0]` | int | The map it stands on | game code |
| `Shrine[s][1]` | int | The platform (an index of the map's nodes) | game code |
| `Shrine[s][2]` | number | Its x on the map | game code |
| `Shrine[s][3]` | int | The shrine's **own** level, from AFK time. Set to 1 when the Building gets level 1 | game code |
| `Shrine[s][4]` | number, hours | Progress to its next own level | game code |
| `Shrine[s][5]` | 0 | **unknown**; 0 on all nine | - |
| `OptLacc[58]` | 0/1 | Progress bars shown on the Buildings. View only | game code |

The map called `27..53` "next level bought". It is the other way round: built, not yet bought.

A shrine has two levels. The Building's level (`Tower`) speeds up how fast its own level (`Shrine[s][3]`) rises, and the own level sets the bonus.

## A level's life

| State | In the Save | What the button does |
|---|---|---|
| Building | `Tower[27+i] == Tower[i]`, progress below the need | Puts it in the first empty Build slot, or takes it out if it is in one |
| Full | the same, progress at or above the need | **Finish**: `Tower[27+i] + 1`, progress to 0, slot to `-1`. Costs nothing |
| Built | `Tower[27+i] == Tower[i] + 1` | **Buy**, if the salts are there: takes them, `Tower[i] + 1`. It is not in a slot |
| At its cap | level at the cap | Nothing |

- The button is the same place in the Building's panel each time: from `(x+239, y+42)` to `(x+339, y+79)`, `x, y` the panel's corner, which moves with the Building.
- A built level cannot go back in a slot before it is bought.
- **The slot is always the first empty one.** So to get a Building into a Trimmed slot, a Trimmed slot must be the first one empty. Clicking a Build slot selects its Building; clicking it again takes the Building out.
- **Moving**: out and in again. The progress stays, since only `Tower[54..61]` changes.
- Building `i` can be selected only when `i` is the first of its row (0, 9, 18) or the one before it has a level.
- All of this works when Construction is opened from the Codex: the game blocks finish and buy while `OptLacc[34]` is 1, and the Codex entry for Construction sets it to 0 (game code).
- **The clock** is the board's (#463): build rate is paid every second on the screen, every 11 s elsewhere, and for time away. The four slots gained the same 2.72e19 an hour over three days, time away included, within a few percent.
- Unlike a Flag, a Building fills wherever the player is.

**Need** (build rate x hours, `TowerBuildReq`), `L` the level now:

```
3D Printer:  2 x (L+1)^2 x 1.3^(L+1)
the others:  base x growth^L
```

**Price** (`TowerSaltCost`), in the Building's salt:

```
floor( max(0.2, 1 - (0.1 + (CC - 1) / 100)) x salt x (L + 1) )      CC = Cost Cruncher's level, 1 or more
```

At level 60, its cap, Cost Cruncher makes this x0.31. `TowerMatCost` still exists, but every Building's second material is `Blank` with amount 0, so it never asks for anything.

## Salts

- Counted from the open character's **inventory and storage**, and taken from both. Salts still in the Refinery's boxes do not count.
- **Salts are shared.** The Refinery takes each salt out of storage to make the next one (salt 1 for 2, and so on to 5 for 6), and Salt Lick upgrades are paid in salts too. So a kind can stand near 0 in storage for good.
- The Refinery cannot be opened from the Codex: it is not among the 14 entries. Emptying its boxes means going to World 3.

| Salt | Pays | In inventory and storage | In its Refinery box (its own units) |
|---|---|---|---|
| `Refinery1` | 0, 1, 9, 10, 18, 19 | **77** | 999,876 |
| `Refinery2` | 2, 3, 4, 11, 12, 20, 21 | 10,088,508 | 791,600 |
| `Refinery3` | 5, 6, 7, 13, 14, 22, 23 | **0** | 200,590 |
| `Refinery4` | 15, 24 | **21** | 347,334 |
| `Refinery5` | 16, 25 | 1,542,656 | 8,487 |
| `Refinery6` | 8, 17, 26 | 441,079 | 0 |

How many salts a box gives when emptied (`Refinery("RewardPct")`) was not worked out: **unknown**. Only the open character's inventory was counted. All six unpaid levels need salts 1, 3 and 4, the three that are missing.

## The Buildings

"Cap" is this account's. "Price" is the next level's, at x0.31.

| `i` | Building | Level | Cap | Base need | Growth | Salt x | Price | What a level gives |
|---|---|---|---|---|---|---|---|---|
| 0 | 3D Printer | 11 | 11 | - | 1.3 | 1 x3 | - | One more character can print |
| 1 | Talent Book Library | 201 | 201 | 200 | 1.18 | 1 x6 | - | +5% checkout speed |
| 2 | Death Note | 51 | 51 | 2,250 | 1.23 | 2 x10 | - | +2% base Multikill |
| 3 | Salt Lick | 11 | 11 | 12,000 | 2 | 2 x20 | - | One more Salt Lick upgrade |
| 4 | Chest Space | 25 | 25 | 25,000 | 1.27 | 2 x25 | - | +2 storage slots |
| 5 | Cost Cruncher | 60 | 60 | 60,000 | 1.106 | 3 x20 | - | -1% salt price of every Building |
| 6 | Trapper Drone | 50 | 50 | 100,000 | 1.95 | 3 x30 | - | About +1% critters from traps |
| 7 | Automation Arm | 5 | 5 | 150,000 | 4 | 3 x50 | - | One more automatic system |
| 8 | Atom Collider | 200 | 200 | 5e7 | 1.14 | 6 x10 | - | +0.1% in the atoms' price divisor |
| 9 | Pulse Mage | 142, built | 280 | 5 | 1.365 | 1 x2 | 88 | +15% own damage |
| 10 | Fireball Lobber | 146, built | 280 | 100 | 1.33 | 1 x4 | 182 | +20% own damage |
| 11 | Boulder Roller | 172, full | 280 | 700 | 1.276 | 2 x4 | 214 | +25% own damage |
| 12 | Frozone Malone | 185, full | 280 | 5,000 | 1.246 | 2 x7 | 403 | +1.5 range |
| 13 | Stormcaller | 166, built | 280 | 40,000 | 1.23 | 3 x5 | 258 | +30% own damage |
| 14 | Party Starter | 167, built | 280 | 125,000 | 1.222 | 3 x9 | 468 | +4% range |
| 15 | Kraken Cosplayer | 171, built | 280 | 400,000 | 1.22 | 4 x7 | 373 | +3% spawn rate |
| 16 | Poisonic Elder | 185, full | 280 | 1e6 | 1.21 | 5 x10 | 576 | +15% own damage |
| 17 | Voidinator | 104 | 280 | 3.5e6 | 1.4 | 6 x20 | 651 | +0.7 range |
| 18 | Woodular Shrine | 310 | 310 | 10 | 1.16 | 1 x2 | - | +10% own level-up rate (every shrine) |
| 19 | Isaccian Shrine | 304, built | 310 | 250 | 1.15 | 1 x5 | 472 | the same |
| 20 | Crystal Shrine | 310 | 310 | 1,000 | 1.13 | 2 x4 | - | the same |
| 21 | Pantheon Shrine | 310 | 310 | 7,500 | 1.115 | 2 x7 | - | the same |
| 22 | Clover Shrine | 210 | 210 | 40,000 | 1.11 | 3 x5 | - | the same |
| 23 | Summereading Shrine | 210 | 210 | 200,000 | 1.106 | 3 x10 | - | the same |
| 24 | Crescent Shrine | 210 | 210 | 2e6 | 1.106 | 4 x12 | - | the same |
| 25 | Undead Shrine | 210 | 210 | 7e6 | 1.1 | 5 x14 | - | the same |
| 26 | Primordial Shrine | 210 | 210 | 6e7 | 1.09 | 6 x10 | - | the same |

All of it is game code. Most own bonuses count from level 1 up, so `(level - 1) x` the number.

**On top of its own bonus:**

- **Wizard towers, price in Worship**: each level also makes that tower cheaper to upgrade there, 1.4 to 1.7% a level (Voidinator 0.8%), down to 5% of the price. All but Voidinator are at that floor from about level 58 to 70. Voidinator reaches it at 120.
- **Wizard towers, damage**: every tower level above 50 gives **all** towers +2% damage (Carbon atom, if owned).
- **Shrines above 200** each give an account bonus per level (Dancing Coral): Woodular +2% daily Reef Coral, Isaccian +5% Spelunking power, Crystal +3% amber, Pantheon +4% Class EXP multiplier, Clover +3% Research EXP, Summereading +5% Minehead damage and money, Crescent +1% Lumi. The last two say "who knows".
- **The total of all 27 levels** (Construction Mastery, from Rift 40). It is 4,336 now:

  | From total | Gives |
  |---|---|
  | any | +1% Refinery speed per 10 levels |
  | 500 | +35 Trapper Drone cap |
  | 750 | +2% damage per 10 levels above |
  | 1,000 | +100 Library cap |
  | 1,250 | **+5% build rate per 10 levels above**, added to the other percent sources of each Player cog |
  | 1,500 | +100 cap for every shrine |
  | 2,500 | +30 cap for every wizard tower |

  The game adds the total up **only on a map load**. Achievements ask for totals of 50, 250 and 900; the Tome counts it too.

So with nearly all else capped, **any level is worth the same to the total**, and the cheapest level in build rate buys it soonest.

## Caps

Base cap, plus:

| Buildings | Base | Raised by | Now |
|---|---|---|---|
| Library | 101 | mastery 100 | 201 |
| Trapper Drone | 15 | mastery 35 | 50 |
| Wizard towers | 50 | 2 x Carbon atom level (50: +100), mastery 30, Gambit bonus 9 (+100) | 280 |
| Shrines | 100 | mastery 100, Sushi Station bonus 58 (+10), Menagerie boost 5 (0), Dancing Coral (+100 each) | 310 for the first four, 210 for the rest |
| The others | in the table | nothing | the same |

- Gambit 9 is **derived**: tower levels of 185 are above 180, the cap without it. Sushi 58 is **derived** the same way from 310 and 210.
- **Dancing Coral** is `Spelunk[4][6]`, 4 now: it raises the shrines in order, so the next is Clover.
- A higher Carbon level, if the atom's own cap rises, is 2 more each.

## Trimmed slots

**Build slots** = `2 + GemItemsPurchased[117] (4) + ceil(Tasks[2][2][0] / 2) (4, so 2)` = **8**, the most there are places for.

**How much faster**: `(3 + 15 x Nitrogen atom level / 100) x (1 + 75 x legend talent 33 / 100)`: `(3 + 7.5) x 2.5` = **26.25**. **Verified**: #463 measured 26.2529 against the board's build rate, 26.250 after one common payment is taken off. Every Build slot gets the full build rate, Trimmed or not.

**How many**: the first N, at most 8.

| Source | Where | Gives | Here |
|---|---|---|---|
| Nitrogen atom | `Atoms[6]` above 0 | 1 | yes (50) |
| Legend talent "Inevitable Builder" | `Spelunk[18][33]` above 0 | 1 | yes (2 of 2) |
| Gambit bonus 9 | Gambit points | 1 | yes (derived) |
| Event Shop 14 "Golden Square" | `n` in `OptLacc[311]` | 1 | yes |
| Sapphire Rhinestone (lab jewel 3) | connected in the lab | 1, or 2 with all four blue jewels connected | **unknown** |
| Minehead bonus 18 | `Research[7][4]` above 18 | 1 | **missing** (12) |

So **4 for sure**, and the Saves show slots 0 to 3 at the Trimmed rate. 5 or 6 if the jewel is connected: it is owned and switched on, but a Save does not say if the lab line reaches it. (With a strong enough Spelunker Obol the formula could give 3; not worked out.) A look at the screen settles it: Trimmed places have another picture (`ConLoadout2`, against `ConLoadout0`).

A Trimmed slot does 26 times the work of a plain one, so four Trimmed slots do 96% of what eight slots can. Slots past the Trimmed ones matter only for Buildings with a small need.

## The Yellow Jellyfish

While the **8th** Build slot exists and is empty, `Menagerie[0][15]` gains that slot's rate (Trimmed if the 8th slot is). Each time the total passes `1e5 x max(3.2, 8 - 0.15 n)^n`, `n` the bonuses taken so far, the player picks one in the Menagerie. The total is not spent.

| Pick | Each gives | Stored in |
|---|---|---|
| Build rate | **+25%** | `Menagerie[0][11]` |
| Construction EXP | +15% | `Menagerie[0][12]` |
| Flaggy rate | +10% | `Menagerie[0][13]` |
| Lumi | +3% | `Menagerie[0][14]` |

It needs Menagerie unlock 12, and **this account does not have it** (`Menagerie[2][12]` is 0), so the 8th slot is free for a Building today. At this account's rate the first picks would come at once.

## The account now

Trimmed rate 2.72e19 an hour.

| Slot | Building | Progress / need | State |
|---|---|---|---|
| 1 | Boulder Roller | 3.51e21 / 1.13e21 | full, surplus being lost |
| 2 | Voidinator | 3.51e21 / 5.51e21 | about 73 hours left |
| 3 | Poisonic Elder | 3.51e21 / 2.07e21 | full, surplus being lost |
| 4 | Frozone Malone | 3.51e21 / 2.34e21 | full, surplus being lost |
| 5 to 8 | empty | - | - |

- The three full ones can be finished **and paid** today: salts 2 and 5 are there.
- Unpaid: 9, 10, 13, 14, 15, 19, for want of salts 1, 3 and 4.
- No level changed in the Saves of these three and a half days. About 180 hours of Trimmed work have been lost.

Hours in one Trimmed slot at today's rate, for the level after the ones already built:

| Building | Next level | Level after 30 days alone in a slot | At 10 times the rate |
|---|---|---|---|
| Stormcaller | 2 | 189 | 200 |
| Party Starter | 2 | 190 | 201 |
| Pulse Mage | 4 | 156 | 163 |
| Fireball Lobber | 6 | 160 | 168 |
| Kraken Cosplayer | 11 | 185 | 197 |
| Boulder Roller | 41 | 179 | 187 |
| Poisonic Elder | 76 | 190 | 200 |
| Frozone Malone | 86 | 190 | 198 |
| Voidinator | 203 | 106 | 112 |

(Boulder Roller, Poisonic Elder, Frozone Malone and Voidinator: the level they are at now.) Isaccian Shrine's last five levels take about 200 hours together. The towers' cap of 280 would take 1e10 hours and more: treat them as endless.

Ten times the build rate buys 6 to 12 more levels in a month. That is the size of what the Cog board can do for the Buildings.

## No auto-build

Every write to `Tower` in N.js was listed. Outside the clicks above there is only the payment of build rate, the makers, and set-up. The Automation Arm's switches (`Lab[16]`) are for the forge, food, the anvil and the library.

## Not checked

- Nothing was clicked, so the finish and buy steps are game code, not seen.
- The Trimmed count above 4.
- What a Refinery box gives, and salts held by other characters.
- `Shrine[s][5]`.

## For other tickets

- **#466**: the button, the slots (`x` 161 to 756, 75 wide, `y` 393 to 452) and the 9 by 3 grid of Buildings (`x` from 9, 85 wide; `y` from 62, 104 high) in game pixels.
- **#470**: build rate buys little here: each tower's need grows 21 to 40% a level.
- **#471**: the ranking. By the total, the cheapest next level first. A slot swap costs only clicks.
- **#472**: a level needs a visit when it is full. And salts 1, 3 and 4 have to come out of the Refinery first, in World 3, which the map leaves out.
