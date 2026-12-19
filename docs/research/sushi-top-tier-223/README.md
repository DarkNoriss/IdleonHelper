# Sushi Station: the top Tier, and how far away it is (#223)

Throwaway research write-up for [#223](https://github.com/DarkNoriss/IdleonHelper/issues/223), part of map #205.
It is never merged.

## Sources

- **Game code**: the installed Steam game's `resources/app.asar`, file `distBuild/static/game/N.js`, read
  read-only on 2026-12-19 (same build as #222). These parts were read: `_customBlock_SushiStuff("MaxTier")`,
  the Sushi Station's mouse-down and mouse-up handlers (menu `MenuType2 == 102`, `_GenINFO[151]` is the
  picked-up position), the `"i"` trigger of the station's event (one sushi gains a Tier), the Cook path
  (`Sushi[4][4]` and `BonusCookTierPCT`), the periodic Wind-chain pass (`_GenINFO[157]`) and the Salt loop.
  Below, **code** means read there.
- **Save**: the game's own local save (`mySave` in its LevelDB, written every ~177 s), read at 04:05 on
  2026-12-19. `sushi-save.json` is that `Sushi` array.
- **Live**: none. Both Frames taken at 04:09 were identical and showed the board, the Salt count (11) and the
  best Combo (449) from before #222's Shaker uses, while the save already had 10 and 692. The Frames were
  frozen again (the screen-locked hazard from #222), so no input was sent: nothing new could be seen, and
  the merges this ticket can run would not have shown a new label.

`t` is the 0-based Tier stored in `Sushi[0]`; "Tier T" is the 1-based number on screen (`T = t + 1`).

## The top Tier is 64

- `SushiStuff("MaxTier")` returns the constant `63`, so the top Tier is **Tier 64** (code).
- The station builds its sushi art list for `MaxTier + 1 = 64` Tiers, and the Knowledge and Unique-sushi
  loops stop there (code).

## What raises a sushi, and the cap on each

Every tier-up goes through the `"i"` trigger, which sets `Sushi[0][p] = min(MaxTier, Sushi[0][p] + 1)`
and, with Copper under it, may add one more with the same `min` (code). That covers:

| Source | Path | Can it pass Tier 64? |
| --- | --- | --- |
| Merge | mouse-up: source set to `-1`, then `"i"` on the target | no, `min(63, t + 1)` |
| Wind lift | queued at the Merge, lifted later by `"i"` | no, and see below: it never gets near |
| Salt | `"i"` on each piece that wins its roll | no |
| Cook | `Sushi[0][p] = Sushi[4][4] - 1`, `+1` per whole `BonusCookTierPCT`, then `"i"` | no; the Cook tier tops out far below |
| Copper (Fire 2) | the second `min` inside `"i"` | no |

## Dragging a Tier 64 onto a Tier 64

The mouse-up handler (code, MOVE off, target is a Slot) is:

```
if Sushi[0][target] == Sushi[0][source]:
    Sushi[0][source] = -1          # the dragged sushi is removed
    "i" on target                  # target = min(63, 63 + 1) = 63
else:
    swap the two                   # a Swap, or a Move onto an empty Slot
```

There is no top-Tier check anywhere in it. So **64 + 64 is a Merge that loses one sushi**: the dragged
Tier 64 disappears and the target stays Tier 64. The rest of `"i"` still runs on the target:

- the Combo goes on and scores `t + 1 = 64` points;
- bucks gain `NewSushiInstaMoney * CurrencyPerSlot(target)`, the same one-off as any Merge;
- Tier 64's Knowledge gets its usual XP;
- no "new sushi" bonus (Tier 64 is already discovered by then);
- **no Wind chain**: the chain starts only when the merged Tier `t < UniqueSushi - 5`, and 63 never is.

It is not a swap, not a no-op, and not both lost. It trades a Tier 64 (worth 2^63 Tier-1 sushi) for 64
Combo points and one Merge's insta-bucks, so **the planner never merges a Top Tier pair**. A Tier 64 is
otherwise an ordinary sushi: it can be Moved and Swapped, it earns bucks per hour where it sits, and a
Salt on it can only score its Combo points.

## Can a Wind lift or a Salt pass the top?

- **Wind**: no, and it cannot even reach it. The chain starts only if the merged `t < UniqueSushi - 5`
  (`UniqueSushi` = discovered Tiers in a row from Tier 1, 63 here, so `t <= 57`, Tier 58), and each lifted
  sushi must be strictly lower than its left neighbour, so a Wind lift never makes anything above Tier 58
  on this account (Tier 59 once Tier 64 is discovered). Matches #207's "highest − 6" rule on the merged
  pair.
- **Salt**: in principle yes, from Tier 63 to 64, with chance `0.5^(t - 45)` = `0.5^17` (about 1 in
  131 000) per Tier-63 piece per use; it can never pass 64 (`min`). On a Tier 64 a winning roll changes
  nothing but still scores 64 Combo points.

## How far is Tier 64 from this account?

Save at 04:05: the highest sushi is one Tier 63 (`t = 62`); Tiers 1-63 are discovered (`Sushi[5][0..62]
>= 0`), Tier 64 is not. Tier 64 needs a second Tier 63. Counting value in Tier-36 Cooks (`2^35` each),
one more Tier 63 is `2^27` ≈ 134 M Cooks; the sushi below Tier 63 on the board already hold ≈ 105 M,
so the gap is ≈ **30 M Tier-36 Cooks** (22 % of a Tier 63, or about 7.4 Tier 58s).

- **Cooks alone**: fuel gen ≈ 1.48e11 per hour (#222), a Tier-36 Cook costs `10*1.83^35 - 35^2` ≈
  1.53e10, so ≈ 9.6 Cooks per hour, each worth 1.62 Tier-36 Cooks on average (62.2 % come out +1, #222).
  That is ≈ 1.9 M hours, **over 200 years**. Not a path.
- **Wind** is the real engine: one Merge at the top of a 25-long falling staircase lifts every piece on it,
  roughly doubling the staircase's value (a Merge of two Tier 57 with a staircase 57 … 33 to its right adds
  about `2^57`). But Wind stops at Tier 58 here, so everything from Tier 58 up to 63 is plain Merges of
  pairs: the gap is ≈ 7.4 Tier 58s, each of which needs its staircase rebuilt from Cooks at the bottom.
- **Salt** doubles every piece at Tier 46 or lower per use (certain lift), with 10 uses in stock and about
  one more per day.

How many days Wind and Salt make of it depends on the staircase strategy, which is the planner's and the
simulator's job (#215, #216); it cannot be settled by hand here. What is certain: **it is not a one-session
job**. It is something Auto reaches, if at all, over days or longer, and the account's whole history so far
has built 78 % of the second Tier 63. So the planner's rule stays "never merge a Top Tier pair", now
settled from the code instead of waiting on an observation.

## Tier labels not yet seen live

Tiers 54, 58, 59 and 64 were not seen on a real Frame: the board holds no Tier 54, 58, 59 or 64 (it can
make a Tier 54 from its 48 + 48 → 49 → … → 53 merges), and the Frames were frozen this session anyway. The
digit reader (#208) needs no new art for them; the board-reading build's Recordings will pick them up when
they appear. Nothing about them changes a decision.

## State left

No input was sent. Fires, the Cook tier, Tier Vision, MOVE and the board are as found.
