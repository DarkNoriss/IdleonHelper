# Auto runs one Cycle per Run, and the Run tells the Queue when to come back

_For the Sushi Station superseded by ADR 0119: it has no Auto, so no Cycle picks the time of the next, and the shop is a Script of its own. How a Run tells the Queue when to come back stands for the other Autos._

**Auto** does not hold the **Game window** while it waits. Each **Run** of Auto is one **Cycle**: open the station, shop, Cook, Merge, park, then return the time of the next useful action. The **Queue** puts the same **Queue item** back at that time, and other Queue items run in between. Any Script may return a next-run time; a Script that returns none runs once, as today. This replaces the fixed `intervalFromArgs` interval for Auto, which keeps working for the Scripts that have one.

The next-run time is the earliest of: fuel reaching the Cook tier's cost while a Slot is empty (fuel is the **Bottleneck**), bucks reaching the next pick's cost plus the reserve ("Let Auto buy upgrades" on), and a ceiling of 60 minutes, never sooner than 1 minute (named parameters). Rates come from the rules module and the Save formulas, amounts from the screen at the end of the Cycle. A Cycle that fails comes back after 5 minutes. A Cycle that finds **Frozen Frames** sends no input, ends, and comes back after 1 minute, doubling to 10 minutes while the Frames stay frozen.

## Considered Options

- **One long Run that sleeps between Cycles.** Rejected. The Queue runs one Queue item at a time, so a Run that sleeps for an hour holds back every other queued Script (Collect Traps, the upgraders) for that hour. A Cycle must reopen the station and re-read the Board anyway, since the player or another Script may have touched it.
- **A recurring Queue item on a fixed interval.** Rejected. The useful wait swings from a minute (fuel for the next Cook) to hours (Slots full, the next upgrade far off); a fixed interval either wakes Auto for nothing or leaves fuel at its cap.

## Consequences

- The Queue engine takes a next-run time from what a Run returns. A recurring Queue item keeps its id across Runs, so its transcript holds the whole Auto session, one Cycle after another.
- The Sushi Station has one Script with modes (`auto`, `merge`, `wind`, `park`, `upgrade`). Only `auto` returns a next-run time; the manual modes run once. A setting changed on the page takes effect at the next Cycle.
- Leaving the Game window between Cycles is safe because every Cycle starts by opening the station, turning MOVE mode off and Tier Vision on, and ends with MOVE mode off.

## Amendment: a Fill hold Cycle stays for fuel, and the Queue takes turns (#267)

Live pass 3 of #244 showed the 1-minute floor costing most of the fuel under the Fill hold: a held Cycle Cooked what the cap held (2 Cooks), ended after 4-8 s and slept a minute while the bar refilled in seconds and sat at the cap. Filling 31 to 99 Slots took about 35 Cycles. Measured on screen for #267 (late account, Cook tier 36): the cap holds 4.29e10 fuel, 2.8 Cooks of Tier 36; the bar refills about 2.0e9 fuel a second, empty to full in about 21 s, one Tier 36 Cook's fuel in about 7.7 s; a Cook shows its sushi 0.3-0.55 s after the click; a drag returns in about 0.1 s.

- **A Cycle stays while its next action is inside the floor.** With no Cook rate budget (the default, ADR 0015's amendment) a Fill hold Cycle that has an empty Slot and is short of fuel waits in the station for the fuel when it comes within `NEXT_CYCLE_MIN_MINUTES`, then Cooks, until the Board is full and its Bursts are played. The wait is `delay` on the Run's cancellation token: Stop and the panic hotkey end it at once. The fuel counted during the wait is the formulas' generation over the time waited; a Cook the screen does not show still ends the Cooks of the Cycle.
- **After the full-Board Bursts the Cycle ends as before** (the Cooks the fuel on hand pays for, Salt and Pepper, park, Saffron, the Knowledge tab, the shop, MOVE off), so every fill gets its park and Knowledge levels.
- **The floor only for a Cycle with nothing to do in that time.** With no budget, a Fill hold's next Cycle comes with the next Cook's fuel (not every empty Slot's, nor 90% of the cap), and under a minute it is said and scheduled to the second; the floor no longer applies. A Cycle with nothing useful within a minute sleeps as before.
- **The Queue takes turns.** A Run that returns a next-run time goes to the end of the Queue. The engine runs the first item that is due in Queue order, so before this an Auto item at the head that came back at once would have run again ahead of items that came due during its Cycle. Now any item that came due while a Cycle stayed in the station runs before the next Cycle. ADR 0090 adds one exception (built in the **Queue**, #671; nothing uses it yet): the item of a **Daily step** can be put first in line. A Cycle is bounded by one fill and its Bursts: at the measured rate about 8 s a Cook at Tier 36 (68 Slots in about 9 minutes), less at the lower Cook tier.
- **The limited mode** (a setting, off by default: "Limit Auto's time on the Game window") keeps this ADR as it was: no waiting in the station, the 1-minute floor, and ADR 0015's wake at every empty Slot's fuel or 90% of the cap.

Considered: ending the Cycle after a fixed stay (say 5 minutes) and coming back at once. Not needed while one fill is the bound and the Queue takes turns; it is the next step if a fill turns out to take far longer live.
