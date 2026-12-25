# The Daily Auto is an ordered plan on the Queue, not a Script of its own

_#616 of map #615. Not built. Amends ADR 0012: the Queue still takes turns, with one exception._

The things to do each day should be played in a fixed order, but the **Queue** keeps none between Autos: it runs the first due **Queue item**, and one that comes back goes to the end. The **Daily Auto** is a small module in the main process that holds the **Daily plan**. It asks the Queue to run the item of the next **Daily step**, waits for how that **Run** ended, and goes on. It sends no input to the game, and each Auto stays a Script with its own Queue item.

That keeps what already hangs on a Queue item: the **Freeze check**, starting over after a **Game restart**, the transcript, the past Cycles and the settings. A step can fail without taking the others with it.

The Queue gets two new abilities:

- **Run this item next.** The item becomes due and goes first in line. It does not cut off the Run in progress, and a paused or **Blocked Queue** still starts nothing.
- **Tell how the Run ended**: completed, with what the Run returned; failed; cancelled; or cut off by a freeze, and whether it starts over. An item that is removed before it ran is told too, so that the plan never waits for a Run that will not come.

## Considered Options

- **One new Script that plays all steps in one long Run.** Rejected. The order would be trivial, but the Run holds the Queue for the whole plan, which ADR 0012 rejected for a single Auto. A freeze in the last step starts everything over, and the Script would need the inside of every other one.
- **Nothing new: the Autos' due times set so that they fall in order.** Rejected. It is the least to build, but one long Run or one retry changes the order, and nothing knows when the day is done.

## Consequences

- "Completed" does not mean that the step's work was done. The Autos catch most of their own failures and end normally with a time to come back, and a Run that found nothing due ends the same way. A step therefore has to say more than the Queue can: #620 decides what.
- This ADR does not decide when the plan starts (#617, ADR 0091), what follows a failed step (#618), whether other items wait meanwhile (#619), or what a step may spend (#621).
