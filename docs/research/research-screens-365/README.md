# The Research screens, as the Game sees them (#365)

Live session on 2026-12-22, 18:37 to 18:44 local time, for wayfinder ticket #365 of map #362. All input went to the Game window in the background through Probes (ADR 0006), with the Windows session locked. Points are Frame coordinates (960x572).

Sources: **live** = seen in this session. **Code** = read in the installed game's `N.js` (file dated 2026-12-20), the handlers under `MenuType2 == 96`. The game's own coordinates are Frame coordinates with y smaller by 32 (the title bar); x is the same.

## Short answer

1. **Everything a Script needs works with posted background input**: opening, selecting, moving Lenses and moving Grid shapes. Turning is locked on this account (level 90), so it was not tested.
2. **Drops are exact.** A shape moves by exactly the drag's length. A Lens snaps to the Observation it is dropped on.
3. **The best check is the "Current Research" rate**: it is exact to the digit and follows each move. The coloured squares can lag behind the real state.
4. **Shapes depend on the order they are moved in.** A square two shapes touch stays with the one that had it first. Moving a shape away and back can lose squares: it cost 1.6% here.
5. **The Local save shows a change up to about 3 minutes later.** A Script cannot use it to check a move.
6. **The screen confirms #363's measured rate**: 13,305,367 XP/hr, all digits. Two layouts also gave the additive part that #363 could not measure.

## Opening and closing

| Step | Point | Notes |
|---|---|---|
| MAP | `(778,538)` | |
| WORLD 7 tab | `(38,86)` | One click also selected the town, Shimmerfin Grove |
| TELEPORT | `(316,464)` | Costs one teleport (739 to 738). In town within 4.5 s. Tested from World 6 |
| Desk | not fixed | Opens Research at once, no label or menu (`01`, `03`) |
| Close | EXIT `(923,50)`, or Escape | Both tested |

- **The desk moves with the camera.** After a teleport it was at `(235,160)`. Look for it with a template.
- **The character can hide half of it.** Clicking the desk also walks the character onto it (`02`). Use two Targets: `tpl-desk-left.png` (lamp) and `tpl-desk-right.png` (plant). In both views where one was hidden, the other matched at over 0.999.
- **Research is not in the Codex's Quick Ref or its EZ Access list**, and the desk is the only opener found in the code. So a Script must take the active character to town.
- **Coming back costs a second teleport, and AUTO is off after each one.** Click AUTO `(443,538)` to turn it on again; its label reads ON or OFF.

`tpl-research-exit.png` tells "open": it matched at over 0.999 in every mode tried, and at 0.76 at most in town.

## Controls

The screen has three modes. The bottom left panel shows which one is on.

| Control | Region or point | Notes |
|---|---|---|
| Grid square, column c, row r (0-based, index = c + 20r) | centre `(29 + 30c, 70 + 30r)` | Click selects, a second click deselects. Only in the plain mode |
| UPGRADE | x 507-602, y 443-480 | Shown only with a square selected. **Buys at once, no confirm** (code; not clicked) |
| POSTY NOTES | `(46,450)` | Toggles. From level 10. Read-only information |
| ADJUST SHAPES | `(100,450)` | Toggles. From level 20 |
| Shape opacity | slider x 300-454, y 474 | Only with no shape selected. Saved in `Research[7][1]` as `(x - 300) / 1.54`. A quick click missed it once; a 300 ms hold worked |
| Turn left / right | about `(163,453)` / `(574,453)` | Code only: shown from level 90 with a shape selected, 5 degrees a click. The right one covers part of where UPGRADE is in the plain mode |
| Observation o | centre `(661 + 38 * (o % 8), 91 + 40 * floor(o / 8))` | No pages or scrolling. The row height becomes 37 from 65 Observations and 33 from 73, so it stays 40 for the 43 that exist |

**Safety:** both mode buttons are ignored while a square is selected, and UPGRADE exists only then. So a Script that never selects a square cannot buy one.

## What is on screen

| Number | Where | Seen |
|---|---|---|
| Research EXP per hour | right panel, nothing hovered, about y 438 | 13,305,367. All digits up to 1e9, short form above (code) |
| Research Points left | plain mode | 11 |
| Points at the next level | plain mode | +1 at 69 |
| Research level | bottom bar, while Research is open | 68, with its EXP |
| Observations found | right panel | 26 |
| Shape position and angle | shapes mode, shape selected | "Located at (416,145) with a 0° rotation", the exact `Research[6]` values |
| Per Observation: Insight level, EXP, EXP rate, Insight rate | right panel, mouse on it | `04`, `05` |
| Per square: name, effect, level / maximum | bottom panel, square selected | `07` to `09` |

- **Not on this screen**: Observation rolls left, lowest and highest roll, AFK rate, banked time. So #363's 9 rolls, 2 to 105 and 73% are still unchecked. The Save held 9 rolls before and after.
- **"Insight rate" on screen is not what is paid.** It is the paid rate times the EXP multiplier: 14,914 shown for Observation 10, 19.129 paid, multiplier 779.67. Do not calibrate Insight on it.
- **The right panel shows what the mouse is over**, and the posted mouse stays where the last click or drag ended. To read the total rate, first click an empty spot such as `(700,380)`.

### Squares

- **Not buyable yet**: nothing is drawn. **Level 0, buyable**: light stone. **Partly bought**: part dark. **Maxed**: dark with a full border.
- A boosted square has the colour and sign of its Grid shape.
- With a square selected the level text is white at 0, grey-green when partly bought, gold at the maximum. UPGRADE is light when a buy is possible, darker when not (`tpl-upgrade-ready.png`, `tpl-upgrade-off.png`).
- **The two button images cannot be told apart by gray matching**: each scored 0.96 to 0.99 on the other. Use brightness or the level text.
- "No points left" was not seen. By code it gives the same dark button.

## Lenses

- **Grab**: press within about 17 px of the centre, less when Lenses share an Observation and are drawn smaller. With two on one Observation, the lower slot number sits up and left (6 px each way) and is taken first when both are in reach.
- **Drop on a found Observation**: it snaps there (`19`).
- **Drop on empty clipboard**: it stays there, unplaced (`20`).
- **Drop on an Observation not found, or above the character's level**: it jumps to a random empty spot (`21`; level case by code).
- **Drop on a full Observation**: it is placed and one of the others, chosen at random, jumps out (`22`). So empty an Observation before filling it.
- Speed: 12 of 12 `instant` drags landed, 0.3 s apart. About 0.9 s each with the capture between them.
- A Lens can be moved in any mode tried (they were moved in shapes mode).

## Grid shapes

- **Select** by a press inside the shape. With shapes on top of each other the highest number wins (code).
- **At 0 opacity shapes are invisible, but still work.** The supervisor's setting is 0. So take positions from the Save or from "Located at", not from the picture. The colour of a square tells its shape at any opacity.
- **Moves are exact**: +40,+90 took 416,145 to 456,235.
- **Limits** (code): x from 10, right edge to 616, y from 20, bottom edge to 375, in game coordinates. A step over a limit is ignored on that axis.
- **A square keeps its shape until that shape leaves it.** Only then can another take it.
  - Moving the cyan hexagon away and back left it without squares 70 and 89, which the blue circle had taken. The rate fell from 13,305,367 to 13,095,199 (`16`).
  - Moving the blue circle away and back returned them (`18`).
  - So a plan must say which shape owns each shared square, and the Script must place the owner first, with the other out of the way.
- **The picture lags.** After an `instant` drag the hexagon was away but its squares were still cyan, while the rate had already changed (`14`). A click on the shape redrew them. In the code the data is worked out about 10 frames after a move, and the picture is drawn just before that.
- **After that `instant` drag the rate read 12,109,129; once the shape was clicked, 12,721,648**, because the blue circle had then taken the freed squares. So click the shape once more after dropping it, then read.
- **Turning** (code only): a turn starts the same recalculation as a move, so the data should follow without a drag. The picture would stay old until the next click or drag. That would explain IdleonToolbox's advice. Test it on an account with level 90.

## A drag can fall short

One of 8 slow shape drags stopped early, at 114,242 instead of 268,97 (`17`). The game wrote its Local save during that drag: the save holds the shape at 103,253, mid-way. **Guess**: the write stalled the game, and part of the drag was lost. Every drag needs a check. "Located at" gives the exact place to drag from again.

## The Local save

- It is written about every 177 s. **No move triggered a write.**
- The save with the mid-drag shape was readable 3.6 to 5.9 s after that moment.
- So a moved piece shows after 4 s at best and about 3 minutes at worst.
- **A reader can briefly get an old version**: one read, 1.4 s before the new save appeared, returned the version from two writes earlier. Ignore a save whose `CloudsaveTimer` is lower than the last one seen.

## The formulas, checked on screen

| | Screen | #363's formulas |
|---|---|---|
| Research EXP per hour | 13,305,367 | 13,305,367 measured from the Save |
| Square 110's effect | +127% | 127.2 |
| Square 70 with the cyan shape against the blue | x1.01605 | x1.01605 |
| Green shape away from 93 and 94 | 8,922,115 | 8,922,116, with the sum below |
| Observation 22's part of the rate | 59.348% | 59.348% |
| One Lens taken off Observation 13 | -7.8412% | -7.8412% |

The last three need Emporium 46 counted as owned (+6 points of Kaleidoscope effect).

**The additive part can be measured from two layouts.** With the cyan shape on 90, 110 and 112 the rate was 13,095,199, without it 12,721,648. The shape's share of those three squares is 49.6 points. So the sum is **1 + 1639/100**, and everything outside the sum multiplies by 44.8. The green shape test did not go into this number and agrees with it to about 1 in 7 million, so it holds. This answers what #363 left open, without adding up 40 sources.

## The game's clock

Between the saves readable at 18:41:24 and 18:44:22 the game counted 156 s in 178 s of real time: **88%**. #364 saw 76%. The session was locked and other programs kept the PC at about 65%. **The comparison with the session unlocked and the PC idle was not possible** and is still open.

## State left

- Every shape is at its old position with its old squares, opacity is 0, and the rate is 13,305,367, checked on screen and in the next Local save.
- **One difference with no effect**: Lens slots 1 and 4, both Magnifying Glasses, changed places (Observations 22 and 13), because the full-Observation test pushes a random one out.
- No square bought, no roll used: grid levels and rolls are the same in the Save.
- The character is back at Chieftain Stairway (World 6) with AUTO on. **Two teleports were spent**, and it was away for about 5 minutes.
- The app was stopped.

## Not answered

- Turning shapes, live.
- Rolls and AFK rate against the game: not on this screen.
- UPGRADE with no points left, and a buy.
- The game's clock with an unlocked session and an idle PC.
- The app had no Save this time ("signed out, or its first Save has not loaded"). The saves here were read with the #224 prototype.
