# Research: what the Minehead screens show, and how they take input

Research for wayfinder ticket #539 (map #537). **Read from the game's code and pictures on 2026-12-24, and looked at live the same day**: the screens outside a game under [Seen live](#seen-live), four played games under [Played live](#played-live). What is left is under [Still open](#still-open).

## Sources

- **N.js**: the installed Steam game, `resources/app.asar`, md5 `48f9e379c345e799b2f119a39b58f375` (file of 2026-12-20). The screen is `ActorEvents_741`: `_event_Minehead` runs each frame, `_event_3` draws, `_event_4` handles the mouse **release**, `_customEvent_MineheadStuff` does the steps. The town is `_event_Node` and the hover menu beside `ResearchQuick0.png`.
- **The game's pictures**: `lib/default.pak` in the same archive. Each is a gzipped PNG at the position and size the asset list in `N.js` gives.
- The rules and formulas are in `docs/research/minehead-save-and-formulas.md` (branch `research/minehead-save-and-formulas`, #538).
- **Our code** at `1f044e0f`: `sushi-station/station.ts`, `game-nav/lava-message.ts`, `docs/game-input.md`.

Everything is **game code** unless a line says **picture** (measured on the game's own pictures, offline), **derived** (follows from the code, not seen) or **live** (seen in the running game).

**Points are Frame points**: the game's `y` + 32 for the title bar, as in `docs/game-data/research.md`. Live, it holds on this screen too, outside a game.

## Short answer

1. **The way in is the Sushi Station's**: the same hover menu in the World 7 town, another button. No walk is needed that the Sushi Station does not already do.
2. **Every place on the screen is fixed**, tiles included, for each grid size.
3. **The tile pictures can come from the game's files.** All 41 kinds look clearly different, so no Frames of each kind are needed. A hidden tile is opaque: nothing under it shows.
4. **During a game Escape and the menu buttons do nothing** (seen live). The only way out is to play to the end.
5. **ATTACK must be seen to land before the next tile click.** This is the one lost click that can cost a life.
6. **A Lava message covers ATTACK**, and its X lies 2 px above ATTACK's area.
7. **Hold a buy click short.** After about half a second it buys again and again.

## Seen live

2026-12-24, 05:02 to 05:09, one character in the World 7 town at one camera place, through Probes. Nothing was bought and no game was started. Frames, cut to the panel: [minehead-screens/](minehead-screens/).

**Lost clicks**, each read back:

| Input | Landed | Seen after |
|---|---|---|
| the Minehead button in the town | 29 of 30 | 32 to 70 ms, twice 0.37 and 0.47 s |
| the X | 30 of 30 | 30 to 115 ms |
| Escape | 10 of 10 | 0.13 to 0.18 s |
| a tab | 60 of 60 | 0.17 to 0.31 s, once 0.67 s |

- Holds of 20, 40 and 80 ms, a third each (not for Escape). **The one miss was a 20 ms click on the town button**, as the 30 ms check in the code predicts. Use 80 ms there.
- This was a quiet game for a few minutes. It says nothing about a game under load.

**The way in**

- **A click on the button's place opens the screen even when the hover menu does not show.** The button is pressed by place, and the code never asks if the menu is open. Not tried: the first click after the town was loaded, before the menu ever opened.
- The button is at the Sushi Station label's Sighting **minus (82, 41)**: label (528, 111), click (446, 70). Clicks from x 412 to 488 and y 50 to 94 all opened it.
- **A hover opens the menu only as the first one after a click.** Later hovers changed nothing, neither opening nor closing it, and `scroll` by 0 did not open it either. That fits what `docs/game-data/research.md` says of hovers (#411). So do not build the way in on a hover: click the paper stack, as `station.ts` does, read the label, then click.
- The other camera places, and the way in from another map, were not looked at.

**The screen**

- It opens on the first tab every time, but **the Upgrades tab keeps the row it was scrolled to**. So read which row is first before any buy.
- **The active tab in one `readSlots`**: 150x26 regions at the three tab points, pixels of V >= 225. The active one has 781 to 908, the others 0.
- **Open or closed**: the pixel (727, 65) is pure red, HSV (0, 255, 255), while it is open.
- **The scroll bar's formula holds** for `f` = 0, 1, 6, 12, 18, 23 and 24.
- **The mouse wheel did nothing** through the `scroll` Probe, by 120 or by 1, up or down. Use the bar.
- The Opponent's name fades in letter by letter for about 0.6 s. The HP and the Depth Charges are there at once and do not move.
- With no Minehead Doubler to place, no Doubler switch shows.

**Reading the text**, with the fonts of `_shared/game-text.ts` on saved Frames:

| Text | Font | `region` top | Read |
|---|---|---|---|
| Lives, currency per hour, base damage, available upgrades | `headingText` | 154 | all but the "/": "11,541?hr", "5,87OBaseDMG" (its 0 is its O) |
| A row's name and level | `headingText` | name 179, level 184, + 52 a row | "BaseDamageI", "Lv96", "Lv6?17" |
| A row's have/need | `titleText` | 206 + 52n | the digits; "." and "/" are missing |
| HP, Depth Charges, tries left | none of ours | | three more fonts to cut |

So for the upgrades only the slash is missing. A read that has a "?" must not pass for a number.

**What a read costs**, eight each, in the running app:

| Read | Time |
|---|---|
| `readSlots`, 72 regions of 40x40 | 31 to 120 ms, mostly under 60 |
| `classify`, 72 regions with 41 templates | 201 to 237 ms |
| `classify`, 24 regions with 41 templates | 87 to 111 ms |
| `classify`, 1 region | 42 to 70 ms |

The templates were stand-ins of 40x40, not the tiles, so this is the time only. **One read of the whole grid is fast enough**: 0.1 s on this account's 5x4 grid.

## Played live

2026-12-24, 05:36 to 05:45, through Probes, on a 7x4 grid: 4 games, 1 won and 3 lost. A throwaway player chose the moves by simulated games and compared each tile with the game's own pictures. Frames, cut so that no name shows: [minehead-screens/](minehead-screens/), `game-*.png` and `dialogue-*.png`.

**The tiles**

- **The game's files are right for a Frame.** 159 tile reads against all 41 kinds and both backgrounds: every one matched. In the middle 40x40, 0 to 150 of 1,600 pixels were off by more than 40 (over half had none off); the nearest other kind was at least 251 off. What was off is most likely the cover still flying away.
- Seen: 5, 6, 7, 8, 1.2X, the Depth Charge, the crown background, plain and Golden covers. **Not seen live**: 1 to 4, 9 and up, the other multipliers, Jackpot, additives, and any other grid.
- All points hold: tiles, ATTACK, the button.

**The numbers**

- **The Hit shown is the one of the rules**, to within the rounding of base damage: a Depth Charge taken by the Block or shown by the button counts as a revealed tile, 1.2X, the crowns (1.51x with one level of Triple Crown Hunter) and Final Round Fury on the last life too.
- So a Script can work the Hit out from the tiles and compare it.
- The HP can move by 1 after START: 10,975,725 on the Opponent tab was 10,975,726 in the game.
- A Turn marked 0 Golden Tiles 16 times of 34, 1 ten times, 2 six times, 3 twice, with 0 to 4 left.

**The icons** (top left points)

| What | Look |
|---|---|
| Life, lost life | red heart, dark grey heart; two rows, x 13 to 118, y 304 to 360 |
| Block | light blue gem in front of the lives. **A used one is gone, and the hearts move up**, so read by colour and not by place |
| Golden Tiles left | a row of small gold squares at x 12 to 118, y 270 to 294; a used one is dark |
| Blue Crowns | three places at x 640 to 708, y 81 to 101, filled blue; the Turn's multiplier at the right ("1.51x") |
| Button | whole; broken with "BUTTON BROKE" for the Turn; "0 USES LEFT" from the next Turn on |

**Clicks and time**

| What | Landed | Seen after |
|---|---|---|
| a tile | 159 of 159 | the first change after 0.20 to 0.45 s, 0.82 s at most; readable after 0.46 s in the middle, 1.07 s at most |
| ATTACK | 18 of 18 | the tiles start to leave after 0.75 to 0.93 s |
| the button | 4 of 4 | 0.52 to 0.63 s |

- Holds of 30, 50 and 80 ms, a third each: no difference but the hold itself. The game was quiet, so this says nothing about one under load.
- **From ATTACK or a lost life to a still new grid**: 3.5 to 4.1 s, 3.6 in the middle. After START 3.5 to 3.9 s.
- A click on a tile 2.6 s after ATTACK did nothing. Later ones were not tried.
- Three tile clicks sent back to back: with 60 ms between them all three landed (once). Sent without a pause (once), the first was a Depth Charge, and the other two were dropped.
- **A game took 86 and 89 s** (8 and 10 Turns, about 50 clicks, with 0.2 to 0.6 s of thinking before each). The other two were held up on purpose.

**A win looks different from a normal ATTACK**: the tiles stay where they are, the HP is gone at once and the head turns and falls. The throwaway player waited for the tiles to leave, took it for a lost click and sent ATTACK again, which did no harm. **So after ATTACK watch the HP too.** After a loss the edge of the panel is red and all hearts are dark. It is red on the last life as well, but weaker and pulsing.

**After the game**

- The screen closes about 3 s after the last ATTACK and Mr. Minehead speaks in a bubble at the upper left, over the town. Won: "Down goes" and the name. Lost twice: a line about blaming the RNG.
- **The bubble does not block**: a click on the Minehead button opens the screen at once with the bubble still there, and the bubble is gone after the screen is closed. By itself it still stood after 15 s.
- **A win gives the try back** (seen): 3 tries before START, 3 after the win, with the next Opponent. After a loss 2, then 1, then "None!" and the time to the reset.

**During a game Escape, the X's place, CODEX and MENU do nothing**, and ATTACK with no tile revealed neither (each tried once).

**While the game deals**, red Depth Charges fly over the panel after START. They leave it before the tiles come, so they tell nothing about where the Depth Charges lie.

**Upgrades**: 99 buys, one click of 50 ms each, all landed and no click bought twice. The level showed the buy within a read or two. Costs matched the formula with `A_MineCost` 1.31 and a discount of 0.5 within 3%, base damage matched it exactly, and the HP of the 14th Opponent matches `A_MineHP` 1.01. Both next Opponents had the number of Depth Charges the Save gives.

## The way in

**The hover menu.** It stands at a fixed place in the town and moves with the camera. While the mouse is over an area of 330x150 px, it opens within 0.3 s:

| Button | Place against Minehead's | Shown with |
|---|---|---|
| Minehead | 100x60 px | square 129 |
| Sushi Station | 82 right, 23 down | square 189 |
| Jelly Operator | 100 right, 81 down | square 187 |
| nothing (the click does nothing) | 82 right, 23 down | square 189 |

- So Minehead is one more Target beside `STATION_LABEL`, or its click point can be worked out from that Target's place. Live, the label's place minus (82, 41) is the click point.
- The button is looked at every 30 ms while the mouse is **down**. A click held under 30 ms can be missed; our default of 80 ms is safe (derived).
- It works only when the character could move: no panel open, no dialogue, and by default the mouse above Frame y 506.
- `openStation` can be shared up to the click: the Lava message, closing panels, the walk to either side, the teleport to the town.

**The head on the map.** The town also has Mr. Minehead himself, a region that opens the same screen when clicked. The menu's button is simpler, as the Sushi Station's way already leads there.

**After opening**, clicks count from 0.1 s on. It always opens on the first tab, with the Doubler switch off.

**Closing**: the X, Escape, or a click on a menu button (the last one derived). **Not during a game**, see [A game that is cut off](#a-game-that-is-cut-off).

## The three tabs

| What | Frame points | Note |
|---|---|---|
| Tabs: Opponent, Upgrades, beaten Opponents | (233, 122), (452, 122), (643, 122) | areas x 132-334, 362-542, 567-720, y 106-138 |
| Close | (727, 62) | x 707-748, y 39-85 |
| **START** | (430, 425) | x 296-565, y 410-441. **Takes a try at once, with no question** |
| Upgrade row `n` from 0 to 5: buy | (648, 200 + 52n) | x 599-697, y 180-221 + 52n |
| Scroll bar | x 709-746, y 142-491 | see below |
| **Doubler switch** | x 13-104, y 247-279 | with it on, a buy click places a Doubler for good. **Never click it** |

What each prints (places are the centre or the left end of the text):

- **Opponent tab**: "Mr. Minehead proudly presents your Nth opponent, NAME:" (centre x 430, y 184), the Depth Charges (y 283), the HP (y 314), the reward (y about 355), tries left (centre x 214, y 411). With none left it prints "None!" and the time to the reset.
- **Upgrades tab**, one line at y 154: lives, Mine Currency per hour, base damage, and how many upgrades can be bought now.
- **An upgrade row**: name, text, "Lv 12/16" or "MAX LV", and `have/need`. The buy button is grey when it cannot be bought. A row above the Research level prints "RESEARCH LV n REQUIRED" and nothing else.
- **HP, base damage and currency per hour** are printed in full, with commas, up to 1e8, and shortened above. **Costs and the currency in a row are always shortened.** So take levels and currency from the Save, and use the screen to check that a buy landed.
- The current Mine Currency also stands at the left (y about 322), in letters that move up and down.

**Scrolling.** The first visible row can be 0 to 24. A press on the scroll bar at Frame y `157 + 13.08 (f + 0.5)` puts upgrade `f` first (derived). The code moves by rows with the mouse wheel too, but live a Probe's wheel did nothing. Nothing says which row is first, so read a name or the picture of a row after it.

**Buying.** One click buys one level, with no question. The mouse held down for more than 30 frames, about half a second, buys again, and then faster and faster. So hold it 20 to 80 ms and read the level after each click.

## In a game

| What | Frame points | Note |
|---|---|---|
| **ATTACK** | (579, 75) | x 528-630, y 54-97 |
| The button that shows a Depth Charge | (152, 77) | x 130-175, y 55-99 |
| Flags on and off | (805, 77) | x 782-829, y 53-102 |
| The Hit so far | centre (435, 67) | moves up and down by up to 2 px, more the nearer the Hit is to the HP |
| HP left | centre x 878 or less, y 130 | not drawn at 0 |
| Lives and Blocks | from (13, 331) up | one icon each: Block, life, or lost life |
| Golden Tiles left | above the lives | one icon each, left or used |
| Button uses / "BUTTON BROKE" | centre (248, 61) | with upgrade 16 |
| Additive bonus | centre (248, 85) | with upgrade 17 |
| Blue Crowns | (640, 81), multiplier at the right | with upgrade 14 |

How the icons look is under [Played live](#played-live).

### The tiles

Tile in column `c`, row `r`, on a grid of `cols` x `rows`: top left `(483 - 29 cols + 58c, 303 - 30 rows + 60r)`, 52x52 to click, drawn 52x54. No grid reaches ATTACK or the lower menu.

| Grid | x | y |
|---|---|---|
| 3x3, 4x3, 5x3, 6x3 | 396-564, 367-593, 338-622, 309-651 | 213-385 |
| 4x4, 5x4, 6x4, 7x4 | 367-593, 338-622, 309-651, 280-680 | 183-415 |
| 6x5, 7x5, 8x5, 9x5, 10x5 | 309-651, 280-680, 251-709, 222-738, 193-767 | 153-445 |
| 9x6, 10x6, 11x6, 12x6 | 222-738, 193-767, 164-796, 135-825 | 123-475 |

- **The files**: `MineTile<id>.png` over `MineTileBG.png`, or over `MineTileBGb.png` with a Blue Crown. Hidden: `MineTileTop0.png`, a Golden Tile `MineTileTop1.png`.
- **Ids 10 to 18 are drawn as 11 to 19**, and id 19 as -1 (picture). This settles an open point of #538.
- **A hidden tile is fully opaque** (picture): what is under it does not change a single pixel.
- **Telling them apart** (picture): the closest two of the 41 kinds are 1.2X and 1.4X, which differ strongly in 251 of 2,808 pixels. Then 200 % and 500 % (302), 1.4X and 1.6X (379), 20 % and 50 % (397).
- **A read by brightness is enough**: with the pixels of V >= 170 in the middle 40x40 of a tile, two different kinds differ in at least 209 of 1,600 pixels. The two backgrounds of one kind differ in at most 150, so the blue one needs its own template to be sure. At V >= 200 it fails: 2 and 7 have no such pixels.
- **Three states by one colour in the middle** (picture): plain cover (48, 63, 75), Golden cover (107, 75, 35), Depth Charge red near the edge (206, 15, 15). Everything else is a black or dark blue ground.
- `classify` in the backend already matches a set of templates in a list of regions, so one call could read the whole grid. Live it took about 0.2 s for 72 regions and 0.1 s for 24.

### Pace

| From | To | Time |
|---|---|---|
| START | the tiles take clicks | 3.8 s (2.2 + 1.6) |
| a click on a tile | its cover is gone | 0.2 to 0.5 s; it flies up to 50 px over its neighbours |
| ATTACK, or a lost life | the next Turn takes clicks | 3.8 s; the old tiles leave from 0.5 s on |
| a win or a loss | the screen closes and Mr. Minehead speaks | 3 s |

- The tile counts at once; only the picture is late. So the next click need not wait for it, but a read of a neighbour may.
- A Turn of `n` tiles takes 3.8 s and the time of `n` clicks and reads. With about 0.6 s a tile (`guess`), a game of 10 Turns with 5 tiles each is a bit over a minute.
- These are timers of the game. In a stall they run late.

## Clicks that are lost or late

The game acts on the **release** and looks only at where the mouse is then. Inside one stall, two clicks can fall together to the last one (`docs/game-input.md`).

- **A tile click that is lost** changes nothing. The tile is still hidden: click again.
- **A second click on a revealed tile** does nothing. A second click on a tile that square 166 saved is **not** safe: the Depth Charge is still there.
- **A late tile click reaches the next Turn only if it is more than 3.8 s late.** Until the new tiles have settled, every click is dropped. The longest stall measured is about 1 s.
- **ATTACK that is lost is the dangerous one.** The Turn goes on, and a Script that believes in a new Turn clicks tiles of the old one. So after ATTACK wait for a sign that only the attack gives: the HP fell, or the tiles left. Click a tile only on a grid that is all hidden again.
- **ATTACK sent twice** does no harm: with no tile revealed it does nothing. So it may be sent again blindly.
- **Do not send a tile click and ATTACK back to back.** If they fall together, only ATTACK counts, which loses the tile but no life (derived).
- A click on ATTACK, a tile and the button never overlap: the areas are apart on every grid.

A sure order (derived): read the grid → click one hidden tile → wait until that tile is not hidden → read it → decide. Before ATTACK, compare the Hit shown with the Hit worked out from the tiles.

## What covers the screen

- **A Lava message** (box x 326-630, y 37-122, from #393) covers ATTACK, the Hit so far and part of the top line, and the tabs outside a game. It ends 1 px above the topmost tiles of the 6-row grids. Its X at (613, 52) is **2 px above ATTACK's area** (y 54-97). A click that lands 2 px lower would also attack (derived), so close it at y 50 or less. ATTACK should work under the message too, as the game only looks at where the mouse is (derived).
- **A Cog, chat bubble or loot** over the screen was not looked for.
- **The dialogue after a game** says "Down goes NAME!..." after a win and one of five other lines after a loss. It does not keep the screen from being opened again (live).

### Won or lost

Read it while the last Turn is still on the screen, 3 s long: after a win the HP number is gone and the Opponent's head flies off; after a loss no life is left. Afterwards the Opponent tab says it surely: another Opponent after a win, the same one after a loss.

### A game that is cut off

- **Escape, the menu buttons, the hotkeys and the X do nothing during a game.** All of them ask the game's `AllowUI`, or stand behind a test that no game runs. This answers the question #538 left open.
- A change of map or of character, a restart or a crash ends it. Then the try is spent and the damage done is lost. The next time the screen opens on the first tab as if nothing had been.
- **A Script that stops in a game leaves it standing.** Nothing runs down by itself: no timer ends a Turn or a game. So the player, or the next Run, can play on from what the screen shows. The one thing the screen does not show is which tile square 166 saved.
- While it stands, no other Script can work: every one of them needs Escape or a menu button.

## Still open

1. Glyphs for the HP, the Hit, the Depth Charges and the tries, and a slash for the heading font. Frames show only some of their digits, so cut them from the game's font pictures.
2. The town button from another camera place, right after a teleport, and with the character by the paper stack. The Sushi Station's way in covers the last two up to the label.
3. Tiles that no game here showed (above), and grids other than 7x4. The pictures and the formula for the places held for all that was seen.
4. Lost clicks under load. None was lost in these minutes.
5. The first moment a new Turn takes a click, between 2.6 and 3.8 s.
6. A Lava message over the screen. It cannot be called up.
