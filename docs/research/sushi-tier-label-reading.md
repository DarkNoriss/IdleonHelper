# Can the Tier number on a sushi be read from real Frames with digit templates?

Research for [#208](https://github.com/DarkNoriss/IdleonHelper/issues/208), map [#205](https://github.com/DarkNoriss/IdleonHelper/issues/205). Throwaway branch, no PR.

**Evidence:** one live colour Frame of the supervisor's Sushi Station, taken on 2026-12-19 through the backend's `snapshot` op with the game window in the background (no input sent). The board crop is [`sushi-tier-label-reading/board-2026-12-19.png`](sushi-tier-label-reading/board-2026-12-19.png). It is the Frame cropped at y=40, so Slot centres in it are `(49 + 47*col, 45 + 47*row)`. The prototype is [`label_reader.py`](sushi-tier-label-reading/label_reader.py) (Python, OpenCV 4.13). Its OpenCV calls are the ones the C# backend already uses. Each claim is marked **measured** (on this Frame), **template** (inferred from the 59 committed `sushi_t*.png` masks) or **open**.

## Short answer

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

## Where it fails, or may fail (open)

- **Tiers 1 to 34 were not on the board.** We have not checked live that their bands keep fill >= 185 and outline < 185. The templates suggest the glyph shapes are the same. If a band's fill is darker or its outline brighter, the threshold becomes a short per-band list, or Otsu per label strip.
- **Fires other than Barium (green) and the regular Plate** were not seen. The label sits on top of the art, so Plate and Fire should not change it, but this is unverified.
- **Animation.** Only a still board was seen. Labels during a Merge or Cook pop, during a drag, under the cursor or a tooltip, or when the Tier Vision toggle is off were not checked. With Tier Vision off there is presumably no label, which the reader reports as "no label". That is one more reason every Script turns Tier Vision on first.
- **Sub-pixel drift.** Every label on this Frame sat at the same offset. The committed templates were matched at offset (0, 0), which suggests a stable layout across captures, but other window sizes were not tried.

## How to close the open parts (live, a few minutes, background clicks only)

1. Cook into empty Slots at low Cook tiers. The Cook button and the Cook tier picker are background clicks. Take one Frame per band (1-9, 10-19, 20-29, 30-34), then run the reader.
2. Repeat with Tier Vision off to confirm the label is gone.
3. Take a Frame right after a Cook to see the pop animation.

These were not done in this dispatch: the orchestrator held the Game window for the #207 foreground test.
