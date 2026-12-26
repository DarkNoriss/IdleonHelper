# The Daily Auto is an ordered plan on the Queue, not a Script of its own

_#616 of map #615. The Queue's two abilities are built (#671), and Construction Auto can do Buildings, Flags or Jewel Cogs alone (#672); the **Daily Auto** asks for the **Daily steps** (#675), the short entries are not played yet (#676). Amends ADR 0012: the Queue still takes turns, with one exception. Changed by ADR 0092 (#631): the **Daily plan** is the end of the **Due list**, not all that the Daily Auto plays._

The long things to do each day should be played in a fixed order, but the **Queue** keeps none between Autos: it runs the first due **Queue item**, and one that comes back goes to the end. The **Daily Auto** is a small module in the main process that plays the **Due list**: short entries whenever they are due (ADR 0092), and once each **Game day** the **Daily plan**. For each it asks the Queue to run that entry's item, waits for how that **Run** ended, and goes on. It sends no input to the game, and each Auto stays a Script with its own Queue item.

That keeps what already hangs on a Queue item: the **Freeze check**, starting over after a **Game restart**, the transcript, the past Cycles and the settings. A step can fail without taking the others with it.

The Queue gets two new abilities:

- **Run this item next**, for all its jobs or for some. The item becomes due and goes first in line. It does not cut off the Run in progress, and a paused or **Blocked Queue** still starts nothing.
- **Tell how the Run ended**: completed, with what the Run returned; failed; cancelled; or cut off by a freeze, and whether it starts over. An item that is removed before it ran is told too, so that the plan never waits for a Run that will not come.

## Considered Options

- **One new Script that plays all steps in one long Run.** Rejected. The order would be trivial, but the Run holds the Queue for the whole plan, which ADR 0012 rejected for a single Auto. A freeze in the last step starts everything over, and the Script would need the inside of every other one.
- **Nothing new: the Autos' due times set so that they fall in order.** Rejected. It is the least to build, but one long Run or one retry changes the order, and nothing knows when the day is done.

## Consequences

- "Completed" does not mean that the step's work was done. The Autos catch most of their own failures and end normally with a time to come back, and a Run that found nothing due ends the same way. A step therefore says how it really ended (ADR 0093).
- When the plan starts and what a stop leaves behind is in ADR 0091, what is due in ADR 0092, what follows a failed step and what waits meanwhile in ADR 0093, and what a step may spend in ADR 0094.
