# Research: how new Cogs are made and collected, and what is daily

Research for wayfinder ticket #465 (map #462). Raw material for `docs/game-data/construction.md`. The Cogs themselves are in `construction-cog-board.md` on branch `research/construction-cog-board` (#463).

## Sources and versions

- **N.js**: the installed Steam game, `resources/app.asar` (dated 2026-12-20), `distBuild/static/game/N.js`, read 2026-12-23. `WS` is `_customBlock_WorkbenchStuff`; the collect click is in `ActorEvents_481` beside `"CogBuildClaims"`; a new Cog is made by `_customEvent_WorkbenchStuff2`, trigger `"k"`; the daily reset is the block that sets `OptionsListAccount[414] = 0`.
- **Save**: about 35 of the supervisor's own Saves, 2026-12-20 to 2026-12-23, read only.

Confidence: **verified** = the Saves show it. **game code** = read in N.js. **text** = the game's own description. **simulated** = our calculation from the game's code. **guess** and **unknown** as stated. The game window was not used and nothing was clicked.

## Short answer

1. **Two things are daily: Jewel Cogs and Small cogs.** The map said that there is no daily limit; that holds only for the ordinary Cogs.
2. **Jewel Cogs: 5 a day on this account.** They must be collected by hand, and a day's unused ones are lost at the reset. This is what "daily cogs to collect" must mean (**guess**: the supervisor was not asked).
3. **Small cogs: 2 a day.** They come by themselves, but only into a free spare place.
4. **Ordinary Cogs are practically unlimited here.** An empty Ulti maker has 11 waiting again after one second on the screen. The limits are clicks and spare places, not time.
5. **`collect-cogs.ts` fills every spare place.** After it, the next day's Small cogs are lost unless something is trashed first.

## The makers

| # | Maker | Takes characters above Construction level | `b` | `g` | Progress |
|---|---|---|---|---|---|
| 0 | Nooby | 0 | 30 | 2 | `Tower[62]` |
| 1 | Decent | 14 | 200 | 3 | `Tower[63]` |
| 2 | Superb | 39 | 1,500 | 4 | `Tower[64]` |
| 3 | Ulti | 69 | 10,000 | 5 | `Tower[65]` |

```
need(i)      = b x g^i                                    the Cog with i already waiting; need(-1) = 0
waiting      = how many i from 0 on have need(i) <= P     P = the progress; at most 100
rate         = K x sum of PlayerBuildSpd of its 3 characters        per hour
PlayerBuildSpd = CogM[place].a / ExtraBuild               ExtraBuild: see #463
K            = 1 + (bubble CogMakeSpd + vial CogSpd + min(50, 8 x card Boss3A)) / 100
time to next = (need(waiting) - P) / rate
```

- **Verified**: over 18,091 s all four makers gained `10.02 x` their characters' summed speed, the same factor to within 0.01%. That confirms the sum; the factor's parts (`K`) were not worked out one by one. A reader of the Save can measure the rate from two Saves instead.
- `P` never stops and never falls by itself. It is paid every second on the Construction screen, every 11 s elsewhere, and for time away.
- **Collecting one** puts `P` one step down and keeps the share of the way to the next: `P = need(n-2) + (need(n-1) - need(n-2)) x share`. So everything waiting can be taken one after another, and the next Cog is cheap again. A click takes one Cog, into the first free spare place. **With no free place the click does nothing** and loses nothing.

## What waiting costs

From an empty maker, taking all at each visit, at the rates of 2026-12-23 (simulated):

| Every | Nooby | Decent | Superb | Ulti | All four a day |
|---|---|---|---|---|---|
| 1 h | 42 a visit | 26 | 19 | 16 | 2,472 |
| 4 h | 44 | 27 | 20 | 17 | 648 |
| 8 h | 45 | 28 | 21 | 17 | 333 |
| 24 h | 47 | 29 | 22 | 18 | 116 |
| (1 s) | 31 | 18 | 14 | 11 | |

- **Waiting now** (game clock 1798048368): 55, 34, 26 and 18. The next ones take 2,859 h, 10,887 h, 12,041 h and 44 h. The makers are as good as full, and have been for days.
- So waiting always costs Cogs, but here it costs nothing that matters: 120 spare places cannot hold them. 16 are free.
- On a small account it does matter. With an Ulti rate of 100,000 an hour, 2, 3, 3 and 4 wait after 1, 4, 8 and 24 h.

## Jewel Cogs

- **Rule** (game code; text: "Collect Ultimate Cogs while there are 5+ left to get a Jewel Cog (1/day)"): a click on the **Ulti** maker gives a Jewel Cog in place of the Ulti when
  1. Super Bit 33 is owned (`Gaming[12]` holds its letter),
  2. 5 or more wait there, `Tower[65] >= 6,250,000`, and
  3. `OptLacc[414] < 1 + legend talent 18`. "Cog Lover" gives 2 a level (`Spelunk[18][18] x 2`): level 2 here, so **5**.
- It adds 1 to `OptLacc[414]` and sets `Tower[65]` to 0. Here one second refills it past 5, so all 5 can be taken in about 5 seconds on the screen.
- **`OptLacc[414]` is set to 0 at the daily reset** (**verified**: 5 before the reset of 2026-12-23, 0 after). Unused ones are lost.
- **The reset** is when `TimeAway.ShopRestock` reaches 0, as in `docs/game-data/research.md`; here about 02:32 UTC. It is the account's own clock, not midnight.
- **Verified in the Saves**: on the night of 12-22 to 12-23 five Jewels and two Ultis arrived and `OptLacc[414]` went 0 to 5. On 12-20 to 12-22 five Jewels, one Ulti and four Small cogs arrived. So the supervisor (or our script) already does it.

## Small cogs

Made at the reset, `(1 + Sushi bonus 40) x max(1, 1 + Event Shop 39)` a day, each into the first free spare place; without one it is lost (game code). **Verified**: 2 arrived at the last reset and 4 in the two days before. One of three kinds at random. Each tier is half as likely as the one before: from `CogSm..0` up, with square 69 at +50% and no Jelly bonus, tier number 6 or more comes with 2.3%, 8 or more with 0.6%.

31 of the 104 used spare places hold Small cogs, and one unlocked Side column place is empty.

## For the dashboard

All of it can be worked out from the Save, without the game:

```
resetPassed  = now >= TimeAway.GlobalTime + TimeAway.ShopRestock       (now on the same clock)
jewelLimit   = Super Bit 33 owned ? 1 + 2 x Spelunk[18][18] : 0
jewelsLeft   = jewelLimit - (resetPassed ? 0 : OptLacc[414])
canCollect   = jewelsLeft > 0 and a free spare place exists and Tower[65] + rate x hours since >= 6,250,000
smallLost    = free spare places < Small cogs per day
```

- `CogO[108 ..]` up to `CogSlots` gives the free places; read the names, as a Small cog has no `CogM` entry.
- "Any Cog waiting" is useless as a mark on this account: it is always on. The mark that means something is **Jewel Cogs left today**, plus a warning when no place is free for the Small cogs.
- The reset itself is done by the game when it runs. If the game was closed over the reset, the Save still shows the old count, hence `resetPassed`. That the game does the reset at its next start in that case is a **guess**.

## What a new Cog is worth

A made Cog's own numbers do not matter here: a Jewel adds about 1e5 build rate against 5e16 of one Player cog. Only its boosts of the two Player cogs on the board count, and `d` for Construction EXP. What a Cog gets depends on the **best** Construction level of all characters and on luck; who made it does not matter. The boost numbers do not depend on any level.

Simulated on the Cogs of 2026-12-23. The two Player cogs and the two Excogia squares stay; everything else is laid the best way for **one** rate at a time; then new Cogs are added and the board is laid again.

| Chance that one new Cog helps, and its mean gain | Build rate | Construction EXP | Flaggy rate |
|---|---|---|---|
| Nooby | 5%, 0.01% | 0 | 0 |
| Decent | 10%, 0.03% | 0 | 8%, 0.6% |
| Superb | 4%, 0.03% | 0.3%, 0 | 1.6%, 0.3% |
| Ulti | 6%, 0.1% | 1.6%, 0.01% | 1.5%, 0.5% |
| Jewel | 9%, 0.24% | 23%, 0.08% | 0 (never has `g`) |

| Best board after | Build rate | Construction EXP | Flaggy rate |
|---|---|---|---|
| 5 Jewels (a day) | x1.010 | x1.004 | x1 |
| 150 Jewels (30 days) | x1.19 | x1.11 | x1 |
| 100 Ultis | x1.07 | x1.005 | **x1.7** |
| 1,000 Ultis | x1.32 | x1.04 | **x6.8** |

The 1,000-Ulti row is the mean of 6 draws, the others of 30. 1,500 draws for each single Cog.

- **Jewels are worth their few seconds a day**, for build rate and EXP. They never raise the Flaggy rate.
- **The account has no Cog with `g` at all**, and `g` is the only thing on the board that raises the Flaggy rate by place. 1.5% of Ultis have it, at 20 to 65%. As Ultis are practically free here, collecting and trashing many of them could raise the Flaggy rate several times over. The price is clicks and trashed Cogs. Nothing of this was tried in the game.
- **Lead for #468**: the same calculation finds a board with 1.54 times today's build rate from the Cogs already owned, 1.06 times for EXP. Today's board looks laid for EXP.

## What `collect-cogs.ts` does today

It opens the Cog tab and the shelf, turns to the last spare page, and clicks (284, 420) ten times over, until no `board_empty` picture is left on that page.

- That point is the **Ulti** maker's button only (game code: `x` 256 to 326, `y` 81 + 95 x maker, 32 high, in the game's own coordinates; our Frames lie about 34 lower, a **guess** from the constants). The other three are never collected.
- It takes the Jewels first without knowing it, since the game gives them first.
- **It stops only when every spare place is full.** The next Small cogs are then lost, and so is the room to turn Cogs around in.
- It does not know how many wait, how many Jewels are left or what it got, and it reports success either way. After 250 rounds it gives up with a log line.
- A missing shelf or trash button counts as "already right" (`ensureToggle`), so it can click with the shelf closed.

## Read on the way, for other tickets

- **#472**: room is the real limit. 73 of the 104 used spare places hold Jewels (60) and Ultis (13), only 11 of them with a boost, and a Cog without a boost and with a low `d` can never be used again here.
- A daily task ("collect Cogs", `Tasks[5][2] == 8`) also counts a collected Cog. It is not today's task. Its text was not read.
- Achievement 171 needs 16 Nooby Cogs waiting at once and 146 needs 4 Decent. Both are counted only while Construction is open.
