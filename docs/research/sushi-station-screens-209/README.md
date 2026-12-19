# The Sushi Station screens, as the Game sees them (#209)

Live session on 2026-12-19 (game version of that day), wayfinder ticket #209 of map #205. All input was posted
to the game window in the **background** through the backend's `click`, `drag`, `scroll` and `key` ops: the
window was never focused, the real cursor never moved. Every point below is in Frame coordinates (the 960x572
Frame `snapshot` returns, the same frame `click` and `drag` take). Slot `rRcC` is row R, column C, 0-based;
Slot centre `(49 + C*47, 85 + R*47)`.

State at start and end: station open on the SUSHI tab, Tier Vision on, MOVE off, Cook tier 8, all 15 Fires
green. It was left that way. Changes made: one level of Customer Surcharge IV bought (Lv 1 -> 2, 1.2e22
bucks); one empty Hot Plate moved and put back.

## Is the station open?

The station is a full-window panel: the "SUSHI STATION" title banner at the top centre (x 255-495, y 32-62),
the Tier Vision button left of it, the bucks-per-hour box right of it, and three tabs at the top right
(`00-start.png`). The existing `sushi_sushi` / `sushi_upgrade` templates are the tab labels. Any of the banner,
the tab strip or the Cook button (`sushi_cook`) tells "open".

**Escape closes it** (posted key 27), back to the town map (`22-after-esc.png`). Escape also closes Storage,
the Gallery, the world MAP and the Research grid.

## Getting there

1. **World 7 town** (map "Shimmerfin Grove"). MAP button `(778,540)` opens the world map with world tabs down
   the left; WORLD 7 at `(38,86)` (`40-map.png`). Double-clicking it selected the town node and turned the
   bottom button into TELEPORT `(316,464)` (`41-*`); we were already in town, so it did not travel and no
   teleport was spent (740 remaining). This is the same flow as the W6 farming script's `teleportToTown`;
   arriving from another world is **not tested**.
2. **The paper stack.** In town, on the upper coral platform, sits a stack of papers with an open book
   (`tpl-paper-stack.png`, about 150x90). Clicking it pops two options above it: "Mr. Minehead" and
   "Sushi Station" (`38-click-papers.png`, `tpl-sushi-station-option.png`). Clicking "Sushi Station" opens the
   station at once (`39-*`). The options sit about `(+110, -50)` from the stack's centre. The character does not
   need to walk there: it worked from about 200 px away, and the hover labels showed even from the far side of
   the screen. The stack moves with the camera, so find it with a template, not a fixed point. It was at
   `(345,140)` with the character standing by the green portal.
3. Walking works in the background: posted Left/Right arrows (VK 37/39) held with `key` `holdTime` walk the
   character (a 350 ms hold right after Escape did nothing; 1-3 s holds walked). Walking is not needed for the
   route above.

Things that are **not** the station (clicked by mistake while searching): the waiter fish with a cloche opens
"The Gallery" (trophies); the chest opens Storage; the big orange whale is scenery; clicking the ground walks
the character there.

The station reopens on the SUSHI tab and keeps Tier Vision and MOVE as they were (`44-*`, `47-final.png`).

## The SUSHI tab

| What | Point / region | How to read it |
|---|---|---|
| Tabs SUSHI / UPGRADE / BONUS | `(787,70)` / `(857,70)` / `(925,70)` | The active tab's label is larger; the templates are the inactive labels |
| Tier Vision button | `(197,48)` | **On**: a pale green outline around the eye and around "TIERS". **Off**: no outline (`tier-vision-on-off-x8.png`, top on, bottom off). The repo's `sushi_tiers` / `sushi_tiers_off` templates are exactly this pair (the same 661-max pixel difference). Off also hides every Tier number on the board (`08-tiers-off.png`) |
| Bucks per hour | box `(548-688, 36-60)` | text, e.g. `6.49e33/hr` |
| Bucks owned | `(760-950, 85-115)` | text, e.g. `4.92e35` |
| MOVE (Movement Mittens) | glove `(780,140)` | pixel `(770,135)`: **on** `(255,137,130)` pale pink, **off** `(239,74,67)` saturated red |
| Salt / Pepper / Saffron | `(833,145)` / `(883,145)` / `(930,145)` | use count under each (11 / 12 / 13 at the time). Not clicked (#222) |
| Cook tier sushi | `(778,210)` | click steps the Cook tier +1, wraps from the max to 1 (#207); Tier number under it |
| Cook cost / Fuel | `(810-900, 195-215)` | `Cost: 638`, `Fuel: 41.1B` |
| Fuel bar | `(762-955, 226-230)` | fill = fuel / cap |
| Cook button | `(932,203)` | `sushi_cook` template |
| Combo meter | box `(757-953, 240-292)` | `32 HITS` (left), best Combo by the trophy `(930,250)`, multi `(920,270)`. Present only with Combo Meter bought |
| Fires | `(49 + C*47, 465)` | one under each column; click cycles green -> blue -> pink -> orange -> green (#207) |

### Plates and owned Slots, from the corner colour

Pixel `(cx-17, cy-17)` of a Slot (top-left inside corner) tells the Plate even with a sushi on it:

| Colour (RGB) | Plate | Count here | Upgrade max |
|---|---|---|---|
| `(30,49,33)` dark green | regular, empty-looking square | 60 | Sushi Slot 50 + 10 base |
| `(106,20,33)` dark red | Hot | 20 | Hot Slot 20 |
| `(104,74,39)` brown-gold | Milktoast | 12 | Milktoast Slot 12 |
| `(9,47,104)` blue | Cold | 8 | Cold Slot 8 |
| `(47,70,50)` panel background, no square | locked position | 20 | - |

So this account owns **100** Slots, not 40: the green squares in rows 2-6 are owned regular Slots, and the
board's 39 sushi all sit on special Plates in rows 0-2. Owned = 10 + 50 + 20 + 12 + 8, the formula from #206.
The locked positions are r6c10-c14 and all of row 7 at the start, but any position can be owned (below).

## Movement Mittens (MOVE)

With MOVE on (`10-move-on.png`):

- **An empty Slot moves**: dragging it onto another empty Slot swaps the two Slots (`16-*`: the empty Hot
  Plate at r1c14 and the regular Slot at r2c10 changed places); dragging it onto a **locked position** moves it
  there and the old position becomes locked (`19-*`: Hot Plate r1c14 -> r6c10, r1c14 then showed no square).
  So the owned Slots are any 100 of the 120 positions, which `Sushi[1]` records.
- **An occupied Slot does not move**: dragging r2c9 (a sushi) onto an empty regular Slot (`11-*`), r0c0 onto
  r1c0 (both occupied, `14-*`), a slow drag and a drag with a 1.2 s hold before moving all changed nothing.
- **An empty Slot onto an occupied Slot**: nothing (`17-*`).
- Clicking a Slot in MOVE mode selects nothing.

So the sushi never travels with its Slot. To move a Plate that holds a sushi, the Script first moves the sushi
off with MOVE off (a move or swap, which #207 showed is not a Merge and does not end a Combo), then turns MOVE
on and drags the empty Slot, then turns MOVE off again. MOVE off also disables every merge drag, so a Script
always checks the glove before merging.

## The UPGRADE tab

- 46 rows in shop order (#206's position order), 6 visible, about 61 px pitch: row centres y = 95, 156, 217,
  278, 339, 400 (`01-upgrade-tab.png`, `02-upg-top.png`).
- Each row: icon, name, description; `Lv N` (or `Lv N/max`) at about x 545; `owned/cost` below it in green
  (`4.9e35/1.2e22`); an orange **UPGRADE** button at `(659, row y)`. A maxed upgrade shows `MAX LV` in gold
  and a grey UPGRADE button.
- Scrolling: posted wheel over the list `(380,250)`; 3 ticks = 2 rows; 40 ticks up reach the top. The
  upgrader's scrollbar geometry (x 725, y 80-413) still holds.
- **A Research-locked row** shows no name, cost or button: only a banner "RESEARCH LV 68 REQUIRED" across the
  row (`upg-locked-rows.png`). Here: the last unlocked row is Fuel Capacity V (position 40, Research 67), then
  five banners for Research 68, 70, 71, 72, 73 (positions 41-45: Potassium Firelighter, No Tax on Tips, 3rd
  Degree Searing, Customer Surcharge V, Rift Guy's Upgrade). This matches #206's `UpgLvREQ` exactly.
- **A purchase**: one click on UPGRADE buys one level at once, with no confirm popup. In the very next Frame
  (about 200 ms) `Lv 1` read `Lv 2`, the cost went 1.2e22 -> 1.4e22 and the text +10% -> +20%
  (`buy-before-after.png`); bucks per hour went 5.59e33 -> 6.49e33. Confirm a purchase by reading the row's
  `Lv` again, or the Save.
- Not seen: an unaffordable row (every unlocked row was affordable at 4.9e35 bucks). Expect the cost text to
  change colour; confirm when it happens.

### Research gating: max over characters or the active character?

The active character (NotesMiner2) shows **Research Lv. 67** in the Research grid (town desk, `45-desk.png`),
and the shop unlocks exactly to Research 67 (68 locked). That fits both readings, so it does not decide the
question. It is settled by a Save with another character whose Research differs from the active one's: if any
character has Research >= 68 and position 41 stays locked, the game uses the active character's. The Save read
(#210/#213) can answer it without more clicking.

## The BONUS tab

`06-bonus-tab.png`: "You've cooked up 63 unique pieces of sushi", then one cell per Tier (1-63) with the sushi
art and its Knowledge level (`Lv 15` ... `Lv 0`). A sparkly "?" marker sits on Tiers 1-60 and not on 61-63;
a red "LEVEL UP" badge sits on Tiers 61 (Lv 8) and 62 (Lv 2). What the "?" means (Perfecto? discovered?) and
what "LEVEL UP" does were not tested; they belong to the Shakers / Knowledge questions (#222 and the map's
fog).

## Popups and covers seen

- None of the station's own actions (buy, MOVE, Tier Vision, tab switch) raised a popup.
- The "NEW" banner when a new Tier is made (#207) covers part of the board for a moment.
- Town overlays: the Quest Helper box top right, other players' name tags. Hover labels seem to follow the
  **last posted mouse position** (inferred, one sighting): after a click at `(780,140)` the town showed the paper
  stack's two labels when walking put the stack under that point (`25-walk-right.png`). A Script that reads the
  town should expect such labels.
- Storage, the Gallery, the MAP and the Research grid each cover the whole window; Escape closes each.

## Not answered here

- **Which column a new Charcoal Fireplace lights**: Charcoal Fireplace is at max (15) on this account, so every
  column already has a Fire. Not observable here.
- **Potassium (purple) Fire**: locked behind Research 68.
- Arriving in the W7 town from another world (teleport flow, and where the camera lands).
