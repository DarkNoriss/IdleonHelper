# A Cook on a stale count reads the fuel first

_#293, from the #244 soak 8 (Run `f87dd09c`, main 7e07f40). Amends ADR 0041 and 0044._

Under the **Fill hold**, a **Cook** the fuel clock covers with its cost plus `COOK_FUEL_MARGIN` still reads the fuel line first when the clock's lead over the cost is less than `STALE_FUEL_DRIFT` (0.1) of the generation counted since the line was last read. The read then goes the way of ADR 0041 and 0044. If it shows the cost, the click goes on it. If it shows less, the clock counts from it, waits, and reads again. If the line does not read, the clock decides, as before.

Every read of the line counts as the last read, whether it read or not: the Cycle's start, a read before a Cook, a check after a wait, and a miss. So a line that does not read costs one capture per stale span, not one per Cook.

The span is the clock's `generated()`. It counted the time between a Cook's click and the Board read after it twice, because the Cook's cost is set back at the click. The clock now takes that back, and each second counts once. This also corrects the span a miss teaches the pace over (PR 310).

## Why

Soak 8 had 1 short Cook in 854. It was in Cycle 3, at r4c8, Tier 34: "the Save and generation counted 6.88e+9 for a cost of 4.58e+9; the screen shows 11.4B fuel". The clock held 1.5 times the cost, so the Cook went with no wait and no read. ADR 0044's check covers only a Cook that waited. The clock was at least 2.3e9 ahead of the screen, while another session's tests held the machine at 94-96 % CPU. Soak 9 had 0 in about 1,600.

- **The clock's drift is a share of what it counts.** The game gave 1-3 % less than the formulas in soaks 5 and 6, more under load. The pause about every 30.5 s takes about 1-2 % more (ADR 0044). That the starved game in soak 8 ran further behind is a `guess`. So the clock's error grows with the generation since the screen last set it, and a Cook is safe on the clock only while its lead over the cost is larger than that error.
- **0.1 is about three times the worst drift measured.** The cost of a read is one capture (30-270 ms, ADR 0016). It resets the span, so a run of Cooks on a fresh count reads at most once. The stale case comes mostly after a Burst, whose Merges and drags take tens of seconds with no fuel read.
- **A read's span, not its age in seconds.** Time would read for nothing at a Cycle's start with a large bank, and too late at a high generation, where a few seconds are a Cook.

## Considered

- **Read when the last read is more than a few seconds old** (the idea in the soak 8 comment). Not taken, as above: the error grows with what the clock counts, not with time.
- **Read before every Cook.** Rejected again, as in ADR 0041: a run of Cooks on a fresh read cannot miss on its count, and each read is a capture.
- **Count the cap or a Cook that showed sushi as agreement.** Not taken. At the cap the clock claims the cap, but a game that runs behind can be under it. A Cook that showed sushi proves only the cost, not the clock's lead over it.

## Consequences

- At most one more capture per stale span, usually the first Cook after a Burst.
- `STALE_FUEL_DRIFT` is a guess bound, not a measured one. Raise it if a soak still has a short Cook that went with no read, and lower it if the reads slow the fill.
- Live acceptance: in a soak of 10 Cycles, no "fuel below cost on screen" line on a Cook that went with no wait.
