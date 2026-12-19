# Heat of the East Wind and the Combo: live rules (#207, session 3)

Live session on 2026-12-19, game version as of that day. All input was posted to the game window in the
background (`game.drag` instant 3x preset, `game.click`, `game.scroll`). The game window never came to the
front (checked with `GetForegroundWindow` before, during and after) and the real cursor was never moved.
Slot `rRcC` = row R, column C, 0-based; Slot centre `(49 + C*47, 85 + R*47)`.

## Heat of the East Wind (owned; highest Tier 60, later 61)

1. **Direction.** The Wind walks right from the merge target only, whatever the drag direction. A lower
   sushi to the left of the target is never lifted (`14-*`).
2. **Wrap.** It continues from column 14 to column 0 of the next row (`10-*` -> `11-*`: r1c14 11+11, r2c0 10
   and r2c1 8 lifted).
3. **Chain rule.** Take the board right after the merge (target already +1). Walk right from the target:
   each next sushi is lifted by one Tier if its Tier is strictly lower than the Tier of the sushi to its
   left on that post-merge board (before any Wind lift). The chain stops at the first sushi that is not
   lower and at an empty Slot; it does not skip over it.
   - Any gap counts, not only one Tier below: 35 -> 12 lifted, 10 -> 8 lifted (`16-*`, `11-*`).
   - The first step compares with the merged Tier: 9+9 -> 10 lifted the 9 right of it (`30-*`).
   - Later steps compare with the neighbour's Tier before its lift: 10 (was 9) then 9 was not lifted (`30-*`);
     earlier 37 (36+36), 36 (was 35), 35 not lifted.
   - It stops at the first non-lower sushi: 10 (merged) | 13 stays | 8 stays (`31-*`).
   - A chain of 7 lifted in one Merge: 43 | 38 37 36 13 12 11 10 all +1 (`15-*` -> `16-*`).
4. **Tier limit.** With limit 54 (highest 60): 60+60 -> 61 (a new Tier, allowed), right neighbour 56 not
   lifted (`12-*`). With limit 55 (highest 61): 60+60 -> 61, right neighbour 53 (below the limit) not lifted
   (`13-*`). So the limit is checked on the merged pair, not only on each lifted sushi. Whether the pair's
   Tier before or after the merge is compared, and with < or <=, is not settled (no pair near 55). Since
   every lifted sushi is lower than the target, a per-lifted check could only matter at that boundary.
   The upgrade text updated to "Tier 55 and lower" after 61 was made: limit = highest Tier ever - 6.
5. **Cap of 25.** Not testable on this account: 40 owned Slots with 12 Tier 60/61 and 14 unique Tiers 44-57
   leave no room for a 27-Slot strictly descending run. Keep 25 as an unverified constant.
6. **Locked Slot.** The owned Slots are one contiguous block (rows 0-1 and r2c0-c9), so a locked Slot inside a
   chain cannot occur here; a chain at r2c9 simply ends. An empty Slot stops it (session 2).
7. **Copper.** Clicking a Fire cycles its type: green (Barium) -> blue (Copper) -> pink (Lithium) -> orange
   (Charcoal) -> green (4 types unlocked; `17-*`). Copper's text: "1% chance of getting +2 tiers instead of
   +1, so long as it's not your highest tier." At 1% it could not be observed inside a chain in a session;
   untested. Fire 0 was put back to green.
8. **Merging Tier 60.** 60+60 makes 61 ("NEW" banner); the station had never done it. Bucks per hour went
   3.83e32 -> 4.36e32 after two such merges.

## Moves and swaps

Dragging onto an empty Slot moves the sushi; onto a different Tier swaps the two. Neither is a Merge, neither
lifts anything, and neither ends the Combo (`28b-*`).

## Cooking

- Clicking the sushi on the fuel bar steps the Cook tier +1 and wraps from the max (36 here, Superior Sushi
  Skillz 35/45) to 1. Displayed cost matches `10*1.83^t - t^2` (0-based t), 176 at Tier 6.
- A Cook fills the first empty Slot in row-major order. About 3 of 4 Cooks came out one Tier higher
  (Quality Freshness says 25%; Knowledge adds to it).

## Combo (Combo Meter bought during the session: cost 1.38K bucks)

- Score = sum of the Tiers created: the merged Tier plus every Wind lift's new Tier. 12+13 merge with lifts
  12, 11, 10 scored 46 = 13+12+11+10 (`26-*`).
- Window: the timer bar refills on every Merge and drains linearly in about 5.6 s (159 px at ~28 px/s,
  `combo-timer-*`). A Merge 4.4 s after the previous one (8.1 s after the first) still added (`28*`).
- A Cook ends the Combo at once (0 HITS, `27b-*`). A move or swap does not.
- Best Combo updates live while the Combo runs, and the multi matches `1 + best^0.3`: 46 -> 4.15x,
  198 -> 5.89x, 449 -> 7.25x. Oddity: the first two Combos (9, then 10) left the best at 0.
- **Salt Shaker counts as a Combo:** one Salt use lifted 17 sushi (every sushi Tier 47 or lower on the board;
  none of Tier 48-57 or 60/61) and recorded a Combo of 449 = the sum of their new Tiers; the meter then read
  0 HITS (`32-*`, `33-*`). One use only, so whether "every sushi <= 47" is a rule or chance is open.

## Shaker texts seen (for the shaker ticket)

Salt: "all sushi have a chance of getting a Tier Up". Pepper: "all sushi have a chance to be Perfecto'd,
which means its Knowledge Bonus is 2x bigger". Saffron: "all sushi generate 1 hour's worth of Bucks". Shake N'
Bake: any Shaker gives 1 hour of fuel, 10% chance of 10 hours. Bottomless Shakers 17/20: 17% chance a use is
free. Uses stack past one per day (counts were 11, 11, 12).
