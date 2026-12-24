# A screen is read before and after each click, and "cannot tell" is an answer

_#473, on the findings of #466. The helper, the reads and the way in are built (#514); live check still open._

This is how a **Script** reaches and reads a screen of the game from now on, for every new screen and every one that is reworked. ADR 0070 already says that input can be lost and must be read back; this adds where to click and what a read may answer.

1. **What stands still is clicked at a fixed point**, but only after a read has shown that the right screen is open. What moves or can be hidden, such as a desk in a town or a menu button, is found as a **Target** first.
2. **A state is read so that "cannot tell" differs from "off".** A switch is read on both of its sides. "Cannot tell" is never taken as done, and nothing is clicked on it.
3. **After a click the Script waits for the change**, then once more for longer. It clicks again only while the state still reads as before, up to a limit. A step that fails is an answer the caller has to act on.
4. **A Lava message is closed first** where it can cover something that is read or clicked.
5. **The reads are tested on saved Frames**, one for each state.

**Construction** is the first screen built this way. Its navigation is written new, not repaired, and the old `game-nav/construction.ts` goes together with the old Scripts that use it.

## Why

The old helpers take a button they cannot see as "already done". On **Construction** the old shelf switch gave the wrong answer 18 of 20 times, because it looks while the switch still slides, and the three Scripts ignore the answer. The trash switch works the same way, and with trash on one click destroys a **Cog** for good.

Both ways opened the screen every time, in 1080 ms the old way and 506 ms at fixed points (median, 2026-12-23). So speed is a gain, but what a read reports is the reason.

## What is shared

One small helper beside `checkedDrag` in `src/bun/scripts/_shared`: read a state, click if it is not the wanted one, wait for the change, answer. It has three answers: the wanted state is there, it still reads as before, or it cannot be told. It is built with the **Construction** navigation. The points, the reads and the way in stay with each feature.

## Considered Options

- **Repair the old Construction navigation**: keep finding things as **Targets** and fix the wrong answers. Less new code, but slower, and its Scripts are being replaced anyway.
- **Old way in, new reads.** Saves little, as the way in is the short part.
- **Move all old screens now.** One way everywhere, but each needs the **Game window** for live checks, and no such fault was measured on them.
- **No standard.** The faults come from the habits of the old helpers, not from **Construction**, so the next screen would start with them again.

## Consequences

- Two ways stand side by side for a long time. Cards, Storage, Items, Alchemy and the Compass keep the old helpers until someone works on them. A new screen does not copy from them.
- A fixed point breaks when the game moves something. Rule 1 lets a Script notice another screen, not a button moved on the right one; there the read after the click fails and the step stops.
- Reading numbers as text and finding a desk as a **Target** fit the standard. The Sushi Station and Research need no change for it.
- `docs/game-input.md` names the helper once it is built.
