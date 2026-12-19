# Auto runs one Cycle per Run, and the Run tells the Queue when to come back

**Auto** does not hold the **Game window** while it waits. Each **Run** of Auto is one **Cycle**: open the station, shop, Cook, Merge, park, then return the time of the next useful action. The **Queue** puts the same **Queue item** back at that time, and other Queue items run in between. Any Script may return a next-run time; a Script that returns none runs once, as today. This replaces the fixed `intervalFromArgs` interval for Auto, which keeps working for the Scripts that have one.

The next-run time is the earliest of: fuel reaching the Cook tier's cost while a Slot is empty (fuel is the **Bottleneck**), bucks reaching the next pick's cost plus the reserve ("Let Auto buy upgrades" on), and a ceiling of 60 minutes, never sooner than 1 minute (named parameters). Rates come from the rules module and the Save formulas, amounts from the screen at the end of the Cycle. A Cycle that fails comes back after 5 minutes. A Cycle that finds **Frozen Frames** sends no input, ends, and comes back after 1 minute, doubling to 10 minutes while the Frames stay frozen.

## Considered Options

- **One long Run that sleeps between Cycles.** Rejected. The Queue runs one Queue item at a time, so a Run that sleeps for an hour holds back every other queued Script (Collect Traps, the upgraders) for that hour. A Cycle must reopen the station and re-read the Board anyway, since the player or another Script may have touched it.
- **A recurring Queue item on a fixed interval.** Rejected. The useful wait swings from a minute (fuel for the next Cook) to hours (Slots full, the next upgrade far off); a fixed interval either wakes Auto for nothing or leaves fuel at its cap.

## Consequences

- The Queue engine takes a next-run time from what a Run returns. A recurring Queue item keeps its id across Runs, so its transcript holds the whole Auto session, one Cycle after another.
- The Sushi Station has one Script with modes (`auto`, `merge`, `wind`, `park`, `upgrade`). Only `auto` returns a next-run time; the manual modes run once. A setting changed on the page takes effect at the next Cycle.
- Leaving the Game window between Cycles is safe because every Cycle starts by opening the station, turning MOVE mode off and Tier Vision on, and ends with MOVE mode off.
