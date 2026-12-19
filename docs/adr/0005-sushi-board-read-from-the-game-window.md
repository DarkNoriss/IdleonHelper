# The Sushi Station board is read from the Game window; the Save only cross-checks it

Sushi Station scripts take the board (which sushi of which Tier sits in which Slot, which Slots are empty) from Frames of the Game window, even though the Save holds the same thing per Slot. The Save lags the game: after a Cook, a Merge or a purchase it can be minutes behind, and a Burst acts on the board many times a second, so a plan built on the Save would drag sushi that are no longer there. The Save is still read, for what changes slowly or never shows on screen (upgrade levels, fuel, bucks, best Combo, research level, Plate and Fire types), and as a cross-check on the board: an occupied Slot the screen cannot read is labelled from the Save, and when screen and Save disagree on such a Slot the script stops touching it and asks. A purchase is confirmed on the upgrade panel on screen, not by waiting for the Save.

## Considered Options

- **Read the board from the Save.** Rejected. It needs no templates and would make new Tiers free, but it is stale at exactly the moments the scripts act, and forcing a fresh cloud save between every Merge would cost more time than the Merges themselves.
- **Screen only, ignore the Save.** Rejected. An unreadable Slot would then be either a guess or a hole, and today's code reads an unknown Tier as empty, which is how sushi get dropped on.

## Consequences

- Reading a new Tier must not depend on a hand-made image: the board reader tries the Tier number label first and captures its own templates otherwise.
- Disagreement between screen and Save is a normal event with its own log line, not an error.
