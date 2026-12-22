# Auto reads the fuel from the screen

_#293 and #257, from the #244 soaks 5 and 6. Adds a Game op beside ADR 0008's `readSlots`._

**Auto** reads the number on the fuel line under the Cook cost ("Fuel: 28.4B") with a new generic backend op, `readText`. The screen wins over the Save's fuel and the fuel clock's count.

- **Where a Cycle starts**, the clock counts from the fuel read. One info line says what the screen showed and what the Save and the clock had counted.
- **Before a Cook** that the clock holds less than its cost plus `COOK_FUEL_MARGIN` (0.3) for, Auto reads first and the clock counts from the read. The Cook then goes once the clock holds its cost plus `READ_FUEL_MARGIN` (0.05). In a fill that is about one read per Cook, every 3-4 s. Since ADR 0044, a Cook that waited reads again after the wait and is clicked on a read that shows its cost. Since ADR 0046, a Cook the clock covers also reads first when the count is stale.
- **At a miss** Auto reads the fuel too. It logs what the screen shows. Under the cost, the clock counts from the read and the Cook is tried again when the fuel covers it. Over the cost, the click was lost or the sushi came late, the pace learns nothing from it, and the Cook is tried again at once. Three misses in a row still end the Cooks.

The read counts the fuel as at least the number shown less its last digit's place (`fuelAtLeast`), because the game's rounding is unknown. A line that does not read (a unit with no glyph, a panel over it) leaves the clock as it was before this ADR: the Save, memory, the 30 % margin and the pace PR 310 learns from a miss.

## Why

The clock could not be made right (#293's cause comment, 2026-12-21):

- **Where a Cycle starts** it was off by up to two Cooks, either way. The one Frame that checks it (soak 6, 20:00:41) shows 28.4B. Memory had ended the Cycle before at 1.70e10, about 1.75 Cooks low. The Save it started from gave 3.16e10, about half a Cook high, and that miss followed. A Save's fuel is the game's last cloud write, taken as the fuel at the moment it is received.
- **Inside a fill** the game gave 1-3 % less than the formulas, more under load. A pace learned from one miss misread the start's error as drift, and slid from 99 % to 95 % over a soak.

Every soak since PR 310 (soaks 4, 5 and 6) had 2-4 misses. The screen holds the true number to three significant digits (0.1B = 0.04 of a Tier 33 Cook). That is finer than the clock is right over any span.

## The op

`readText` takes a region, glyph masks (gray: 255 fill, 0 must be dark, other values ignored), a fill V threshold and an accept rule. Each run of columns with a fill pixel in the region's rows is one glyph place. It is matched with the glyph's first fill column on the run's first, so the line reads wherever it is centred. The op answers the joined text ("?" where no glyph was accepted), each place's column, width, glyph and distances, and the Frame's hash. Like `readSlots`, it names no Sushi concept, is recorded in Recordings, and is a read Probe (`POST /game/readText`, with an optional Frame file). A Recording with no `readText` on a step answers "no text", so older Recordings replay as before.

The fuel line's glyphs (`F u e l : . B` and the ten digits) were cut from soak 6's Frames. All 31 of that soak's Frames read as shown, every glyph at distance 0, and the next-best was 2 or more worse. The line is read as `Fuel:<digits>[.<digits>][B]` followed by the flame, a place at least 9 wide that no glyph matches. A unit never seen ("K", "M", "T") has no glyph, so a fuel under 1B shown as "750M" does not read. Whether a fuel under 1000 shows with no unit is a **guess**.

## Considered

- **Fix the clock again** (a pace that comes back up, a margin that grows with the span, a stale-Save check). Rejected: each fix models one error the screen shows directly, and the start's error has two sources that point opposite ways.
- **Read with `readSlots`**. Rejected: it reads right-aligned digits only, and the fuel line is centred text with a point and a unit.
- **Snapshot and read in TypeScript**. Rejected as in ADR 0008: Bun has no image library, and it would be a second matcher.
- **Read before every Cook**. Rejected: a Cook the clock covers with the 30 % margin cannot miss on a count the screen set a Cook earlier. A read costs a capture, about 30-270 ms (ADR 0016).

## Consequences

- PR 310's pace and the miss floor stay as the fallback. While the line reads, a miss teaches no pace: the span since the clock last agreed with the screen is one Cook, under `PACE_MIN_COOKS`.
- A pace learned before this ADR still scales the waits after a read. That costs at most its 1-5 % on a Cook's wait. Not changed here.
- Live acceptance: no "showed no sushi" line at the margin in a soak of 10 Cycles. A miss logs the screen's fuel, and each Cycle logs its start read.
