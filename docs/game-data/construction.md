# Construction (World 3)

What the Save holds for the **Cog board**, its **Side columns**, the makers of new Cogs, the **Flags** and the **Buildings**, what every kind of **Cog** does, and the game's formulas. Read by `parseConstructionSave` in `src/parsers/construction-save.ts`; what the dashboard needs of it by `parseConstructionDaily` and, for the salts that Building levels wait for, `parseConstructionPayments` there; how many Cogs wait at a maker is `src/shared/construction/makers.ts`. The rules are beside it: the Cog board in `rules.ts`, who belongs on it in `characters.ts` and `seats.ts`, Cog slots and Flags in `cog-slots.ts`, Surplus Cogs in `surplus.ts`, the Spare places in `spare-places.ts`, the drags of a planned board in `cog-drags.ts`, the three totals beside the board in `totals.ts`, a board written down in `kept-board.ts`, what is left to the player in `left-to-player.ts`, and the Buildings (need, price, highest level, Building order, Build slots) in `buildings.ts`. Format: [README](README.md).

## Sources

- **N.js**: the installed Steam game's `resources/app.asar` (dated 2026-12-20), `distBuild/static/game/N.js`, read on 2026-12-23 for #463, #464 and #465 and on 2026-12-24 for #508. Construction is `_customBlock_WorkbenchStuff`; its screen is `ActorEvents_481`.
- **Saves**: about 35 Saves of one account, 2026-12-20 to 2026-12-23. `verified` here means that a formula gives a number the running game wrote to its own Save, or that the Saves show the state.
- **Screens**: the Construction screens seen live on 2026-12-23 (#466).
- **ITB**: IdleonToolbox at commit `62db782f00`, `parsers/world-3/construction.ts`. A cross-check only.
- **Idleoneer**: "Game model v1.27", its scripts read on 2026-12-23 (#467). A cross-check only.
- Research write-ups, on the branches `research/construction-cog-board`, `-buildings`, `-new-cogs`, `-outside-tools` and `-screens`.

No total was compared with the number on the screen, and no Building was finished or bought, no Cog collected or trashed.

## Cogs and Cog slots

`CogO`, `FlagU` and `FlagP` are JSON strings of lists. `CogM` is a JSON string of an object with only the places whose Cog has numbers.

| Key                            | Type / unit      | Meaning                                                                                                                            | How we know                                                            | Confidence | Checked    |
| ------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- | ---------- |
| `CogO[0..95]`                  | string           | The Cog on the **Cog board**, 12 a row from the top left; `Blank` for a free place. Names: [every kind of Cog](#every-kind-of-cog) | The rates follow from it                                               | verified   | 2026-12-23 |
| `CogO[96..107]`                | string           | Characters making Cogs, 3 for each of the 4 makers. Only `Player_<name>`                                                           | N.js; the makers' progress rises by their characters' speed            | verified   | 2026-12-23 |
| `CogO[108..227]`               | string           | **Spare places**, 8 pages of 15, 3 a row. The account can use only the [first few](#spare-places)                                  | N.js                                                                   | game code  | 2026-12-23 |
| `CogO[228..239]`, `[240..251]` | string           | Left and right **Side column**, from the top. Only Small cogs (`CogSm...`)                                                         | N.js                                                                   | game code  | 2026-12-23 |
| `CogM[p].a`                    | number, per hour | Build rate of the Cog in place `p` of `CogO`                                                                                       | The Build slots gained what the formula gives                          | verified   | 2026-12-23 |
| `CogM[p].b`                    | number, per hour | Construction EXP. Player cogs only                                                                                                 | Equal for characters of one class group once `f` and `D` are taken off | verified   | 2026-12-23 |
| `CogM[p].c`                    | number, per hour | **Flaggy rate**                                                                                                                    | Each of 4 Flags gained it within 0.01% over 5 hours                    | verified   | 2026-12-23 |
| `CogM[p].d`                    | number, %        | Adds to the board's EXP percent `D`                                                                                                | As `b`; the Yin number                                                 | verified   | 2026-12-23 |
| `CogM[p].e`                    | number, %        | Boosts the build rate of the Cogs in its shape                                                                                     | The build rate follows from it (Yang, Excogia, Jewel Cogs)             | verified   | 2026-12-23 |
| `CogM[p].f`                    | number, %        | Boosts the EXP of the Player cogs in its shape                                                                                     | As `b`                                                                 | verified   | 2026-12-23 |
| `CogM[p].g`                    | number, %        | Boosts the Flaggy rate of the Cogs in its shape                                                                                    | N.js; no Cog of the account has it                                     | game code  | 2026-12-23 |
| `CogM[p].h`                    | string           | Its shape, the places it boosts: [Shapes](#shapes)                                                                                 | N.js, `CogMatrices`                                                    | game code  | 2026-12-23 |
| `CogM[p].i`                    | -                | Never saved. The game uses it in memory for a Flag's fill rate                                                                     | N.js                                                                   | game code  | 2026-12-23 |
| `CogM[p].j`                    | number, %        | Boosts the fill of the **Flags** in its shape                                                                                      | N.js; no Cog of the account has it                                     | game code  | 2026-12-23 |
| `CogM[p].k`                    | number, %        | "Nothing, sorry": no use found                                                                                                     | N.js                                                                   | game code  | 2026-12-23 |
| `CogM[p].l`                    | 1                | Marks a Yin Cog                                                                                                                    | N.js; on all 8 Yin Cogs and no other                                   | game code  | 2026-12-23 |
| `FlagU[0..95]`                 | number           | **Cog slot** on the board: `-11` open, else what Flags have put in                                                                 | N.js; all 96 are open here                                             | game code  | 2026-12-23 |
| `FlagU[96..107]`, `[108..119]` | number           | The same for the left and the right Side column                                                                                    | The Flags on 115 to 118 filled at the Flaggy rate                      | verified   | 2026-12-23 |
| `FlagU[120..251]`              | 0                | The game fills the list up to 252. No use found                                                                                    | N.js                                                                   | game code  | 2026-12-23 |
| `FlagP[0..3]`                  | int              | The Cog slot a Flag stands on, an index of `FlagU`; `-1` when it is not placed                                                     | The same Flags                                                         | verified   | 2026-12-23 |
| `FlagP[4..23]`                 | -1               | No use found: the game has 4 Flags (`TotalFlags`)                                                                                  | N.js                                                                   | game code  | 2026-12-23 |

Three traps:

- **A Side column's index differs.** Its place `k` (0 to 23) is `CogO[228 + k]` but `FlagU[96 + k]`. So 96 to 107 is a maker in `CogO` and a left Cog slot in `FlagU`.
- **A Small cog has no entry in `CogM`.** Read by `CogM` alone its place looks empty.
- **A field missing from an entry is 0.** A missing entry of any other Cog has not been seen; the parser calls its numbers unknown.

`CogO` holds the **characters' names**. The trimmer replaces them with `Hero1`, `Hero2`, ... in the Sample Save. The Save does not say which `Lv0_<char>` a name belongs to, and the envelope's `charNames` is always null in this app: that link is **unknown**. The app [guesses it from the build rates](#which-player-cog-is-which-character).

### A Player cog's numbers are already boosted

The game writes finished products, so never apply these boosts to them again:

- `a` and `c` hold the Small cogs of both Side columns and the other multipliers of `ExtraBuild` and `ExtraFlaggy` ([formulas](#formulas)).
- `b` holds the EXP Small cogs, the `f` boosts of its place **and** the board's `D`. For another layout take them off first: `b0 = b / ((1 + f boosts / 100) x (1 + D / 100))`, for the place it had. At a maker there are no `f` boosts, only `D`. Which of them an idle spare character's `b` holds was not checked: **unknown**.

They are as of the game's last **refresh**: a map load, opening the Cog tab, a Cog moved, trashed or collected, or a Flag placed or taken away. A level gained or a bonus bought changes them only then.

## Shapes

Columns to the right, rows down, seen from the Cog. A cell off the board is lost: nothing wraps, and nothing reaches a Side column (game code). Boosts on one place **add up**, then multiply that Cog's number once. `d` is never boosted.

| `h`                           | Boosts                                             |
| ----------------------------- | -------------------------------------------------- |
| `adjacent`                    | The 4 beside it                                    |
| `diagonal`                    | The 4 that touch its corners                       |
| `left`, `right`, `up`, `down` | The block of 6 on that side: 2 deep and 3 wide     |
| `row`, `column`               | The other 11 of the row, the other 7 of the column |
| `corners`                     | 4 places, each 2 across and 2 down or up from it   |
| `around`                      | 12 places: all within 2 steps                      |
| `everything`                  | The other 95                                       |

## Every kind of Cog

The start of the name says the kind. It never says a number, except for a Small cog. All of it is game code; what is `verified` is marked.

| Name in `CogO`                        | Kind                                                           | Comes from                                                      | Adds          | Shape and boost                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `Player_<name>`                       | **Player cog**                                                 | A character                                                     | `a`, `b`, `c` | None                                                                                                                                    |
| `Cog0...`                             | Nooby Cog                                                      | Maker 0                                                         | `a`, `c`, `d` | 10% have one: `adjacent` or `diagonal`; `e`, 5 to 10%                                                                                   |
| `Cog1...`                             | Decent Cog                                                     | Maker 1                                                         | `a`, `c`, `d` | 25%: also `up`, `down`, `left`, `right`; `e` (70% of them) or `g`, 8 to 15%                                                             |
| `Cog2...`                             | Superb Cog                                                     | Maker 2                                                         | `a`, `c`, `d` | 10%: also `row`, `column`; `e` (65%), `g`, `f` or the useless `k`, 12 to 40%                                                            |
| `Cog3...`                             | Ulti Cog                                                       | Maker 3                                                         | `a`, `c`, `d` | 10%: `up`, `down`, `left`, `right`, `row`, `column` or `corners`; `e` (50%), `g`, `f` or `j`, 20 to 65%. The only Cog that can have `j` |
| `CogCry0` to `CogCry5`                | **Jewel Cog**: Topaz, Ruby, Amethyst, Garnet, Emerald, Bluegem | In place of an Ulti Cog, a few a day: [Jewel Cogs](#jewel-cogs) | `a`, `d`      | `row` or `column`; `e` or `f`, 30 to 40% plus 23% times the number in the name. Topaz never has one                                     |
| `CogZA00` to `CogZA03`                | Yin Cog; **Excogia** when four are joined                      | Gem shop ("Zen Cogs"), one piece a purchase, in turn            | `a`, `c`, `d` | None alone. Joined: `everything`, `e` 1.25% and `f` 20%                                                                                 |
| `CogY`                                | Yang Cog                                                       | Gem shop ("Zen Cogs"), one a purchase                           | Nothing       | `around`; `e` and `f`                                                                                                                   |
| `CogSm_<n>`, `CogSma<n>`, `CogSmb<n>` | **Small cog** for the Flaggy rate, the build rate, the EXP     | By itself every day: [Small cogs](#small-cogs)                  | -             | One percent over the whole board                                                                                                        |

"Crystal Cog" is another word for a Jewel Cog. Player, Yin and Yang Cogs cannot be trashed. A Small cog and another Cog never swap places.

- **Name endings** of Nooby to Ulti Cogs: `A00` plain, `A1` Average, `A2` Spur, `A3` Stacked, `A4` Deckered, `B0` Double, `B1` Trips, `B2` Trabble, `B3` Quad, `B4` Penta. The shape's: `ad` Adjay, `di` Diggle, `le` Leff, `ri` Rite, `up` Uppy, `do` Downer, `ro` Rowow, `co` Collumm, `cr` Omni (`corners`).
- **Yang** at the best Construction level `L` of all characters: `e = floor(50 + 120 x L / (L + 80))`, `f = floor(50 + 160 x L / (L + 80))`. **Verified**: 167 and 207 at 4481. The game sets every Yang again when Construction opens. A new one comes with a `g` that is deleted then, so a Yang no longer boosts the Flaggy rate.
- **Yin**: with `k = 0, 1, 2, 3` from `L` 0, 15, 40 and 70 on, `n = 2.5 x (3^k + 0.25 x (L/3 + 0.7)^(1.4 + 0.05k)) x (1.5 + 0.5k)`; `a = floor(n)`, `c = floor(n^0.8)`, `d = max(2, floor(n^0.4 + 10 log10 n - 5))`. **Verified**: 156305, 14294 and 166 at 4481. Set again on each map load.
- **Excogia** needs `CogZA00` with `CogZA01` right of it, `CogZA02` below it and `CogZA03` below right. Then all four boost: together every other Cog +5% build rate and every Player cog +80% EXP. Any other placing gives nothing. The Save's `e`, `f` and `h` are for the present layout, and wrong for a planned one.

### Cogs from the makers

A Cog has 2 or 3 parts from makers 0 and 1, and 3 or 4 from makers 2 and 3 or as a Jewel Cog. A part is `x = B x random`, random from 0.4 up to 1.5, 2 or 3, with `B = 3^min(3.4, m) + 0.25 x (L/3 + 0.7)^(1.4 + 0.05m)`; `m` is 0 to 3 for the makers and 4 for a Jewel Cog, `L` the best Construction level of all characters. Each part becomes `a += x` (68%), `c += x^0.8` (20%, never on a Jewel Cog) or `d += max(2, floor(x^0.4 + 10 log10 x - 5))` (the rest). So Cogs made later are better, old ones stay as they are, and who made them does not matter. The boost percents depend on no level.

### Small cogs

They count only in a Side column. Percent of a Small cog with number `n`: `round(base x (25 + 25 n^2) x (1 + n / 5))`, `base` 2 for `_` (Flaggy rate), 4 for `a` (build rate), 1 for `b` (Construction EXP). The game shows it as tier `n + 1`. Those of one kind **add up over both columns**, then `1 + sum / 100` multiplies; which place does not matter.

| Tier shown | `n` | Flaggy % | Build % | EXP % |
| ---------- | --- | -------- | ------- | ----- |
| T1         | 0   | 50       | 100     | 25    |
| T2         | 1   | 120      | 240     | 60    |
| T3         | 2   | 350      | 700     | 175   |
| T4         | 3   | 800      | 1,600   | 400   |
| T5         | 4   | 1,530    | 3,060   | 765   |
| T6         | 5   | 2,600    | 5,200   | 1,300 |
| T7         | 6   | 4,070    | 8,140   | 2,035 |
| T8         | 7   | 6,000    | 12,000  | 3,000 |
| T9         | 8   | 8,450    | 16,900  | 4,225 |
| T10        | 9   | 11,480   | 22,960  | 5,740 |
| T11        | 10  | 15,150   | 30,300  | 7,575 |

- **A day**: `(1 + Sushi Station bonus 40) x (1 + Event Shop 39)`, made at the daily reset once Grid square 89 has a level (`TinyCogsPerDay`). **Verified**: 2 a day here.
- Each goes to the first free Spare place. **Without one it is lost.**
- The kind is random, a third each. The number starts at 0, or at 1 or 2 by square 69 and a Jelly Operator bonus, and goes up one while a coin flip succeeds. The most is 9, and 10 with Menagerie unlock 21.

### Spare places

`min(120, 23 + 4 x GemItemsPurchased[116] + 4 if bribe 16 is bought + vial 31)` (game code, `CogSlots`). The vial gives 1 a level times multipliers of other features that are not worked out here, so from these fields alone the number is a least one. A taken place proves that it and those before it can be used: in the Sample Save the last of the 120 is taken.

## New Cogs

`Tower` is a JSON string of a list; the makers' part of it:

| Key             | Type / unit | Meaning                                                        | How we know                                                 | Confidence | Checked    |
| --------------- | ----------- | -------------------------------------------------------------- | ----------------------------------------------------------- | ---------- | ---------- |
| `Tower[62..65]` | number      | Progress `P` of the makers: Nooby, Decent, Superb, Ulti        | All four gained their characters' speed times one factor    | verified   | 2026-12-23 |
| `OptLacc[414]`  | int         | Jewel Cogs collected since the daily reset, which sets it to 0 | 0 to 5 over a night with five Jewel Cogs, 0 after the reset | verified   | 2026-12-23 |

| Maker     | Takes characters above Construction level | `b`    | `g` |
| --------- | ----------------------------------------- | ------ | --- |
| 0, Nooby  | 0                                         | 30     | 2   |
| 1, Decent | 14                                        | 200    | 3   |
| 2, Superb | 39                                        | 1,500  | 4   |
| 3, Ulti   | 69                                        | 10,000 | 5   |

```
need(i)      = b x g^i          the Cog with i already waiting; need(-1) = 0
waiting      = how many i from 0 on have need(i) <= P, at most 100
rate         = K x the summed PlayerBuildSpd of its 3 characters, an hour
PlayerBuildSpd = CogM[p].a / ExtraBuild
K            = 1 + (bubble CogMakeSpd + vial CogSpd + min(50, 8 x card Boss3A)) / 100
after a collect: P = need(n - 2) + (need(n - 1) - need(n - 2)) x the share it had of the way to the next, n = waiting
```

`K` was measured as one factor (10.02) and its parts were not checked one by one. A click takes one Cog into the first free Spare place, and does nothing without one. `P` never stops and never falls by itself.

The open Cog shelf shows "55 LEFT" at each maker, and at one where none waits "LV70+", the maker's level, in its place (both seen live at the Ulti maker, the second on 2026-12-24). COLLECT is dark there then. Lit, it looks the same at all four makers; dark it was seen at the Ulti maker only. A Cog's picture on a Spare place tells a Jewel Cog, a maker's Cog and a Small cog apart, but not every kind and tier: some differ only by colour.

### Jewel Cogs

A click on the Ulti maker gives a Jewel Cog in place of the Ulti Cog when all of these hold (game code):

1. Super Bit 33 is owned.
2. **6 or more Ulti Cogs wait**: `Tower[65] >= 31,250,000`. The click takes one off first and then asks for more than 4; the game's text says "while there are 5+ left". Idleoneer agrees.
3. `OptLacc[414] < 1 + 2 x Spelunk[18][18]`, the legend talent Cog Lover: 5 a day here.

It adds 1 to `OptLacc[414]` and sets `Tower[65]` to 0, so **a Jewel Cog takes the place of all the Ulti Cogs that wait**. **Verified** on 2026-12-24: 18 waited, and after each of five Jewel Cogs the shelf showed none, then 11. The Save after it had `OptLacc[414]` at 5 and six new Cogs, those five and one Ulti Cog.

That costs next to nothing, as each Cog that waits takes 5 times the progress of the one before. The Ulti maker made 1.48e11 progress a second here (two Saves 241 s apart), and from nothing it has (worked out; 11, 12 and 14 were also seen):

| Waiting | 6      | 11    | 12    | 13   | 14   | 15    | 16     | 17    | 18   |
| ------- | ------ | ----- | ----- | ---- | ---- | ----- | ------ | ----- | ---- |
| After   | 0.2 ms | 0.7 s | 3.3 s | 16 s | 82 s | 7 min | 35 min | 2.9 h | 14 h |

A Cog that waits is only a count: the formula for its numbers has the maker and the level `L` in it, not how many wait. That they are rolled at the click is a `guess`. So on such an account room is what limits collecting, not the maker. On an account where the 6 take hours, taking the Ulti Cogs above 6 first would gain those.

Those not taken are lost at the daily reset (`TimeAway.ShopRestock`, [research.md](research.md#clocks)). If the game was closed over the reset, the Save holds the old count; that the game resets at its next start then is a `guess`.

The dashboard shows them as a **Daily allowance** (`src/shared/daily-allowance.ts`). The other one, the gem-boss counter `OptLacc[195]`, is set to 0 in the same reset (game code, #477). That it counts to 600 by 4 a kill is what `src/parsers/boss-farmer.ts` goes by; where that comes from is not written down, so take it as a `guess`.

## Buildings

`i` is the Building, 0 to 26, in the order of [the table](#the-buildings).

| Key             | Type / unit                | Meaning                                                                                                                   | How we know                           | Confidence | Checked    |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------- | ---------- |
| `Tower[0..26]`  | int                        | Level; 0 is not built yet                                                                                                 | N.js                                  | game code  | 2026-12-23 |
| `Tower[27..53]` | int                        | Levels **built**. Equal to the level: it can take build rate. One higher: an **Unpaid level**                             | N.js; both states in the Saves        | game code  | 2026-12-23 |
| `Tower[54..61]` | int                        | The 8 **Build slots**: the Building in it, `-1` empty                                                                     | These Buildings gained the build rate | verified   | 2026-12-23 |
| `Tower[62..65]` | number                     | The makers' progress: [New Cogs](#new-cogs)                                                                               |                                       | verified   | 2026-12-23 |
| `Tower[66..92]` | number, build rate x hours | Progress of Building `i`. Not capped, so a **Full Building** stands above its need; finishing sets it to 0                | Three stand above their need          | verified   | 2026-12-23 |
| `Shrine[s][0]`  | int                        | The map the shrine of Building `18 + s` stands on, `s` 0 to 8                                                             | N.js                                  | game code  | 2026-12-23 |
| `Shrine[s][1]`  | int                        | The platform, an index of the map's nodes                                                                                 | N.js                                  | game code  | 2026-12-23 |
| `Shrine[s][2]`  | number                     | Its x on the map                                                                                                          | N.js                                  | game code  | 2026-12-23 |
| `Shrine[s][3]`  | int                        | The shrine's **own** level, which sets its bonus and rises with time away. The Building's level only makes it rise faster | N.js                                  | game code  | 2026-12-23 |
| `Shrine[s][4]`  | number, hours              | Progress to its next own level                                                                                            | N.js                                  | game code  | 2026-12-23 |
| `Shrine[s][5]`  | 0                          | **unknown**; 0 on all nine                                                                                                | -                                     | unknown    | -          |

### A level's life

A level is built first and paid after, with three clicks, and nothing happens by itself:

| State    | In the Save                                        | What the click does                                                                    |
| -------- | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Building | `Tower[27+i] == Tower[i]`, progress below the need | Puts it in the **first empty** Build slot, or takes it out. It keeps its progress      |
| Full     | The same, progress at or above the need            | Finishes: `Tower[27+i] + 1`, progress 0, slot `-1`. The surplus is lost. Costs nothing |
| Unpaid   | `Tower[27+i] == Tower[i] + 1`                      | Pays the salts: `Tower[i] + 1`. Until then it cannot go into a Build slot              |

Building `i` can be chosen when it is the first of its row (0, 9, 18) or the one before it has a level. The clicks work when Construction is opened from the Codex, which sets `OptLacc[34]` to 0; while that is 1 they are blocked. All of this is game code: no click was made.

```
need of the next level, L the level now:
  3D Printer     2 x (L + 1)^2 x 1.3^(L + 1)
  the others     base x growth^L
price in its salt   floor(max(0.2, 1 - (0.1 + (CC - 1) / 100)) x salt x (L + 1))      CC = Cost Cruncher's level, from 1 on
```

A level costs one kind of refinery salt and nothing else. It is taken from the inventory of the character that is played and from the storage chest together. What lies in the Refinery's boxes does not count, and what a box gives when emptied is **unknown**; `Refinery` is not mapped. The dashboard names the salts that are short (`src/parsers/missing-salts.ts`), by the rule of the Construction page.

### The Buildings

"Cap" is the base cap: see [Caps](#caps). All game code.

| `i` | Building            | Base need | Growth | Salt x        | Cap | What a level gives                                 |
| --- | ------------------- | --------- | ------ | ------------- | --- | -------------------------------------------------- |
| 0   | 3D Printer          | -         | 1.3    | Refinery1 x3  | 11  | One more character can print                       |
| 1   | Talent Book Library | 200       | 1.18   | Refinery1 x6  | 101 | +5% checkout speed                                 |
| 2   | Death Note          | 2,250     | 1.23   | Refinery2 x10 | 51  | +2% base Multikill                                 |
| 3   | Salt Lick           | 12,000    | 2      | Refinery2 x20 | 11  | One more Salt Lick upgrade                         |
| 4   | Chest Space         | 25,000    | 1.27   | Refinery2 x25 | 25  | +2 storage slots                                   |
| 5   | Cost Cruncher       | 60,000    | 1.106  | Refinery3 x20 | 60  | -1% salt price of every Building                   |
| 6   | Trapper Drone       | 100,000   | 1.95   | Refinery3 x30 | 15  | About +1% critters from traps                      |
| 7   | Automation Arm      | 150,000   | 4      | Refinery3 x50 | 5   | One more automatic system                          |
| 8   | Atom Collider       | 5e7       | 1.14   | Refinery6 x10 | 200 | +0.1% in the atoms' price divisor                  |
| 9   | Pulse Mage          | 5         | 1.365  | Refinery1 x2  | 50  | +15% own damage                                    |
| 10  | Fireball Lobber     | 100       | 1.33   | Refinery1 x4  | 50  | +20% own damage                                    |
| 11  | Boulder Roller      | 700       | 1.276  | Refinery2 x4  | 50  | +25% own damage                                    |
| 12  | Frozone Malone      | 5,000     | 1.246  | Refinery2 x7  | 50  | +1.5 range                                         |
| 13  | Stormcaller         | 40,000    | 1.23   | Refinery3 x5  | 50  | +30% own damage                                    |
| 14  | Party Starter       | 125,000   | 1.222  | Refinery3 x9  | 50  | +4% range                                          |
| 15  | Kraken Cosplayer    | 400,000   | 1.22   | Refinery4 x7  | 50  | +3% spawn rate                                     |
| 16  | Poisonic Elder      | 1e6       | 1.21   | Refinery5 x10 | 50  | +15% own damage                                    |
| 17  | Voidinator          | 3.5e6     | 1.4    | Refinery6 x20 | 50  | +0.7 range                                         |
| 18  | Woodular Shrine     | 10        | 1.16   | Refinery1 x2  | 100 | +10% speed of the shrine's own level, as all below |
| 19  | Isaccian Shrine     | 250       | 1.15   | Refinery1 x5  | 100 | the same                                           |
| 20  | Crystal Shrine      | 1,000     | 1.13   | Refinery2 x4  | 100 | the same                                           |
| 21  | Pantheon Shrine     | 7,500     | 1.115  | Refinery2 x7  | 100 | the same                                           |
| 22  | Clover Shrine       | 40,000    | 1.11   | Refinery3 x5  | 100 | the same                                           |
| 23  | Summereading Shrine | 200,000   | 1.106  | Refinery3 x10 | 100 | the same                                           |
| 24  | Crescent Shrine     | 2e6       | 1.106  | Refinery4 x12 | 100 | the same                                           |
| 25  | Undead Shrine       | 7e6       | 1.1    | Refinery5 x14 | 100 | the same                                           |
| 26  | Primordial Shrine   | 6e7       | 1.09   | Refinery6 x10 | 100 | the same                                           |

**The total of all 27 levels** gives account bonuses once `Rift[0]` is 40 or more (Construction Mastery): +1% Refinery speed per 10 levels; from 500 the Trapper Drone's cap; +2% damage per 10 levels above 750; from 1,000 the Library's cap; **+5% build rate per 10 levels above 1,250**; from 1,500 the shrines' cap; from 2,500 the towers' cap. The game adds the total up only on a map load. Every tower level above 50 also gives all towers +2% damage with the Carbon atom, and every shrine level above 200 an account bonus (Dancing Coral).

### Caps

| Buildings     | Raised by                                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library       | Mastery at 1,000: +100                                                                                                                                   |
| Trapper Drone | Mastery at 500: +35                                                                                                                                      |
| Wizard towers | 2 a level of the Carbon atom; mastery at 2,500: +30; Gambit bonus 9: +100                                                                                |
| Shrines       | Mastery at 1,500: +100; Sushi Station bonus 58: +10; Menagerie boost 5: +10 a level; Dancing Coral: +100 for the first `Spelunk[4][6]` shrines, in order |

### A Full Building idles its Build slot

**Proven** by two Saves of the known account on 2026-12-24, 15:42 and 15:46, with one Run of the `buildings` mode between them that finished these three:

| Shrine     | Progress before, of what the next level needs | Built after      | Progress after |
| ---------- | --------------------------------------------- | ---------------- | -------------- |
| Pantheon   | 5,014%                                        | one level higher | 0              |
| Undead     | 5,000,285%                                    | one level higher | 0              |
| Primordial | 4,006,087%                                    | one level higher | 0              |

So the progress runs on past the need, but finishing gives **one** level and drops the rest. From the moment it is Full its Build slot does nothing.

**Worked out**, with that account's build rate of 1.038e18 an hour and the Trimmed speed 26.25: each of the three had held a Trimmed slot for about 7 hours since it was Full. In a Trimmed slot the next level of Undead (212 to 213) takes 0.6 s and of Primordial 0.7 s, so after a Run that ends there both idle again at once. That is why the mode goes on, inside one Run, while a Building fills within a minute (#599).

**The price on the panel** stands under what is there, such as `10.1M/` and `214`, or beside it, such as `77/88`. Read on Frames of five levels, 214, 385, 657, 677 and 920 salts; all five are those of the formula above. How a price of 1,000 or more is written is **unknown**: such a one that does not read as plain digits is not paid in a round.

### What the `buildings` mode does with it

One Run finishes and pays what is Full and Unpaid. Then the Buildings that fill within a minute take turns in one Trimmed slot, each until its next level takes longer, is not to be paid, or 20 levels are taken; none begins after 5 minutes. The Build slots are laid last, one Building at a time. So a Run that fails on the way leaves one or two Build slots empty, not all that change.

Live on 2026-12-24 one Run paid 55 levels in 251 s, 43 of them such quick ones at about 4 s each; at 9 of the 43 the Shrine was Full before the first look, with BUILD on its panel. So about 70 quick levels fit in the 5 minutes. With more than that, the Run lays the Build slots all the same and the log names what is left for the next one. **Construction Auto** then comes back an hour later at the earliest.

**Started in a fight, with AUTO on**: the mode opens the Codex and Construction, does its job and closes them. It neither reads nor clicks AUTO, and the character stays where it is. So the end is as found: no panel open, AUTO as the game left it. Opening Construction leaves AUTO on (live 2026-12-24).

**The daily gift bar**: see [the Sushi Station](sushi-station.md). Its CLAIM takes a click at (190, 465), and Build slot 1 lies at x 169 to 228, y 426 to 486. While the bar shows, no click and no drag of a Construction mode goes to x 144 to 274 from y 430 down; that this is all CLAIM reaches is a `guess`. What lies in Build slot 1 is then found by the STOP on its Building's panel. What cannot be done without such a click, such as a Flag on the lowest two places on the left of the Cog board, ends the job with that reason; a Cog board that needs a drag there is not begun. The game draws Construction over the bar, so that only a thin strip at about y 497 shows (live 2026-12-24); the bar is therefore looked for before the Codex is opened. Whether CLAIM takes a click through the open screen is **unknown**. A Run that finds Construction open already cannot see the bar.

### Build slots

- **How many**: `2 + GemItemsPurchased[117] + ceil(TaskZZ2[2][0] / 2)`, at most the 8 places. Each gets the full build rate.
- **Trimmed slots** are the first ones, at most 8, one each from: the Nitrogen atom at level 1; the legend talent Inevitable Builder; Gambit bonus 9; Event Shop 14; Minehead bonus 18 (more than 18 opponents beaten); and lab jewel 3, the Sapphire Rhinestone, when the lab line **reaches** it: `ceil(its bonus / 5)`, 1 or 2 by whether all four blue jewels are connected. The screen shows all of them, the Save of the real account proves 4 of its 6. So the app keeps the last count it saw in `<userData>/construction/trimmed-slots.json`; the page and Construction Auto plan by it, unless the Save proves more or all of them. With another account it can be wrong until a Run has looked.
- A Save shows that the jewel is owned, not that it is connected. So **the Save proves only the least number**: 4 on the known account, where the screen showed 6 (#466).
- **How much faster**: `(3 + 15 x Nitrogen level / 100) x (1 + 75 x Inevitable Builder level / 100)`. **Verified**: 26.25.
- **Gambit bonus 9** is on from `2,000 + 28,000 x 1.26^9`, about 226,000, Gambit points. Points before the multiplier: `100 x f(t0) + 200 x (f(t1) + ... + f(t5))`, `f(t) = t + 3 x floor(t / 10) + 10 x floor(t / 60)`, `t` the times in `Holes[11][65..70]`. The multiplier is 1 or more (the sum of bonuses not worked out here), so enough points without it prove the bonus.

### The Yellow Jellyfish

Needs Menagerie unlock 12. While the **8th** Build slot is owned and empty, `Menagerie[0][15]` gains that slot's rate. Each time the total passes `1e5 x max(3.2, 8 - 0.15 n)^n`, `n` the picks made so far, the player picks one: build rate +25%, Construction EXP +15%, Flaggy rate +10% or Lumi +3%. The total is not spent. Game code; the known account does not have the unlock.

## What Construction Auto keeps

One line per Construction Cycle in `<userData>/construction/sessions/<Queue item>.jsonl` (`ConstructionCycleSummary`), the last 120 sessions. It names no character. For the gain (#523) it has the rates before, after, planned and of the Untouched board, by the rules and the levels of that moment, and the game's clock (`TimeAway.GlobalTime`) with the progress of each Flag and of what is in the Build slots, the rate at which each fills, and what fills after the Cycle. `scripts/construction-gain.ts` reads them.

It trusts a Save about where Cogs lie only when its game data is other than that of the first Save the app got, and was written after the app's last drag. So after a start of the app nothing is trashed before the game has written a Save of its own.

## Whether Construction is open

`KLA_<char>[50][0] < 1` for the character that is **played** (the active one, [research.md](research.md#characters)). That is portal 0 of World 2's town (map 50), the way to World 3.

How it is known (N.js, 2026-12-24):

- The Codex's list of what is open sets entry 8 with exactly this test, and a click on entry 8 opens Construction (menu 28). There is no other test on the way, of a level, a quest or a Building.
- A click on the Workbench in the world opens the same menu (`_event_Workbench`) with no test but where the character stands. That a character gets there only through the same portal is `inferred`.
- On the known account it is 0 or below for the ten characters that play, and Construction opened from the Codex. It is 1 for an eleventh at level 1.

Confidence: `game code`. That the entry is really shut for a character with 1 or more was **not seen** on the screen. It is a character's own state: another character of the same account can have it open.

**The Side columns** are open once Grid square 89 gives its bonus, so from its level 1 (`TinyCogsUnlocked`, game code). Their Cog slots are locked one by one after that.

## Which Player cog is which character

`CharacterClass_<char>` is the class, an index in the game's `ClassNames` (N.js, read 2026-12-24): **12 is Divine Knight and 16 Royal Guardian**. A Royal Guardian is the Master Class of a Divine Knight, and both specialize in Construction: **stated by the user** (the supervisor, #462). N.js has a line that Divine Knights have a Master Class, without its name. The other numbers matter to nothing here.

No field links a class or a level to a Player cog. The app does it by the build rate of the cog's own (`a` without the Small cogs), and that is a `guess`:

- **The Player cogs with the highest build rate are the Divine Knights and Royal Guardians**, as many as there are such characters.
- **The other levels** go to the other Player cogs in the order of their build rates. They only decide which maker takes a character.

What speaks for it, on the Saves of 2026-12-23 with 11 characters:

- The two on the Cog board have 15 and 10 times the build rate of the next one. Their characters would be the two of the highest level, 4481 (class 16) and 4263 (class 12).
- `PlayerBuildSpd` grows with about `L^2.6` at these levels: `L^1.6`, times a part that rises with `L` (N.js). Eight of the other nine follow that within 0.1%, from level 2564 to 3060, when paired in order; the ninth is level 1 and builds next to nothing.
- By level alone the two would have only 2.7 and 2.4 times the rate of level 3060. They have 5.7 and 4.3 times as much as that. N.js has one factor of `PlayerBuildSpd` that hangs on a talent of the character, 131. That it is one of these two classes' is a `guess`; it was not looked up.

It would go wrong for a Divine Knight of a far lower level than another character, or one that has no Player cog yet. A look at the names in the game would settle it: **not done**.

## Fields of other features

What Construction's rules read elsewhere. Rows of keys that another doc maps are repeated here only for what Construction does with them.

| Key                                             | Type / unit    | Meaning                                                                                                              | How we know                                                       | Confidence | Checked    |
| ----------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------- | ---------- |
| `KLA_<char>[50][0]`                             | number, kills  | [Whether Construction is open](#whether-construction-is-open)                                                        | N.js                                                              | game code  | 2026-12-24 |
| `Lv0_<char>[8]`                                 | int, level     | Construction level. The best of all characters sets Yin, Yang and new Cogs                                           | The Yin and Yang numbers                                          | verified   | 2026-12-23 |
| `Exp0_<char>[8]`                                | number         | [Construction EXP](#construction-exp) towards the next level                                                         | N.js; the Local save                                              | game code  | 2026-12-24 |
| `CharacterClass_<char>`                         | int            | The class: 12 Divine Knight, 16 Royal Guardian. [Who belongs on the Cog board](#which-player-cog-is-which-character) | N.js, `ClassNames`                                                | game code  | 2026-12-24 |
| `Atoms[5]`                                      | int, level     | Carbon atom: the towers' cap                                                                                         | N.js                                                              | game code  | 2026-12-24 |
| `Atoms[6]`                                      | int, level     | Nitrogen atom: a Trimmed slot, and their speed                                                                       | The speed 26.25                                                   | verified   | 2026-12-23 |
| `Atoms`, other indices                          | int            | Levels of the other atoms: not mapped                                                                                | -                                                                 | unknown    | -          |
| `BribeStatus[16]`                               | int            | 1 when "Taxidermied Cog Pouches" is bought: +4 Spare places                                                          | N.js                                                              | game code  | 2026-12-24 |
| `BribeStatus`, other indices                    | int            | The other bribes, 1 when bought: not mapped                                                                          | N.js                                                              | unknown    | -          |
| `CauldronInfo[4]["31"]`                         | int, level     | Vial 31, Bubonic Burp: Spare places                                                                                  | N.js; the index counted in its list of vials                      | game code  | 2026-12-24 |
| `CauldronInfo`, other fields                    | -              | Not mapped                                                                                                           | -                                                                 | unknown    | -          |
| `Gaming[12]`                                    | string         | The Super Bits owned, one character each: bit `t` when `Number2Letter[t]` is in it. 33 is a capital G                | N.js; the letters `n` and `J` for 14 and 36 are read the same way | game code  | 2026-12-24 |
| `Gaming`, other indices                         | -              | Not mapped                                                                                                           | -                                                                 | unknown    | -          |
| `Holes[11][65..70]`                             | number         | The six Gambit times. The unit is a `guess`: seconds                                                                 | N.js, `GambitPts`                                                 | game code  | 2026-12-24 |
| `Holes`, other indices                          | -              | Not mapped                                                                                                           | -                                                                 | unknown    | -          |
| `Lab[14][3]`                                    | int            | 1 when lab jewel 3, the Sapphire Rhinestone, is owned. Not whether the lab line reaches it                           | N.js, in part: `Lab[14]` is asked by jewel number                 | game code  | 2026-12-24 |
| `Lab`, other indices                            | -              | Not mapped                                                                                                           | -                                                                 | unknown    | -          |
| `TaskZZ2[2][0]`                                 | int, level     | A World 3 merit: a Build slot per 2 levels, rounded up. The game's `Tasks[2][2][0]`                                  | N.js; with the gem shop's 4 it gives the 8 slots there are        | game code  | 2026-12-24 |
| `TaskZZ2`, other indices                        | int            | The other merits, a row a world: not mapped                                                                          | -                                                                 | unknown    | -          |
| `Rift[0]`                                       | int            | Rift progress. From 40 on the total of all Building levels gives its bonuses                                         | N.js, `ConstMasteryBonus`                                         | game code  | 2026-12-24 |
| `Research[0][89]`, `[0][69]`                    | int, level     | Square 89: Side columns, daily Small cogs and Flaggy rate. Square 69: better Small cogs                              | N.js                                                              | game code  | 2026-12-24 |
| `Research[7][4]`                                | int            | Minehead opponents beaten: above 18, a Trimmed slot                                                                  | N.js                                                              | game code  | 2026-12-24 |
| `Spelunk[4][6]`                                 | int            | Dancing Coral: how many shrines, from the first, have +100 cap                                                       | N.js; the first four shrines stand above 210                      | game code  | 2026-12-24 |
| `Spelunk[18][18]`, `[18][33]`                   | int, level     | Legend talents Cog Lover (2 Jewel Cogs a day each) and Inevitable Builder (a Trimmed slot, and their speed)          | 5 Jewel Cogs a day; the speed 26.25                               | verified   | 2026-12-23 |
| `Sushi[5]`                                      | int, per Tier  | Kinds of Sushi found: above 40, one more Small cog a day; above 58, the shrines' cap                                 | N.js; ROG values as in [sushi-station.md](sushi-station.md)       | game code  | 2026-12-24 |
| `Menagerie[2][12]`, `[2][21]`                   | int            | Menagerie unlocks, 1 or more when owned: the Yellow Jellyfish; Small cogs with number 10                             | N.js                                                              | game code  | 2026-12-24 |
| `Menagerie[3][5]`                               | int, level     | Menagerie boost 5: the shrines' cap                                                                                  | N.js                                                              | game code  | 2026-12-24 |
| `Menagerie[0][11..14]`                          | int            | Yellow Jellyfish picks: build rate, Construction EXP, Flaggy rate, Lumi                                              | N.js                                                              | game code  | 2026-12-24 |
| `Menagerie[0][15]`                              | number         | What the Yellow Jellyfish has taken in                                                                               | N.js                                                              | game code  | 2026-12-23 |
| `GemItemsPurchased[115]`                        | int            | Gem shop: Zen Cogs bought                                                                                            | N.js                                                              | game code  | 2026-12-23 |
| `GemItemsPurchased[116]`, `[117]`, `[118]`      | int            | Gem shop: +4 Spare places each; a Build slot each; +50% Flaggy rate each                                             | N.js; the Flaggy rate follows from `[118]`                        | game code  | 2026-12-24 |
| `OptLacc[311]`                                  | string         | Event Shop bonuses bought, a letter each: 14 is `n` (a Trimmed slot), 39 is `M` (more Small cogs a day)              | N.js, `EventShopOwned`                                            | game code  | 2026-12-24 |
| `OptLacc[414]`                                  | int            | Jewel Cogs collected today: [New Cogs](#new-cogs)                                                                    |                                                                   | verified   | 2026-12-23 |
| `OptLacc[517]`                                  | int            | What the board prints on each Cog: nothing, build rate, Flaggy rate, EXP. View only                                  | N.js                                                              | game code  | 2026-12-23 |
| `OptLacc[58]`                                   | 0, 1           | Progress bars shown on the Buildings. View only                                                                      | N.js                                                              | game code  | 2026-12-23 |
| `OptLacc[34]`                                   | 0, 1           | 1 while a menu opened from afar is look-only. Construction's Codex entry sets it to 0                                | N.js                                                              | game code  | 2026-12-24 |
| `ChestOrder`, `ChestQuantity`                   | string; number | `Refinery1` to `Refinery6` are the salts in the storage chest ([research.md](research.md#the-storage-chest))         | N.js; the sums agree with those of #464                           | game code  | 2026-12-24 |
| `InventoryOrder_<char>[s]`, `ItemQTY_<char>[s]` | string; number | The item in inventory slot `s`, and how many                                                                         | N.js                                                              | game code  | 2026-12-24 |

**Left out of the Sample Save**: `GemItemsPurchased`, `OptLacc`, `ChestOrder`, `ChestQuantity`, `InventoryOrder_<char>` and `ItemQTY_<char>` stay `unknown` in the [key index](README.md#the-sample-save), as they hold purchases or someone's items. A test that needs one puts a made-up value in.

### Construction EXP

`Exp0_<char>[8]` is a character's Construction EXP towards its next level (`Lv0_<char>[8]`). Known on 2026-12-24 (#614):

- **Every** character on the Cog board or at a maker is paid. One on a Spare place is not. [game code, and the Local save]
- Only the character **in play** has its EXP turned into levels. The others bank it. [game code, and the Local save]
- A **cloud** Save stores only the EXP of the character in play, so for the others `Exp0_<char>[8]` there is old. The Local save (**Local save only**) has all of them: `PlayerDATABASE.<name>.Exp0[8]`. [game code, and the Local save]
- One character on the Cog board, not in play, had about 6.11e20 banked. [verified: read in the Local save] By the level formula that is about 40 levels, 4,263 to 4,303. [inferred] That playing it gives them all at once is a `guess`.
- The bank was lost at least twice before, when the game loaded a newer cloud Save. [inferred]
- What else can clear the bank: `unknown`.

The app does not read this field.

## Formulas

`L_p` is the character's own Construction level. All game code unless marked.

```
ExtraBuild  = (1 + small build/100) x (1 + companion 157/100) x (1 + 25 x Menagerie[0][11]/100) x max(1, Outpost 0)
ExtraFlaggy = (1 + small Flaggy/100) x (1 + square 89/100) x (1 + 10 x Menagerie[0][13]/100) x (1 + 10 x card w7b3/100)
ExtraEXP    = (1 + small EXP/100) x (1 + 15 x Menagerie[0][12]/100)

speed = 3 x (L_p/2 + 0.7)^1.6 x bonuses of the character (PlayerBuildSpd)
a     = speed x ExtraBuild
c     = speed^0.85 / 1.5 x ExtraFlaggy
b0    = (speed^0.7 / 2 + 2 + 6 L_p) x EXP bonuses of the character x ExtraEXP

over the places 0 to 95:
build rate   = sum of a x (1 + e boosts/100)
Flaggy rate  = sum of c x (1 + g boosts/100) x (1 + 0.5 x GemItemsPurchased[118])
D            = sum of d          (the screen shows D x ExtraEXP)
EXP          = b0 x (1 + f boosts/100) x (1 + D/100)          for each Player cog; stored as its b
```

- **Verified** on Saves of 2026-12-23: the Flaggy rate 1.585659e16 against 1.58583e16 gained by each of 4 Flags, and the build rate 1.03775e18 through the Trimmed slots. `c / a^0.85` is one constant for 11 characters. The Sample Save's board gives these two rates.
- The build rate goes to every Build slot in full, the Flaggy rate to **every Flag** in full.
- Characters at the makers earn `b0 x (1 + D/100)`; those on a Spare place earn nothing.
- Rates are paid every second on the Construction screen, every 11 s elsewhere, and for time away. Whether an AFK rate cuts time away is **unknown**.
- **Not checked** one by one: the parts of `PlayerBuildSpd` and of the EXP bonuses, `g`, `j` and `k`.

### What the `board` mode does with it

The way a plan is laid is in [ADR 0065](../adr/0065-the-app-remembers-the-cog-board-until-a-save-shows-it.md). Its rule for the switches: trash is off while Cogs are moved, and the Cog shelf is shut except for a drag with a maker at one end.

- **The page of the Spare places** is not in the Save. The arrows turn it on the release of a click, and a timer of the game turns it once more when it runs, every 1000 ms, while the button is down over an arrow (game code: `_event_3`, `_event_1secallMobDead`). So one click can turn two pages; every mode reads the page number before it acts there ([ADR 0084](../adr/0084-a-construction-mode-acts-only-on-the-page-it-names.md)). Why the game took none of three drags from a wrong page on 2026-12-25 is **unknown**; `guess`: another kind of Cog lay there, which cannot go to a Side place.
- **After a stop** the next Run does not take up the rest of the old plan. It plans anew from where the Cogs lie then: a Run stopped after 1 of 19 drags was followed by a plan of 19 (2026-12-24).
- **What the Cogs show** is switched to the build rate, and at the end back to what the player had. A stopped Run sends no more input, so it leaves the build rate there; the app remembers what was there before, and the next Run that switches it puts that back. After a restart of the app it no longer knows.
- **Lost drags**: 4 of 24 on 2026-12-24, each held for 40 ms. All were sent again and landed. The first after a page turn, the distance, the place and an open box do not explain them. At two of them the box of the Cog on the end point opened, so the game took press and release together, inside one stall ([lost input](../game-input.md)). For the other two the cause is **unknown**. The Run's log names each drag and what came of it.
- **The Untouched board** is one file, `<userData>/construction/untouched-board.json`, written before the app's first drag ever and never written over. So a board kept elsewhere is imported by copying it there under that name, with the app closed. It must be there before the first Run of the mode, or replace the file that Run wrote.

### Flags

A Flag gains `Flaggy rate x (1 + j boosts/100)` an hour. `j` works on the board only. Taking a Flag away keeps what it filled. **A full Flag opens its Cog slot only while the Cog tab is open**; until then it fills on and the surplus is lost. The game then sets the slot to `-11` and the Flag to `-1`, by itself within about a second (game code).

With **Place Flags** on, a click on a locked Cog slot places a free Flag there and selects the slot; on a Flag it selects it first and takes it off with the second click. A box over the selected slot covers the slots above it; any click that is not on a slot closes it (game code, #515).

**Price** on the board, the same in all four quarters. The top left quarter, from the edge (the 4 by 4 in the middle is open from the start):

|       | col 1  | 2       | 3       | 4       | 5       | 6      |
| ----- | ------ | ------- | ------- | ------- | ------- | ------ |
| row 1 | 2.5e8  | 5e7     | 1.75e7  | 300,000 | 100,000 | 31,250 |
| row 2 | 5e7    | 1e6     | 187,500 | 8,750   | 1,500   | 625    |
| row 3 | 1.75e7 | 312,500 | 15,000  | 225     | 25      | 25     |
| row 4 | 2.5e6  | 50,000  | 3,250   | 100     | 25      | 25     |

Side column place `n`, 0 to 23 with the left column first: `5e6 x (1 + min(9, 9n) + max(0, 10(n - 1))) x 4^n`.

## Open questions

1. Which `Lv0_<char>` belongs to a name in `CogO`. [Guessed](#which-player-cog-is-which-character) from the build rates so far.
2. What `Shrine[s][5]` holds, and what a Refinery box gives.
3. Whether the Codex entry looks and acts shut for a character with `KLA_<char>[50][0]` of 1 or more.
4. Whether the Sapphire Rhinestone is connected can only be read from the screen: Trimmed slots have another picture.
