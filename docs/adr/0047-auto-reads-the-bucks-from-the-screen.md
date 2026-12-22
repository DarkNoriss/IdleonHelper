# Auto reads the bucks from the screen

_#349, from the #244 soaks 7 and 8. Uses ADR 0041's `readText` op on a second line._

**Auto** reads the bucks number in the station's side panel ("2.16e35", over the Shakers) with `readText`, and the screen wins over its own count of bucks, as it does for the fuel.

- **Before each shop visit** (the one where a Cycle starts and the one after the Saffron; none while Auto may not buy), Auto reads the bucks on the SUSHI tab and its count starts from the read: what the Save, memory, the purchases and the Saffron had counted is dropped. The visit then counts its purchases at the Save's prices, as before.
- **Before the Cycle's summary**, Auto reads once more. The summary, the next steps and the count carried to the next Cycle (`memory.bucks`) take the read.
- Each read that reads logs one info line with what the screen showed and what Auto had counted, so a soak says what a Saffron really paid. A read that does not read logs nothing, as for the fuel.

The read counts the bucks as at least the number shown less its third significant digit's place (`bucksAtLeast`), as `fuelAtLeast` does: the game's rounding is unknown. The game drops trailing zeros ("9.3e34", "3e34"), so the third digit's place is the step for every form (`guess`). That is up to 1 % low, so a pick that costs within 1 % of the bucks waits for the next read. A line that does not read leaves the count as it was before this ADR: the Save or memory, less the purchases, plus `saffronBucks`.

`saffronBucks` now rates the parked Board Auto read last, not the Save's Board, as the game pays by the Board it holds (the fallback's error, not the read's).

## Why

The count could not be made right (#349):

- **Soak 7**: after a Saffron the count was 3.11e32 while the screen showed 8.14e36, about half of what the Saffron paid.
- **Soak 8**: after a Saffron the count was 1.1e35 short of the screen (0.7 % of what it counted), and it stayed at 1.46e35 through two more Cycles at 1.03e36/h, because memory's count wins for a cloud-write interval and hears of no income (#318).

The two gaps differ by orders of magnitude, so they are not one error in one formula. `guess`: soak 8's is the Save's Board under `saffronBucks` against the parked Board the game rated; soak 7's is unknown. Whatever the cause, the screen holds the bucks to three significant digits, finer than the count is right after a Saffron or a few minutes of income.

## Considered

- **Fix `saffronBucks` only.** Rejected as the fix (kept as the fallback's): it does not explain soak 7, and the count still misses the income between Saves.
- **Read the bucks on every shop row ("4.9e35/1.6e33").** Rejected: two significant digits, and the rows move as the shop scrolls.
- **Read on the UPGRADE tab.** Rejected: whether the side panel's bucks line shows there is unknown; Auto reads on the SUSHI tab, where it is seen on every Frame.
- **Read after each purchase.** Rejected: each buy already checks its row's level changed on screen, and a read costs a capture (ADR 0016).

## Consequences

- Memory's count after a Cycle whose end read worked is the screen's, so #318's carry rule now carries a read, not a ledger.
- The glyphs (the ten digits, "." and "e") are cut from soak Frames; every place of ten Frames matched at distance 0. A number under the e-notation threshold (shown with a unit, or bare) does not read; its format is a **guess** and is not in the glyph set.
- A replay step answers "no text" to a `readText` whose request it did not record, as it did to any `readText` on a step with none, so a Recording of the fuel read replays with the bucks read beside it.
- Live acceptance: each Cycle logs its bucks reads, and after a Saffron the count is within the read's step of the screen.
