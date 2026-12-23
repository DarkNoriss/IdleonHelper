# Research: what the Construction screens show, and how they take input

Research for wayfinder ticket #466 (map #462). **Half done**: read from code only. The Game window was in use by another session's soak on 2026-12-23, so nothing here was seen or timed live. See [Still open](#still-open-needs-the-game-window).

## Sources

- **N.js**: the installed Steam game, `resources/app.asar` (dated 2026-12-20), read 2026-12-23. The screen is `ActorEvents_481`: `_event_3` is the mouse release, `_event_4` the press, `_event_` and `_event_2` the drawing. The dragged Cog is the actor of type 131. The Codex entry is `_event_cardQuickRef`.
- **Our code** at `61a4eb13`: `game-nav/construction.ts`, `game-nav/helpers.ts`, `sushi-station/station.ts`, `backend/Utils/MouseSimulator.cs`.

Confidence: **game code** unless a line says **derived** (follows from the code, not seen) or **unknown**.

**Points are Frame points**: `x` as in the game, `y` = the game's + 32 (the title bar, as in `docs/game-data/research.md`). Not checked for this screen.

## The way in

- Codex, tab Quick Ref, entry 8 of 14: any click in x 723-831, y 262-370, so (777, 316). It needs entry 8 unlocked (`KillsLeft2Advance[50][0] < 1`).
- No test of the map or of a dungeon stands in front of it. So it opens on any map (derived).
- This entry sets `OptLacc[34]` to 0. While that is 1, drags, finishing and buying are refused with a popup.
- **Kept from the last visit** (nothing resets them on open; derived): the tab (Buildings or Cog board), the shelf, the spare page. **Reset each time the Cog tab opens**: flag placing off, trash off. So a Script must read tab, shelf and page, but may rely on trash and flags being off right after the tab opened.
- Shrines are Buildings 18-26 on the Buildings tab. Placing a shrine on a map is another menu (29), not needed to level one.

## Where things are

| What | Frame points | Note |
|---|---|---|
| Buildings tab, Cog tab, close | (45, 67), (130, 67), (732, 67) | The other tab is drawn 30 darker |
| Shelf switch | (300, 67) | Hit x 262-345. From x 346 on, the display switch takes the click |
| Display switch: none, build, Flaggy, EXP | (375, 64) | One click, next mode. Kept in `OptLacc[517]` |
| Place Flags on/off | (500, 70) | |
| Trash on/off | (650, 67) | |
| Board place, column `c`, row `r` from 0 | (208 + 47c, 128 + 47r) | 47 px pitch |
| Left / right Side column, row `r` | (171, 113 + 33r) / (762, 113 + 33r) | 33 px pitch |
| Spare place on the page | (25 + 47c, 130 + 47r) | 3 by 5 |
| Page back / forward | (35, 350) / (106, 350) | |
| Maker `m`: its 3 characters / COLLECT | (193 + 47c, 168 + 95m) / (291, 129 + 95m) | Shelf open only |
| **"Trash all"** | x 6-133, y 361-403 | Trash on and `OptLacc[530]` = 1 only. Trashes the page's Cogs with no question |
| Building, column `c` of 9, row `r` of 3 | (51 + 85c, 146 + 104r) | Opens its panel; again closes it |
| Finish / buy / slot button | panel corner + (289, 60) | Corner x: `94 + 85c` for c < 5, else `94 + 85c - 443` held in 9-428; y: `45 + 104r` held in 97-203 |
| Build slot `s` from 0 | (198 + 75s, 455) | Selects its Building; **a second click takes it out** |
| Progress bars on/off | (637, 60) | Buildings tab. `OptLacc[58]` |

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
- **Pages**: one step a click; at either end a click does nothing. So 7 clicks back always reach page 1, from any page, if none is lost. A button held down also steps once a second.
- **The shelf slides for 500 ms**, and clicks on its switch are ignored until it stands still.
- **Collecting** needs the shelf open, a waiting Cog and a free spare place. Otherwise the click does nothing.

## The two ways of reaching a screen

| | `game-nav/construction.ts` | `sushi-station/station.ts` |
|---|---|---|
| Which tab | A template of something on the tab (`flaggy-rate`) | One `readSlots` of the tab icons: dark pixels of the active one |
| Where to click | Where the template was found | A fixed point |
| After a click | `waitFor` up to 5 s, or one look at once | `readSlots` that waits for the watched pixels to change, then a second, longer wait |
| A button that is not seen | Taken as "already done": returns **true** (`ensurePage`, `ensureToggle`) | Returns false; the caller stops |
| A failed open | Gives up after one try | 3 tries, with a reason for each |
| A message over the screen | Not looked for | `closeLavaMessage` first |
| The page | 8 templates at 0.99 over x 0-500, y 0-600 | - |

Faults of the old one, from the code:

1. **Not seen is taken as done.** A covered button makes the Script go on in the wrong state. For the trash switch this is the dangerous one: `ensureTrashOff` returns true with trash still on.
2. `collect-cogs`, `trash-cogs` and `construction-apply` drop the result of every `ensure...` call. A false is lost too.
3. `ensureToggle` looks once, right after the click, while the switch still slides. It can say "failed" when it worked (derived).
4. `ensureFirstPage` sends 12 clicks blind. 7 are enough, and more do no harm.
5. The page is looked for in an area hundreds of times larger than the text, though the text always stands in one place.

The game gives the new way all it needs here: fixed places, a darker inactive tab, and state that can be read before each click. Which pixels tell the states apart is **unknown** until there are Frames.

`construction-nav-stress.ts` never ran in the logs on this machine, so there is no failure rate.

## Still open: needs the Game window

1. Frames for tests: Quick Ref, both tabs, shelf open, trash on, flags on, each page, a Cog's box, a Building's panel, the four display modes.
2. That the points above are right, and the 32 px.
3. Which pixels tell the active tab, shelf, trash, flags and page apart, and whether the totals, a Flag's progress and the overlay numbers can be read.
4. How often and how fast each way works: `construction-nav-stress.ts` against fixed points.
5. A drag's shortest safe hold, and how often one is lost: one spare Cog to a free spare place and back.
6. What a **Lava message** covers here, and whether Escape closes the screen.
7. Which open panels block the Codex button.
8. How many Build slots are drawn as Trimmed (left open by #464).

About 30 minutes. It collects, trashes, buys and levels nothing.
