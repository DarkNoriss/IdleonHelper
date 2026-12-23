# Research: what the Construction screens show, and how they take input

Research for wayfinder ticket #466 (map #462). Read from the code, then checked in the live game on 2026-12-23, 23:04 to 23:31 (window 960x572 at 96 DPI, World 7 town). See [Seen live](#seen-live) and [Still open](#still-open).

## Sources

- **N.js**: the installed Steam game, `resources/app.asar` (dated 2026-12-20), read 2026-12-23. The screen is `ActorEvents_481`: `_event_3` is the mouse release, `_event_4` the press, `_event_` and `_event_2` the drawing. The dragged Cog is the actor of type 131. The Codex entry is `_event_cardQuickRef`.
- **Our code** at `61a4eb13`: `game-nav/construction.ts`, `game-nav/helpers.ts`, `sushi-station/station.ts`, `backend/Utils/MouseSimulator.cs`.

- **Live**: the built backend of `61a4eb13`, driven by a throwaway script. Frames are in [frames/construction](frames/construction), cut at the right and the bottom so that no name shows; their points are still Frame points.

Confidence: **game code** unless a line says **live**, **derived** (follows from the code, not seen) or **unknown**.

**Points are Frame points**: `x` as in the game, `y` = the game's + 32 (the title bar, as in `docs/game-data/research.md`). Live: right for every point that was clicked (the list is under [Seen live](#seen-live)).

## The way in

- Codex, tab Quick Ref, entry 8 of 14: any click in x 723-831, y 262-370, so (777, 316). It needs entry 8 unlocked (`KillsLeft2Advance[50][0] < 1`).
- No test of the map or of a dungeon stands in front of it. So it opens on any map (derived).
- This entry sets `OptLacc[34]` to 0. While that is 1, drags, finishing and buying are refused with a popup.
- **Kept from the last visit** (nothing resets them on open; live for the Cog tab and page 8, derived for the shelf): the tab (Buildings or Cog board), the shelf, the spare page. **Reset each time the Cog tab opens**: flag placing off, trash off. So a Script must read tab, shelf and page, but may rely on trash and flags being off right after the tab opened.
- Shrines are Buildings 18-26 on the Buildings tab. Placing a shrine on a map is another menu (29), not needed to level one.

## Where things are

| What                                     | Frame points                              | Note                                                                                               |
| ---------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Buildings tab, Cog tab, close            | (45, 67), (130, 67), (732, 67)            | The other tab is drawn 30 darker                                                                   |
| Shelf switch                             | (300, 67)                                 | Hit x 262-345. From x 346 on, the display switch takes the click                                   |
| Display switch: none, build, Flaggy, EXP | (375, 64)                                 | One click, next mode. Kept in `OptLacc[517]`                                                       |
| Place Flags on/off                       | (500, 70)                                 |                                                                                                    |
| Trash on/off                             | (650, 67)                                 |                                                                                                    |
| Board place, column `c`, row `r` from 0  | (208 + 47c, 128 + 47r)                    | 47 px pitch                                                                                        |
| Left / right Side column, row `r`        | (171, 113 + 33r) / (762, 113 + 33r)       | 33 px pitch                                                                                        |
| Spare place on the page                  | (25 + 47c, 130 + 47r)                     | 3 by 5                                                                                             |
| Page back / forward                      | (35, 350) / (106, 350)                    |                                                                                                    |
| Maker `m`: its 3 characters / COLLECT    | (193 + 47c, 168 + 95m) / (291, 129 + 95m) | Shelf open only                                                                                    |
| **"Trash all"**                          | x 6-133, y 361-403                        | Trash on and `OptLacc[530]` = 1 only. Trashes the page's Cogs with no question                     |
| Building, column `c` of 9, row `r` of 3  | (51 + 85c, 146 + 104r)                    | Opens its panel; again closes it                                                                   |
| Finish / buy / slot button               | panel corner + (289, 60)                  | Corner x: `94 + 85c` for c < 5, else `94 + 85c - 443` held in 9-428; y: `45 + 104r` held in 97-203 |
| Build slot `s` from 0                    | (198 + 75s, 455)                          | Selects its Building; **a second click takes it out**                                              |
| Progress bars on/off                     | (637, 60)                                 | Buildings tab. `OptLacc[58]`                                                                       |

- **The board is the same size and place with the Side columns**: they are two strips beside it (x 158-184 and 747-777).
- **The open shelf covers x 156-326**: the left Side column and board columns 0 to 2. A drag from or to them then means a maker or nothing. So lay Cogs with the shelf closed.
- Our constants use a 48 px pitch. Every point still falls in its place, by 10 px at the worst (board column 11, derived). No bug, but no margin.
- There are fewer than 8 spare pages when fewer spare places are owned: `ceil(CogSlots / 15)`.

## What can be read

- **The three totals**, left: build rate, EXP %, Flaggy rate (Frame y about 387, 430, 473).
- **"PAGE_n"** between the arrows. A different arrow is drawn at the first and the last page.
- **A Cog's numbers: by a click, not by hovering.** A click with trash off opens its box, a second click closes it. It changes nothing.
- **The display switch** prints a boosted number on every Cog of the board and the spare page at once: `a`, `c` or `d`. EXP mode prints the `d` percent, not a Player cog's EXP. Side columns get no number.
- **A Flag's progress**: printed above each placed Flag as `have/need`. With flag placing **off**, a click on any locked place shows its progress and need and changes nothing.
- **A Building**: only with the progress bars **on** are the marks drawn on the grid: a bar, full (`^`), built and payable (`o`), built but short of salts (`p`), at its cap (`C`). So one look tells which Buildings need a click. The panel gives level, cap and need. A selected Building's panel hides the marks under it.
- The picture of each Cog is its own image, so its kind can be told from the picture. Two Cogs of one name with other numbers look alike.

## Input

- **A drag counts only if the game draws at least one frame after the cursor moved more than 15 px, while the button is down.** Without that frame, a release on another place does nothing: no move, no message (derived). `drag` with `instant` moves once and waits `holdTime` (80 ms by default), so a game that stands still for longer than that loses the drag. This would explain runs of lost drags like those of #292, but the Sushi Station is other code: a guess there.
- **A lost drag shows by both places staying as they were.** A drag that counts redraws both at once.
- A place that is taken swaps. Refused in silence: a Small cog on the board, another Cog in a Side column, a locked place, a spare place not owned, a character too low for a maker.
- **Trash on: a click trashes the Cog**, at once and for good. A drag still moves it. So a lost drag is harmless, a click on the wrong screen state is not.
- **Flags** (placing on): a click on a free locked place puts one there while fewer than 4 stand. A click on a placed Flag selects it, and the next click takes it away. A Flag just placed is selected already, so a second click removes it. No drag starts while placing is on.
- **Pages**: one step a click; at either end a click does nothing. So 7 clicks back always reach page 1, from any page, if none is lost. A button held down also steps once a second. **Live: a click held 80 ms often steps two pages**, see [Pages](#pages).
- **The shelf slides for 500 ms**, and clicks on its switch are ignored until it stands still.
- **Collecting** needs the shelf open, a waiting Cog and a free spare place. Otherwise the click does nothing.

## The two ways of reaching a screen

|                           | `game-nav/construction.ts`                                               | `sushi-station/station.ts`                                                          |
| ------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Which tab                 | A template of something on the tab (`flaggy-rate`)                       | One `readSlots` of the tab icons: dark pixels of the active one                     |
| Where to click            | Where the template was found                                             | A fixed point                                                                       |
| After a click             | `waitFor` up to 5 s, or one look at once                                 | `readSlots` that waits for the watched pixels to change, then a second, longer wait |
| A button that is not seen | Taken as "already done": returns **true** (`ensurePage`, `ensureToggle`) | Returns false; the caller stops                                                     |
| A failed open             | Gives up after one try                                                   | 3 tries, with a reason for each                                                     |
| A message over the screen | Not looked for                                                           | `closeLavaMessage` first                                                            |
| The page                  | 8 templates at 0.99 over x 0-500, y 0-600                                | -                                                                                   |

Faults of the old one, from the code:

1. **Not seen is taken as done.** A covered button makes the Script go on in the wrong state. For the trash switch this is the dangerous one: `ensureTrashOff` returns true with trash still on.
2. `collect-cogs`, `trash-cogs` and `construction-apply` drop the result of every `ensure...` call. A false is lost too.
3. `ensureToggle` looks once, right after the click, while the switch still slides. **Live**: of 20 shelf switches it said "failed" 17 times when the switch had worked, and once said "done" on a state that was about to change.
4. `ensureFirstPage` sends 12 clicks blind. 7 are enough, and more do no harm.
5. The page is looked for in an area hundreds of times larger than the text, though the text always stands in one place.

The game gives the new way all it needs here: fixed places, a darker inactive tab, and state that can be read before each click. The reads are under [Reading the state](#reading-the-state).

Speeds and failures of both are under [Speed](#speed).

## Seen live

The screen stands still: two Frames of one state differ only in the strip above it, the XP bar and, on the Buildings tab, the UPG arrows. So fixed pixels can be read.

Clicked and right: the Codex entry, both tabs, shelf, display switch, Place Flags, page arrows, a board place, a right Side column place, two spare places, two Buildings, the progress bars switch. **Not clicked**: trash, "Trash all", COLLECT, the makers, the finish and buy button, the Build slots, a Flag, the EXIT button.

### Reading the state

All with `readSlots`: the count of pixels at V >= `brightV` in a region centred on the point. One read takes about 32 ms and can hold all of them that share a region size. The counts were the same in every Frame, and again when read offline from the saved Frames.

| State                  | Centre, size, `brightV`            | Reads                                                                                                |
| ---------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Active tab             | (43, 83) and (130, 83), 44x12, 240 | Buildings 182 / 0, Cogs 0 / 171. Codex open 59 / 362, town 64 / 397                                  |
| Shelf                  | (312, 73) and (332, 73), 4x4, 150  | closed 16 / 0, open 0 / 16                                                                           |
| Place Flags            | (560, 73) and (579, 73), 4x4, 150  | off 16 / 0, on 0 / 16                                                                                |
| Trash                  | (653, 73) and (672, 73), 4x4, 150  | off 16 / 0. On 0 / 16: from our `cogs-trash` template, not seen live                                 |
| Display                | (375, 58), 40x14, 240              | none 0, build 136, Flaggy 180, EXP 101                                                               |
| Progress bars          | (644, 72), 40x16, 150              | on 165, off 8                                                                                        |
| Page                   | (89, 350), 16x16, 170, by `mask`   | 1 to 8: -521426891, -365442958, -580209319, 1206706947, 694080162, 1006285402, 526214108, 1219693743 |
| Spare place taken      | the place, 34x34, 150              | a blue Small cog 200, free 0. Other Cogs not measured                                                |
| Build slot `s` Trimmed | pixel (198 + 75s, 484)             | Trimmed (246, 215, 111), plain (88, 57, 34)                                                          |

- **Read the tab first.** Every switch region is bright over the town and the Codex too, and a switch means nothing on the other tab.
- With both sides of a switch read, a covered one matches neither state, so "not seen" can be told from "off".
- **The totals, a Flag's progress and the overlay numbers** stand on fixed lines in clear white text (`cogs-page-1.png`, `cogs-display-*.png`), so `readText` or a label read should do. No glyphs were cut, so this is untested.
- In Flaggy mode a Cog without a Flaggy rate prints 0, so a 0 is a number, not a missing label. A 2 by 2 piece prints the same number on all four of its places. The placed Flags' progress labels reach left over their neighbours (here x 648-757) and can cover a number.
- **A Cog's box** opens beside the Cog and covers its neighbours. A Side column Cog's box opens at the top left, over the first spare places. Close it before reading those.
- **A Building's panel**: a full one shows its bar and a bright BUILD button; one short of salts shows `have/need` and a grey UPGRADE button (`building-panel-*.png`).

### Trimmed slots

**6 of the 8 Build slots are drawn as Trimmed**, the first six. The other two are drawn plain. All 8 are owned (#464), so the count above 4 left open there is 2.

### Pages

One click on an arrow, 40 clicks each, page read before and after:

| Hold                    | One page | Two pages | Click to new page, median / worst |
| ----------------------- | -------- | --------- | --------------------------------- |
| 10 ms                   | 40       | 0         | 127 / 251 ms                      |
| 20 ms                   | 40       | 0         | 127 / 593 ms                      |
| 40 ms                   | 39       | 1         | 157 / 250 ms                      |
| **80 ms (our default)** | 34       | **6**     | 220 / 625 ms                      |
| 150 ms                  | 37       | 3         | 286 / 336 ms                      |

A short earlier run also had a double step at 30 and 40 ms (one in 5 each). So hold 20 ms, and read the page after each click all the same. No click was lost. Likely cause: the once-a-second repeat falls inside the hold (guess).

### Speed

|                                    | Old (`construction.ts`)                                                  | Fixed points and state reads                                                 |
| ---------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Open from the town to the Cog tab  | 1080 ms median, 1184 worst, 0 of 10 failed                               | 506 ms median, 1111 worst, 0 of 15 failed                                    |
| Go to a random page                | 969 ms median, 2675 worst, 0 of 20 failed (54 clicks, about 370 ms each) | about 130 ms a click, read included; a walk over several pages was not timed |
| Shelf switch                       | wrong answer 18 of 20 times, 475 ms                                      | 0 of 20 failed, about 250 ms at 20 ms hold                                   |
| Flags switch, display switch, tabs | -                                                                        | 0 of 20, 0 of 24, 0 of 20 failed, 220 to 310 ms                              |

- Both ways reach the screen. The old one takes about twice as long, and its fault is what it reports, not that it misses.
- The page counts of the old way include its own double steps, which it corrects.
- The Quick Ref tab was already the Codex's open tab each time. Opening the Codex on another tab was not timed.

### Drags

One spare Small cog between two free places of page 8. `instant` drags unless said; lost = both places as before.

| Hold                                  | Lost     | One drag |
| ------------------------------------- | -------- | -------- |
| 1 ms                                  | 7 of 20  | 25 ms    |
| 10 ms                                 | 9 of 20  | 31 ms    |
| 20 ms                                 | 2 of 20  | 60 ms    |
| 30 ms                                 | 1 of 60  | 71 ms    |
| **40 ms**                             | 3 of 110 | 93 ms    |
| 60 ms                                 | 1 of 50  | 127 ms   |
| 80 ms (our default)                   | 3 of 110 | 180 ms   |
| 120 ms                                | 1 of 40  | -        |
| 20 ms, moved in steps (not `instant`) | 0 of 60  | 431 ms   |
| 80 ms, moved in steps                 | 0 of 20  | 555 ms   |

- **From 30 ms on, a longer hold does not help**: 1 to 3 in 100 are lost at every hold. So take 40 ms and check each drag, not a longer hold.
- Checked by waiting for the two places to change, a 40 ms drag takes 188 ms in the median and 256 ms at worst. A stepped one takes 472 ms: slower than an `instant` one done twice.
- A lost drag stayed lost when read again 1.2 s later (160 drags were looked at that way, 2 lost), and nothing else on the page changed. In the other runs a drag that showed late would count as lost.
- The user was at the PC for part of this, in another window. Not measured: drags under heavy load, a drag from the spare page to the board or a Side column, a swap, a pause shorter than the check between two drags.

### What closes it and what is in the way

- **Escape closes the whole screen**, back to the town, from the Cog tab and the Buildings tab. With nothing open Escape opens the game menu (#393), so press it only when the tab read says the screen is open.
- **Items, Talents, Map and Players do not block it**: with each one open, the CODEX button was in view and Construction opened. A click on CODEX over Construction closes it and opens the Codex.
- **ATTACKS does block it**: it swaps the menu buttons for the skills, so a click at the CODEX point casts a skill. This happened once here, in the town, with nothing lost. So look for the CODEX button before clicking its point. A second click on ATTACKS brings the buttons back.
- **A Lava message** did not come. From its box in #393 (x 326-630, y 37-122) it would cover the right half of the shelf switch, the display switch, Place Flags, a corner of the progress bars switch and the top edge of board columns 3 to 8 (derived). It leaves the tabs, the trash switch, EXIT and the page row free. So the tab reads right while the switches under it do not: look for the message first, as the Sushi Station does.

## Still open

1. A Frame with trash on. It was left off on purpose: turning it off again takes a click with trash on.
2. A Lava message over the screen, seen live.
3. Collecting, the makers, placing a Flag, and the finish, buy and slot clicks: read in the code, not tried, as they change the account.
4. The glyphs for the totals, the Flag progress and the overlay numbers.
5. A drag onto the board, into a Side column, and onto a taken place.
