# Can the Tier number on a sushi be read from real Frames with digit templates?

Research for [#208](https://github.com/DarkNoriss/IdleonHelper/issues/208), map [#205](https://github.com/DarkNoriss/IdleonHelper/issues/205). Throwaway branch, no PR.

**Evidence:** one live colour Frame of the supervisor's Sushi Station, taken on 2026-12-19 through the backend's `snapshot` op with the game window in the background (no input sent). The board crop is [`sushi-tier-label-reading/board-2026-12-19.png`](sushi-tier-label-reading/board-2026-12-19.png). It is the Frame cropped at y=40, so Slot centres in it are `(49 + 47*col, 45 + 47*row)`. The prototype is [`label_reader.py`](sushi-tier-label-reading/label_reader.py) (Python, OpenCV 4.13). Its OpenCV calls are the ones the C# backend already uses. A second, live session (below) cooked and merged low Tiers with background input and checked 129 Frames. Each claim is marked **measured** (on this Frame), **template** (inferred from the 59 committed `sushi_t*.png` masks) or **open**.

## Short answer

**Update after the live check:** confirmed on real Frames for Tiers 1 to 63, except 54, 58 and 59 (never on the board) and 64 (nobody has it yet). Every read matched the eye, with 0 errors over 129 Frames. One change was needed: the tens digit must accept a distance up to 6 when the next-best glyph is at least 5 worse, because sushi art shows through the outline ring on some Tiers in the 20s. Tier Vision off reads as an all-empty board. Fire colour does not change the read. The details are in "Live check" below.


Yes, for the Tiers we could see. The label is a small pixel-font number. Its ten digit glyphs read every one of the 38 occupied Slots on the Frame correctly (Tiers 35 to 60, Tier 60 included). The 82 empty or locked Slots read as "no label". There were 0 misses in-sample and 0 misses with each Slot left out of training. A full board takes about 6 ms in Python, against about 85 ms for today's 120 x 59 classify on the same Frame. Ten small digit masks replace the 59 (soon 64) per-Tier templates, so Tiers 60 to 64 need no new art. The parts we could not see are listed at the end: the label colours of Tiers 1 to 34, the regular Plate, Fires other than Barium, and animation frames.

## What the label is (measured)

- **Position.** The label is right-aligned, and the last fill column of the right-most digit is at `centre x + 19`. The fill rows are `centre y + 9` to `centre y + 18` (10 rows). Each digit is 7 px wide, except `1`, which is 6 px. There is a 2 px gap between digits. So `51` and `41` put their tens digit 1 px further right than `60`. Fixed tens/ones cells do not work. You have to parse from the right: read the ones digit at the right edge, then the tens digit one width and the gap further left.
- **Fill and outline.** Each glyph has a bright fill (V 204 to 255, low saturation) inside a 1 px outline. The outline is 8-connected and dark, with a vertical gradient (V 4 to 167). Its hue follows the label's colour band. The outline only hugs the strokes, so the sushi art shows through the holes and corners of a glyph (for example inside the open top of `4`). A whole label rectangle is not label-owned. The pixels that are label-owned are the fill plus the outline.
- **Colour bands.** The label colour changes with the Tier: Tiers 50 to 60 are green, 40 to 49 blue, and 35 to 39 yellow/white. The fill is bright in all three. The outline is darker than V 185 in all three, so one brightness threshold (V >= 185) separates fill from outline with no per-band colour filter. The tightest margins are the blue band's top outline row (V 167) and the green band's bottom fill row (V 204).
- **Glyphs.** The prototype learns each glyph's fill and outline from the Frame. Fill means the pixels bright in every instance. Care means the fill plus the outline pixels dark in every instance. It compares only those care pixels (72 to 105 per glyph) by Hamming distance. Every correct read scored 0. The nearest wrong glyph scored at least 5 (`6` against `8`), and usually 8 to 28. The acceptance used was distance <= 2. An ones position that matches no glyph means "no label".

## Slot state in the same read (measured)

The 41x41 region of an empty owned Slot and of a locked Slot both have no pixels at V >= 120, so today's classify cannot tell them apart. A colour sample near the Slot corner (`centre - 17`) can:

| Seen at the corner (H/S/V, OpenCV scale) | State |
| --- | --- |
| 108/233/104 (blue), 16/159/104 (gold), 175/207/106 (red) | owned Slot. These are Plate colours: on this board, rows 0-2 hold 8 blue, then 12 gold, then 18 red, which is 38 owned. That matches the Slot count seen and `Sushi[1]` giving a Plate per position. |
| 65/99/49 (dark green tile) | locked Slot |
| 64/84/70 (plain background) | no Slot drawn at that position (row 6 col 10 onward, and row 7) |

So one pass reads both labels and corner colours. An owned Slot with no label is empty. An owned Slot whose colour says occupied but has no readable label is flagged as unreadable, as the map's Notes ask. Hot, Cold and Milktoast are named in the Save research. Which colour is which Plate is **open**, and so is what a regular Plate looks like. This board had none.

## Cost (measured, Python on this PC)

- Label read of all 120 Slots, binarise included: about 6 to 7 ms. That is ten 9x12 mask compares per Slot, plus up to ten more for the tens digit.
- Today's read, emulated with the same OpenCV steps as `ImageProcessing.ReadRegions` (HSV mask, 59 `CCoeffNormed` matches per occupied region): about 85 ms. It also reads each Tier 60 as Tier 26 with score 0.60 to 0.63, under the threshold, so as unmatched.
- One Slot is under 0.1 ms. Reading only the Slots that changed is cheap either way. The Frame capture (about 1.5 s for the first `snapshot`, including backend start) costs far more than the read.

## Against the committed per-Tier templates (template)

The 59 `sushi_t*.png` masks were cut at V >= 120. Put through the same reader at that threshold:

- Tiers 1 to 9 parse as a single right-aligned digit, the same as the two-digit layout.
- Tiers 10-20, 22, 23, 25 and 30-39 parse correctly. At V >= 120, their outline is dark and their fill bright.
- Tiers 21, 24 and 26-29 do not parse at V >= 120. Neither do 40-59, which the live Frame shows are fine at V >= 185: their outline sits between V 120 and 185. So the failures say "outline brighter than 120", not "unreadable". The labels of Tiers 20 to 29 are the band most worth checking live.

## Live check (measured, 2026-12-19, background input only)

**How.** With the station open, Tier Vision on and MOVE off, Tiers were cooked into empty Slots, and equal pairs merged to walk one sushi upward, so each Tier was seen on its own Plate and art. Slots were freed by merging spare 60/61/62 pairs on the board (60 and above Merge with no Wind, as #207 found). After each action one Frame was taken and read. The Cook tier, the Fires and Tier Vision were put back as they were. The board now holds a few extra low sushi and 63 as its highest.

**Tiers seen on real Frames:** 1 to 34, 35 and 36 (the first Frame), 37 to 53, 55 to 57, and 60 to 63. Missing: 54, 58, 59 (not on the board in either session) and 64 (not reached). Tiers 37 and above can only be made by merging, because the Cook tier tops out at 36 on this account. [`live-tiers-1-63.png`](sushi-tier-label-reading/live-tiers-1-63.png) shows one Slot per Tier with its read beside it. All of them are right.

**Accuracy.** 129 Frames x 120 Slots. Every Slot that did not change read the same in every Frame, for example `(0,4)=9` in 129 of 129. No locked Slot or blank position ever read as a label. Every working Slot matched the Tier expected from the action: a Merge gives T+1, and a Cook gives the Cook tier or one above.

**Colour bands and margins.** The fill brightness (lowest V of a glyph's fill) is 234 for Tiers 1-9, 196 for 10-19, 191 for 20-29, 230 for 30-39, 235 for 40-49 and 204 for 50-63. The outline is under 185 wherever the art does not show through. So the single threshold V >= 185 holds from Tier 1 to 63. The tightest band is 20-29, at fill 191.

**The one failure, and the fix.** The tens `2` of a Tier 21 scored distance 4 (art pixels in its outline ring), so the old rule (accept <= 2) read 21 as "1". Tiers 25, 26, 28 and 29 also scored 3 to 4. The rule now accepts the tens digit at distance <= 6 when the next-best glyph is at least 5 worse. With that rule, every Tier read right, and no single-digit Tier gained a false tens digit. The ones digit still scored 0 to 2 everywhere. The prototype carries the new rule.

**Tier Vision off.** Every label disappears and the reader returns "no label" for all 120 Slots ([`tier-vision-off.png`](sushi-tier-label-reading/tier-vision-off.png)). An occupied board then looks empty, so a Script must turn Tier Vision on before reading. The corner colour test still tells owned Slots apart.

**Fires.** Clicking the Fire under column 4 cycled it green -> blue -> pink -> orange -> green. The three labels above it (9, 49, 16) read the same in every colour ([`fire-cycle-column4.png`](sushi-tier-label-reading/fire-cycle-column4.png)). The Fire was put back to green. From the Save research, green is Barium, blue Copper and orange Charcoal, so pink is presumably Lithium. That name is **open**.

**Animation.** Frames come about every 0.5 s through `snapshot`. The Frame right after a Cook already showed the final sushi and label. No pop frame was caught, so a read after a Cook or Merge has to wait for the next Frame. A Frame mid-drag was not checked.

**Cook bonus (for the planner).** Of 47 Cooks, 25 came out one Tier above the Cook tier (53%), and none came out two above. A Cook at Tier 32 gave 33 four times in a row. That is far above Quality Freshness alone (1% per level, max 25%), so Knowledge or another bonus adds to it. The account's Quality Freshness level was not read, because this check had no Save access. A planner must read the board after every Cook and never assume the cooked Tier.

**Still open.** The regular Plate (none on this board; the Slots are blue, gold and red Plates). Tiers 54, 58, 59 and 64. The digit glyphs cover them, so they need no new art, only a sighting. Hand them to the top-Tier ticket.

## Consequence for the build

The digit reader replaces the per-Tier templates. When the board-reading build lands it should delete `sushi_t1.png` .. `sushi_t59.png` (the supervisor asked for that), keep the ten digit glyphs, and add a test on saved Frames that covers the 20-29 band.
