# Sushi Station Shakers: what Salt, Pepper and Saffron do, and when Auto should use them (#222)

Throwaway research write-up for [#222](https://github.com/DarkNoriss/IdleonHelper/issues/222), part of map #205.
It is never merged.

## Sources

- **Game code**: the installed Steam game's `resources/app.asar`, file `distBuild/static/game/N.js`, read
  read-only on 2026-12-19. These parts were read: the Shaker click handler (the `"D"` trigger of the Sushi
  Station's event, `isButtonUnlocked` plus the `810+48*t .. 857+48*t, 87..148` hit box), the `"i"` handler
  (one sushi gains a Tier), `_customBlock_SushiStuff` (formulas), the daily `"l"` trigger and the
  `SushiUPG` and `Research[33..35]` lists. Below, **code** means read in that file.
- **Live**: one Pepper, one Saffron and one Salt were used on the supervisor's account with posted clicks
  at `(883,145)`, `(930,145)` and `(833,145)`. The game window was never focused. Each effect was read
  from the game's own local save (`mySave` in its LevelDB, which the game writes every 177 s). That gave
  one save between each pair of uses. `sushi-saves.json` holds the `Sushi` excerpts (board, `Sushi[4][0..8]`,
  Perfecto state, upgrade and knowledge levels) before and after each use. Below, **live** means seen there.
- **Frames were stale for the whole session.** Every snapshot from 03:55 to 04:03 was pixel-identical,
  including the animated Combo meter, even though the save showed the board, bucks and counts changing.
  The window sat on a secondary monitor at x=4143 and Windows had no foreground window, so the screen was
  probably locked and nothing was being drawn. Posted input still reached the game. This matters to Auto
  (see the end).

`t` below is the 0-based Tier as stored in `Sushi[0]`; "Tier T" is the 1-based number on screen
(`T = t + 1`).

## Shared rules (code, confirmed live)

- **Buttons**: Salt, Pepper and Saffron are upgrades 17, 18 and 19 (`SushiUPG` order). A button works only
  once its upgrade is bought (`isButtonUnlocked(1..3)`). Buying one of them also adds 4 uses.
- **Uses**: counted in `Sushi[4][5]` (Salt), `[6]` (Pepper) and `[7]` (Saffron). A click needs a count of 1
  or more and nothing else. **The "once per day" in the description is not enforced**: stacked uses can
  all be spent at once.
- **Daily accrual**: the daily reset adds `1 + Grid_Bonus(188, 1)` to each unlocked Shaker. Grid bonus 188
  is the Research grid's "Shakin' It", which also adds extra free-use chance. There is **no cap** and uses
  never expire, which is why the counts were 11 / 12 / 13. Whether the reset adds one per elapsed day
  after a long absence was not read (inferred: once per reset).
- **Bottomless Shakers (free use)**: a use is free with chance
  `min(0.6, (UpgradeQTY(21) + KnowledgeBonusTOT(5) + Grid_Bonus(188,0)) / 100)`. On this account that is
  17 (upgrade level) + 17.4 (Knowledge) + the grid bonus, so **34 % or more, not 17 %**. Live: Saffron
  stayed at 13 (free); Pepper went 12 to 11 and Salt 11 to 10 (paid).
- **Shake N' Bake (fuel)**: with upgrade 20 at level 1 or more, every use adds `FuelGen` (one hour of fuel),
  and with chance `level %` it adds 9 more hours (10 hours in all). Level 10 here means a 10 % chance.
  **The fuel is not capped on the spot**, but the station's next draw clips fuel to the cap. The overflow
  goes to `Sushi[4][1]` (Overtuned Fuel) when upgrade 28 is owned, and is lost otherwise. Live: the fuel
  was at its cap (41.07B), so each bonus landed in `Sushi[4][1]`. Pepper +1 h (+1.45e11 over the base
  7.3e9 per 177 s), Saffron +10 h (+1.45e12, the 10 % roll), Salt +1 h. FuelGen here is about 1.48e11 per hour.

## Salt: every sushi up to a Tier cut-off gains one Tier

Code, for each occupied Slot, independently:

```
P(lift) = 0.5 ^ max(0, t - (min(UniqueSushi, MaxTier - 10) - 8))       MaxTier = 63, so the cap is 53
```

- `UniqueSushi` is the number of Tiers discovered in a row from Tier 1 (`Sushi[5][n] >= 0`). Once it
  reaches 53, the cut-off is fixed at **t = 45, Tier 46**. Every sushi at Tier 46 or lower lifts for
  certain, Tier 47 has 50 %, Tier 48 25 %, and each Tier above halves the chance. It is a per-piece roll
  with a falling chance, not the Wind's Tier limit.
- A lift goes through the same `"i"` path as a Merge result, so a lift: caps at `MaxTier` (63, so **Tier 64
  cannot be passed**); can roll Copper's +1 on a blue-Fire column; discovers a new Tier (with the discovery
  bucks); gives knowledge XP; and pays the Quickpay bucks. It **never starts a Wind chain**, because Salt
  sets the flag the Wind checks.
- **Combo**: Salt resets the running Combo before the first lift and clears it after the last. So one Salt
  is always one Combo of its own, scoring the sum of the new Tiers, and it updates the best Combo
  `Sushi[4][8]` if it beats it. **Using Salt during a Burst ends the Burst's Combo.**
- Live (save at 04:03:00): the 26 sushi at Tier 46 or lower all lifted. The one Tier 47 stayed (the 50 %
  roll lost), and none of Tiers 49 to 63 moved. The best Combo went from **449 to 692**, exactly the sum of
  the 26 new Tiers. Bucks per 177 s rose about 12 %, matching the new Combo multi. This agrees with #207
  (17 lifted, all at 47 or lower).

**The Combo multi was under-specified in #207.** Code:

```
ComboMulti = 1 + min(10, best^0.3) + 90 * max(0, best - 1500) / (20000 + max(0, best - 1500))
```

It multiplies all bucks. `best^0.3` stops adding at 10 (best of about 2154), but above 1500 a second term
climbs toward +90. A best of 692 gives 8.1x and 4700 gives about 23.4x. **Salt is the cheapest Combo-record
tool there is.** A board full of sushi at Tier 46 or lower scores about the sum of (Tier + 1) over the
board: 100 Slots of Tier 46 would score 4700. That is out of reach of any Burst on this account.

## Pepper: Perfecto doubles one Tier's Knowledge bonus

- **What Perfecto gives** (code, also the description): `Sushi[5][t]` is -1 (not discovered), 0 (discovered)
  or 1 (Perfecto). The per-Tier Knowledge bonus is
  `Research[35][cat] * Sushi[7][t] * min(2, 1 + Sushi[5][t]) * (1 + t/30)`, so Perfecto doubles that
  Tier's Knowledge bonus. It is per Tier, not per piece. It is worth nothing until that Tier has Knowledge
  levels (`Sushi[7][t]`), and its value depends on the Tier's category (`Research[33][t]`: bucks, knowledge
  XP, +1 Cook chance, fuel cap, fuel gen, free Shaker, cheaper upgrades, fuel gen x, Slot effects, Fire
  effects, or Perfecto chance). Tiers 60 to 64 have no entry in that list, so they fall into the bucks
  category (inferred from `0|undefined`).
- **The roll** (code): Pepper walks the 120 Slots in order. For each occupied Slot whose Tier is not
  Perfecto **at that moment**, it rolls
  `PerfectOdds(t) = 0.6 * 0.81^t / (1 + t/8) * (1 + KnowledgeBonusTOT(10)/100)`.
  So it is **one roll per piece**: several copies of a Tier give several chances. A Tier that is already
  Perfecto is **skipped, not rolled**, so nothing is wasted on it, and once a copy succeeds the later copies
  are skipped. Each piece shows a Perfecto stamp or a "Nope".
- **The Perfecto list exists, in the Save**: `Sushi[5]`. On this account Tiers 1 to 35 are Perfecto,
  Tiers 36 to 63 are discovered but not Perfecto, and Tier 64 is not discovered. The Perfecto-chance
  Knowledge category already multiplies the odds by about 95 here, which gives per-piece odds of
  0.67 % at Tier 36, 0.26 % at Tier 40, 0.08 % at Tier 45, 0.026 % at Tier 50 and 0.003 % at Tier 60.
- Live: Pepper on the board at the time (13 non-Perfecto pieces, Tiers 47 to 63) made no Perfecto, as
  expected. Pepper 12 to 11, and `Sushi[5]` was unchanged.
- **"Fill the board before Pepper"**: the idea is right in kind, since more pieces of a non-Perfecto Tier
  give more chances. But **on this account the cheapest non-Perfecto Tier is 36, the Cook-tier maximum**,
  so each extra piece is a Tier-36 Cook (`FuelCost(35)`, about 1.5e10 fuel), or a Tier-35 Cook (about
  8.4e9) that comes out at 36 62 % of the time. 100 pieces of Tier 36 give only about a 49 % chance of one Perfecto. That Perfecto adds +4.8 to the
  "+1 Cook Tier" percentage, a small gain. The big prizes are Tier 40 (fuel cap +483), Tier 50
  (Perfecto chance +5000 %, which compounds) and Tiers 60 to 63 (bucks +300 to +530 % each). Their
  odds are 0.003 % to 0.26 % per piece. **A dedicated Pepper board is not worth its fuel on this account.**
  The free strategy is to Pepper a full board, because every non-Perfecto piece already on the board is a
  free roll. A board-building rule would only pay on an account whose cheap Tiers are not yet Perfecto.

## Saffron: hours of bucks at the current rate

- Code: `bucks += SaffronHRS * CurrencyperHR`, where `SaffronHRS = round(1 + UpgradeQTY(22))`
  (Sasaphrax Saffron, level 1 here, so 2 hours). `CurrencyperHR` is the board's current bucks per hour.
  It includes Plates, Fires, `1.1^UniqueSushi` and the **best** Combo multi, not the running Combo.
- Live: bucks rose 1.331e34 against the usual 3.2e32 per 177 s. The difference, 1.30e34, equals 2 × the
  6.49e33/hr shown. Saffron 13 to 13 (free use).
- So **Saffron's value is proportional to the bucks per hour at the moment of use**. Use it on the parked
  layout, after any Combo record (Salt included), never on a board taken apart for a Burst.

## When Auto should use each Shaker (recommendation for the Auto-loop ticket)

The orchestrator's proposed rule was "each once a day, on a full parked board". The code changes it:

1. **Uses never expire and are not limited to one a day.** Auto has no deadline. It can hold uses and
   spend several at once, and spend a backlog when conditions are best.
2. **Order inside a session: Salt, then Saffron. Pepper whenever the board is full.**
   - **Salt** where its Combo is biggest: a full board after the Bursts, with every piece at Tier 46 or
     lower counting about Tier + 1. It is a Combo of its own and ends a running one, so never use it inside
     a Burst. Its lifts also feed the board's bucks and can discover a Tier.
   - **Saffron** right after Salt and the park, because the new best Combo raises the multi that Saffron
     pays out at.
   - **Pepper** on any full board. Every non-Perfecto piece is a free roll, so it is never wasted, and its
     timing does not interact with bucks.
3. **Fuel**: every use adds 1 hour of fuel (10 hours at 10 %), clipped to the cap. Use Shakers when the
   fuel has room for 10 hours, or when Overtuned Fuel (upgrade 28) catches the overflow, as it does here.
4. Spending several Salts back to back is allowed. Each is its own Combo, and a piece lifted to Tier 47
   by the first one only has 50 % on the next. So a backlog is best spread over boards that hold many
   pieces at Tier 46 or lower.

## For other tickets

- **Cook bonus (map note)**: a Cook writes Tier index `Sushi[4][4] - 1`, then adds
  `floor(BonusCookTierPCT/100 + random)`, then goes through the `"i"` lift. So the result is Tier
  `Sushi[4][4] + 1` (the number the fuel bar shows), +1 more with chance `BonusCookTierPCT %`, and +2 is
  possible only when that is above 100 %. `BonusCookTierPCT` = Quality Freshness level (25) + Knowledge
  category 2 (37.2) = **62.2 % here**. #208 measured 25 of 47 (53 %). Copper can add one more on a blue column.

- **Top Tier (#223)**: a lift (Merge result, Wind, Salt, Copper) is capped at `MaxTier` = t 63, Tier 64
  (`Math.min(MaxTier, t + 1)` in the `"i"` handler). How a 64 + 64 drag is handled is in the merge code,
  which was not read here.
- **Combo-record priority (fog on the map)**: Salt is the record tool, and the multi keeps growing past
  1500 toward 101x.
- **Auto loop / board reading**: with the screen locked, the Game window's Frames freeze while the game
  keeps running and accepting posted input. Auto must detect a frozen Frame (for example an animated
  region that never changes) before trusting a board read, or confirm actions from the Save.
- `NewSushiInstaMoney` reads `UpgradeQTY(22)` (Sasaphrax) and not 35 (Quickpay Fee). This looks like a
  game-side index slip and is noted only so a simulator does not copy the wrong one.
