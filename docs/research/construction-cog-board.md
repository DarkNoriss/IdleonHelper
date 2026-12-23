# Research: what the Save holds for the Cog board, and what every Cog does

Research for wayfinder ticket #463 (map #462). Raw material for `docs/game-data/construction.md`.

## Sources and versions

- **N.js**: the installed Steam game, `resources/app.asar` (file dated 2026-12-20), `distBuild/static/game/N.js`, read 2026-12-23. `WS` is `_customBlock_WorkbenchStuff`; `WS2` is `_customEvent_WorkbenchStuff2` of `ActorEvents_481` (the Construction screen); `_GenINFO` is that actor's list.
- **ITB**: IdleonToolbox at `62db782f00`, `parsers/world-3/construction.ts` and its tests. Used as a cross-check only.
- **Save**: the supervisor's Local save (written 2026-12-23) and 17 Saves of the same day saved by other sessions, all read-only.

Confidence: **verified** = the formula reproduces a number the running game wrote to its own Save. **game code** = read in N.js. **guess** and **unknown** as stated. The game window was not used, so no total was compared with the number on the screen; see [Check](#check-against-the-running-game).

## Short answer

1. The Save holds all a planner needs: the names (`CogO`), the numbers (`CogM`), what is unlocked (`FlagU`) and where the Flags stand (`FlagP`).
2. **Every Flag gets the whole Flaggy rate.** Four Flags fill four times as much as one. A Flag's place matters only through its price and through Cogs with `j`.
3. **A Player cog's stored numbers are finished products.** `a` and `c` already hold the Small cogs and other multipliers. `b` even holds the boosts of the neighbours it had and the board's EXP percent. Our parser applies those two again.
4. A Player cog is about 10^11 times any other Cog on this account, so a board for build or Flaggy rate is about boosting two or so Player cogs. Yang Cogs (`CogY`) no longer boost the Flaggy rate.
5. **Small cogs do come daily**, one or more a day, straight into the spare Cogs. With no free spare place that day's are lost. The map said no daily limit was found; this is the "daily" part.

## The Save

`CogO`, `FlagU`, `FlagP` are JSON strings of lists; `CogM` is a JSON string of an object with only the non-empty places (178 of 252 here).

| Key | Type | Meaning | Confidence |
|---|---|---|---|
| `CogO[0..95]` | string | The Cog on the board, 12 wide, row by row from the top left. `Blank` is empty | verified (rates) |
| `CogO[96..107]` | string | Characters making Cogs, 3 for each of the 4 makers. Only `Player_<name>` | game code |
| `CogO[108..227]` | string | Spare Cogs, 8 pages of 15 (3 wide). Usable: the first `CogSlots` (below) | game code |
| `CogO[228..239]`, `[240..251]` | string | Left and right **Side column**, top to bottom. Only `CogSm...` | game code |
| `CogM[i].a` | number, per hour | Build rate | verified |
| `CogM[i].b` | number, per hour | Construction EXP. Player cogs only. **After** all boosts of its place at the last refresh | verified |
| `CogM[i].c` | number, per hour | Flaggy rate | verified |
| `CogM[i].d` | % | Adds to the board's EXP percent | verified |
| `CogM[i].e` | % | Boosts the build rate of the Cogs in its shape | verified (Yang, Excogia) |
| `CogM[i].f` | % | Boosts the EXP of the Player cogs in its shape | verified |
| `CogM[i].g` | % | Boosts the Flaggy rate of the Cogs in its shape | game code |
| `CogM[i].h` | string | The shape: `adjacent`, `diagonal`, `left`, `right`, `up`, `down`, `row`, `column`, `corners`, `around`, `everything` | game code |
| `CogM[i].i` | - | Never saved: used in memory for a Flag's fill rate | game code |
| `CogM[i].j` | % | Boosts the fill of the **Flags** in its shape | game code |
| `CogM[i].k` | % | "Nothing, sorry": no use found | game code |
| `CogM[i].l` | 1 | Marks a Yin Cog | game code |
| `FlagU[0..95]` | number | Cog slot on the board: `-11` unlocked, else progress | game code; no locked one here |
| `FlagU[96..107]`, `[108..119]` | number | The same for the left and the right Side column | verified |
| `FlagU[120..251]` | 0 | Padding: the game fills the list up to 252. No use found | game code |
| `FlagP[0..3]` | int | Where the Flags stand, an index of `FlagU`; `-1` not placed. The list is 24 long, the game uses 4 | verified |

A Small cog has **no `CogM` entry** (all numbers come from its name), so a reader of `CogM` alone sees its place as empty. 36 of the spare Cogs on this account are Small cogs.

**The Side column index differs**: place `k` (0 to 23) is `CogO[228 + k]` but `FlagU[96 + k]`. Index 96 to 107 is a maker in `CogO` and a left Cog slot in `FlagU`.

Also read: `GemItemsPurchased[115]` (Zen Cogs), `[116]` (spare places), `[118]` (Fluorescent Flaggies); `Lv0_<char>[8]` (Construction level); `Tower[62..65]` (makers, #465); `Research[0][89]` (Side columns unlocked at level 1).

**Spare places**: `CogSlots = min(120, 23 + 4 x GemItemsPurchased[116] + bribe 16 + vial CogInv)` (game code).

## Shapes

Columns to the right, rows down, `X` the Cog. Cells off the board are lost. Nothing wraps and nothing reaches a Side column (game code, `CogMatrices`; same as our `getBoostedCoords`).

| `h` | Boosts |
|---|---|
| `adjacent` | The 4 beside it |
| `diagonal` | The 4 touching corners |
| `left`, `right`, `up`, `down` | A block of 6 on that side: 2 deep, 3 wide |
| `row`, `column` | The other 11 / 7 in the line |
| `corners` | 4 places, 2 across and 2 down from it |
| `around` | A diamond of 12: all within 2 steps |
| `everything` | The other 95 |

Boosts on one place **add up**, then multiply that Cog's own number once: `a x (1 + sum of e / 100)`, and the same for `b` with `f`, `c` with `g`, a Flag with `j`. `d` is never boosted.

## The catalogue

The name's fourth character is the tier. A name never decides a number except for Small cogs.

| Name | In game | Comes from | Adds | Boosts |
|---|---|---|---|---|
| `Player_<name>` | Player cog | A character | `a`, `b`, `c` | - |
| `Cog0..` | Nooby | Maker 1 | `a`, `c`, `d` | 10%: `adjacent` or `diagonal`; `e` 5 to 10 |
| `Cog1..` | Decent | Maker 2, takes characters above level 14 | same | 25%: also `up` `down` `left` `right`; `e` (70%) or `g`, 8 to 15 |
| `Cog2..` | Superb | Maker 3, above 39 | same | 10%: also `row` `column`; `e` (65%), `g`, `f` or `k`, 12 to 40 |
| `Cog3..` | Ulti | Maker 4, above 69 | same | 10%: `up` `down` `left` `right` `row` `column` `corners`; `e` (50%), `g`, `f` or **`j`**, 20 to 65 |
| `CogCry0..5` | Topaz, Ruby, Amethyst, Garnet, Emerald, Bluegem | A Jewel Cog: collecting an Ulti with 5 or more waiting, a few a day (#465) | `a`, `d` | `row` or `column`; `e` or `f`, `30 to 40 + 23 x tier number` (Ruby is 1). Topaz: never |
| `CogZA00..03` | Yin; "Excogia!!!" when joined | Gem shop, Zen Cogs, one piece per purchase in turn | `a`, `c`, `d` | only joined, below |
| `CogY` | Yang | Gem shop, Zen Cogs, one per purchase | - | `around`: `e` and `f` |
| `CogSm_<n>`, `CogSma<n>`, `CogSmb<n>` | Tiny T`n+1` Flaggy, Build, XP Cog | Daily | below | - |

- **Name endings** of tiers 0 to 3: `A00` plain, `A1` Average, `A2` Spur, `A3` Stacked, `A4` Deckered, `B0` Double, `B1` Trips, `B2` Trabble, `B3` Quad, `B4` Penta; `ad` Adjay, `di` Diggle, `le` Leff, `ri` Rite, `up` Uppy, `do` Downer, `ro` Rowow, `co` Collumm, `cr` Omni (the only cog with `corners`). The images also hold `Cog0A0`, `1A0`, `2A0`, `3A0`.
- **What a made Cog adds** (game code). It has 2 or 3 parts from makers 1 and 2, 3 or 4 from makers 3 and 4 and for Jewels. A part is worth `B x random`, random from 0.4 up to 1.5, 2 or 3, with `B = 3^min(3.4, m) + 0.25 x (L/3 + 0.7)^(1.4 + 0.05m)`, `m` 0 to 3 for the makers and 4 for a Jewel, `L` the best Construction level of all characters. Each part `x` becomes `a += x` (68%), `c += x^0.8` (20%, never on a Jewel) or `d += max(2, floor(x^0.4 + 10 log10 x - 5))` (the rest). So Cogs get better with the best level, and old ones do not.
- **Yang**: `e = floor(50 + 120 x L/(L + 80))`, `f = floor(50 + 160 x L/(L + 80))` (**verified**: 167 and 207 at L 4481). Set again for every Yang when Construction opens. The shop gives a new one `e 40, g 40`; opening the screen deletes `g`.
- **Yin**: with `k = 0, 1, 2, 3` at L from 0, 15, 40, 70: `n = 2.5 x (3^k + 0.25 x (L/3 + 0.7)^(1.4 + 0.05k)) x (1.5 + 0.5k)`; `a = floor(n)`, `c = floor(n^0.8)`, `d = max(2, floor(n^0.4 + 10 log10 n - 5))` (**verified**: 156305, 14294, 166). Set again on each map load.
- **Excogia**: `CogZA00` with `01` right of it, `02` below and `03` below right. All four pieces then get `everything`, `e 1.25` and `f 20`; so one set gives every other Cog +5% build and +80% Player EXP, each piece three quarters of that. Any other placing gives nothing. The game strips and sets this at every refresh, so the Save is right for the present layout and wrong for a planned one.
- Yin, Yang and Player cogs cannot be trashed.

**Small cogs.** Percent = `round(base x (25 + 25 n^2) x (1 + n/5))`, base 2 Flaggy (`_`), 4 build (`a`), 1 EXP (`b`), `n` the number in the name:

| Tier shown | `n` | Flaggy % | Build % | EXP % |
|---|---|---|---|---|
| T1 | 0 | 50 | 100 | 25 |
| T2 | 1 | 120 | 240 | 60 |
| T3 | 2 | 350 | 700 | 175 |
| T4 | 3 | 800 | 1,600 | 400 |
| T5 | 4 | 1,530 | 3,060 | 765 |
| T6 | 5 | 2,600 | 5,200 | 1,300 |
| T7 | 6 | 4,070 | 8,140 | 2,035 |
| T8 | 7 | 6,000 | 12,000 | 3,000 |
| T9 | 8 | 8,450 | 16,900 | 4,225 |
| T10 | 9 | 11,480 | 22,960 | 5,740 |
| T11 | 10 | 15,150 | 30,300 | 7,575 |

The cogs of one kind **add up over both columns**, then `1 + sum/100` multiplies. T11 needs Menagerie unlock 21. The kind is random, a third each; the tier starts at 0 (or 1 or 2 by square 69 and a Jelly bonus) and goes up one while a coin flip succeeds.
**Per day**: `(1 + Sushi bonus 40) x max(1, 1 + Event Shop 39)`, from the day square 89 of the Research Grid has a level. Each takes the first empty spare place; none is made without one.

## Formulas

`L_p` is the character's own Construction level.

```
ExtraBuild  = (1 + small build/100) x (1 + Companion 157/100) x (1 + 25 x Menagerie[0][11]/100) x max(1, Outpost 0)
ExtraFlaggy = (1 + small Flaggy/100) x (1 + square 89/100) x (1 + 10 x Menagerie[0][13]/100) x (1 + 10 x card w7b3 level/100)
ExtraEXP    = (1 + small EXP/100) x (1 + 15 x Menagerie[0][12]/100)

p.speed = 3 x (L_p/2 + 0.7)^1.6 x (bubble, stamps, post office, guild, vials, ... : PlayerBuildSpd)
p.a = p.speed x ExtraBuild
p.c = p.speed^0.85 / 1.5 x ExtraFlaggy
p.b0 = (p.speed^0.7 / 2 + 2 + 6 L_p) x (EXP sources of that character) x ExtraEXP
```

Board totals, over places 0 to 95:

```
build rate   = sum of a x (1 + e boosts/100)
Flaggy rate  = sum of c x (1 + g boosts/100) x (1 + 0.5 x GemItemsPurchased[118])
D            = sum of d                       (on the screen: D x ExtraEXP, as "%")
p EXP        = p.b0 x (1 + f boosts/100) x (1 + D/100)    -> stored as CogM.b
```

- **What each total does.** Build rate goes to every Build slot in full (#464). Flaggy rate goes to **every Flag in full**: a Flag gains `Flaggy rate x (1 + j boosts/100)` an hour. EXP goes to each Player cog by itself.
- **EXP is also earned while making Cogs**: places 96 to 107 get `p.b0 x (1 + D/100)`, only without neighbour boosts. Spare characters get none.
- **EXP by class**: on this account the four characters of a class numbered under 18 (beginners and warriors) get about 7.7 times the EXP of the others at the same speed. The code gives them the bubble that passes its bonus on (`Opassz`) only then.
- The character being played uses another formula than the same character idle, so its `b` depends on who was played at the refresh.
- **The refresh** (`WS2` "m") works out all Player cogs, Excogia and totals again. It runs on: a map load, opening the Cog tab, a Cog moved, trashed or collected, a Flag placed or taken away. Nothing else was found, so a level gained or a bonus bought does **not** raise the rates until one of these. The Saves show such a jump: the same board, Flaggy rate +0.03%.
- **The clock**: rates are paid every second on the Construction screen, every 11 s elsewhere. Time away is added to the same clock and paid at the rates then current. Whether an AFK rate cuts it first is **unknown**.

## Flags

- **Price**: board `25 x FlagReqs[i]`, the same in all four quarters. Top left quarter, from the edge:

  | | col 1 | 2 | 3 | 4 | 5 | 6 |
  |---|---|---|---|---|---|---|
  | row 1 | 2.5e8 | 5e7 | 1.75e7 | 300,000 | 100,000 | 31,250 |
  | row 2 | 5e7 | 1e6 | 187,500 | 8,750 | 1,500 | 625 |
  | row 3 | 1.75e7 | 312,500 | 15,000 | 225 | 25 | 25 |
  | row 4 | 2.5e6 | 50,000 | 3,250 | 100 | 25 | 25 |

  The 4 by 4 in the middle is open from the start.
- Side column place `n` (0 to 23, left column first): `5e6 x (1 + min(9, 9n) + max(0, 10(n - 1))) x 4^n`: 5e6, 2e8, 1.6e9, 9.6e9, 5.1e10 ... 2.6e20 (20th), 1.1e21, 4.6e21, 1.9e22, 8.1e22 (24th).
- 4 Flags at once. Any locked place can take one, no neighbour needed. Taking a Flag away **keeps** its progress.
- **A full Flag unlocks only while the Cog tab is open.** Elsewhere it keeps filling past its price, and the surplus is lost. A Script must open the tab to finish a Flag, and move the Flag on.
- **`j`** is the only thing near a Flag that speeds it up. Only an Ulti Cog can have it, and it works only on the board: Side column places are outside every shape.

## Our parser (`src/parsers/construction.ts`)

Wrong:

1. **Player EXP is counted twice.** It takes `b` as a base and multiplies by the `f` boosts, `D` and the EXP Small cogs, but the stored `b` holds all of them. The number shown is far too high, and a Player cog that stood in a good place when saved is valued above one that did not. The base is `b / ((1 + f boosts/100) x (1 + D/100))` for the saved layout.
2. The comment that build and Flaggy Small cogs work "through a separate mechanism" that the totals do not show is wrong: they are inside each Player cog's `a` and `c`. A plan that changes Side columns must scale those.
3. `getPosition` calls 228 and up a spare Cog, and `FlagU[96..107]` becomes places of the makers. Only 0 to 95 are right.

Missing:

4. `j`: read, but no score uses it.
5. Small cogs outside the columns, and that a spare place that looks empty may hold one: Cogs are read from `CogM` alone, without the names.
6. Side column Cog slots and Flags, and the price of any Cog slot.
7. Menagerie in the EXP percent (0 on this account).
8. Excogia: right while it stays put, since the boost is in the Save. Loose pieces are never joined, and a joined set is locked in place (`fixed`).

Right, checked against the game's code: shapes, adding boosts, build and Flaggy totals, Small cog percent, the gem upgrade.

## Check against the running game

| What | Formula | The game's own Save |
|---|---|---|
| Flaggy rate, board of 2026-12-23, over 18,091 s | 1.585659e16 | 1.58583e16 on **each** of 4 Flags (x1.00011; one payment is 11 s) |
| Build rate, same time | 1.03775e18 | x26.2529 in Trimmed slots; without the same 0.01%: 26.250 = the Trimmed factor, read as a constant, not computed here |
| Yang and Yin numbers at level 4481 | 167, 207; 156305, 14294, 166 | the same |
| `c / a^0.85` over 11 characters | one constant | 14.83855626 for all |
| `b` without `f` and `D`, over `a^0.7`, same class group | equal | 3037.35 on the board (f +3046%), 3037.07 off it; the rest is the `2 + 6 L_p` term |

Fourteen other pairs of Saves, most only minutes apart, give 0.96 to 1.004, about what an 11 s payment explains. In one pair (4,820 s) the Flags got 1.5% less than the Buildings did; why is **unknown**.
**Not checked**: the three totals drawn on the screen (`_GenINFO[12]`, the same numbers these rates use), `g`, `j`, `k`, and the parts of `PlayerBuildSpd` and `PlayerConExp` one by one. ITB states it checked those two against the running game on 2026-10-11.

## Read on the way, for other tickets

- **#465**: Small cogs per day and the lost ones, above. A Jewel Cog needs Super Bit 33, 5 or more waiting at maker 4, and less than `1 + legend talent 18` taken today (`OptLacc[414]`); it sets that maker's progress to 0.
- **#466**: dragging onto a taken place swaps. A Small cog and a normal Cog never swap; a maker takes only a character above its level. `OptLacc[517]` holds the display mode (none, build, Flaggy, EXP) that prints every Cog's boosted number on the board: a way to check a layout from the screen.
- **#469**: all 96 places are open here and 19 of 24 Side column places; places 20 to 23 have Flags.
- **#470**: with Yang's `g` gone, only `g` Cogs (Decent to Ulti) raise the Flaggy rate by place. The present board has none, so its Flaggy rate is just that of its two Player cogs.
