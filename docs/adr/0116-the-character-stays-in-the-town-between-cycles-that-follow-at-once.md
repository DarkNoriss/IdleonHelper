# The character stays in the town between Cycles that follow at once

Status: superseded by ADR 0111.

_#758. Amends ADR 0115 (a Sushi **Cycle** brings the character back to its map)._

ADR 0115 brings the character home after every **Cycle**. The live check of it (2026-12-26, three **Runs** on main f05d839f) showed what that costs under the **Fill hold**, where the next **Cycle** is due at once:

| What                                               | Time         |
| -------------------------------------------------- | ------------ |
| The trip out                                       | about 20 s   |
| The trip home                                      | 15 to 17 s   |
| A **Cycle**                                        | 2 to 4.5 min |
| At home between two **Cycles**, once               | 8 s          |
| At home waiting for a newer Save to leave by, once | 4 min 4 s    |

Coming home bought seconds of fighting and cost up to half of **Auto**'s time. The owner decided: when the next **Cycle** is due at once the character **stays in the World 7 town**, and it comes home, with AUTO as it was, only when **Auto** really sleeps.

## The rule

At the end of a **Cycle** that ran to its sleep the character stays when both hold:

1. **The next Cycle is due within 5 minutes** (`STAY_IN_TOWN_MS`). A trip home and out again with its wait for a Save can take as long. The number is the owner's choice.
2. **Nothing in the Queue comes before that Cycle.** The **Queue** answers it (`beforeNextRun` in the **Run**'s context). The character comes home when
   - another item is due by then. The **Queue** puts an item that comes back behind the others, so that item runs first;
   - the **Daily plan** still has a step to come, or waits for the Save that tells of the day, or asked for this **Run**. It can ask for the next Script at any moment, whatever that item's own time is;
   - the item is out of the **Queue**, or is no **Auto**: no next **Cycle** follows.

The log says each time that the character stays and why, and what sent it home when only the second did. The **Cycle summary** is made once, and says it in why the next **Cycle** comes when it does.

A **Cycle** that fails still brings the character home. A character whose own map is the town has nothing to stay for: AUTO is set back after each **Cycle**, as before.

## What a stay is

A trip that ends on purpose with its record kept. The work tells the shared go-away (`Away.stays`), which then sends nothing more: the station stays open, AUTO stays off, and the record of ADR 0110 stays on disk. The next **Cycle** finds that record, as it does after a stop: it makes no TELEPORT out, does not take the town or AUTO off for the character's own, and goes home by the record, or stays again. Research and Minehead never say it, so nothing changes for them.

- **A stop, Frozen Frames, an unfinished Minehead game or an app end** leave the character in the town with the record on disk. The next **Cycle** brings it home, or the way home of ADR 0117.
- **The record does not grow too old.** Each **Cycle** writes it again, unchanged but for the time, before its first input for AUTO. So the 24 hours of ADR 0110 count from the start of the last **Cycle**, however many follow each other. Coming home before the record ages was not needed.

## The other Autos

While Sushi's record stands and its item is in the **Queue**, Research and Minehead do not move the character and look again later (ADR 0115): Research in 5 minutes, Minehead by its wait after a failed **Run**, which starts at 5 minutes and grows to 60 while it keeps failing. By rule 2 they do not meet that: one that comes due during a **Cycle** has the character at home at that **Cycle**'s end, and its turn before the next one. It waits for one **Cycle** at most, as it did before.

What is left is an item that comes into the **Queue**, or a new Game day's plan that starts, in the up to 5 minutes between two **Cycles**. It finds the character away, and looks again by that wait; the first **Cycle** that ends with it due comes home for it. For a **Daily step** that meets this it is no try: the **Run** says that the character is away (`away` in `WorkEnd`), so the step waits with that reason, no failure is counted, the other steps go on, and the plan asks for it again when that **Run** said. The plan still counts as playing meanwhile, so the next **Cycle** comes home for it. Before, a new day's Save in that gap cost Research and Minehead both tries within seconds, and the button's plan took their **Autos** out again. The Sushi Station says `away` too when Research or Minehead has the character. A one-use Research mode that the player starts then does not look again: it ends with nothing done and the reason in its log ("the Sushi Station took the character off its map and brings it back first"), and the player presses it again once a **Cycle** has brought the character home. The one-use Minehead modes do not ask who has the character: started then, they close the open station, take the town for the character's map and leave it there with AUTO off, as after a stop; the record stands, and the next **Cycle** brings it home.

## Considered

- **A cap on how long it stays.** Rejected: it brings the character home when nobody waits, and lets an **Auto** wait when somebody does.
- **Research and Minehead bring Sushi's character home themselves.** Rejected: it gives up the one rule of ADR 0115 for who moves a character.
- **Come home only for Research and Minehead**, not for every item. Rejected: another Script may count on the player's own map or AUTO as well, and a list of which ones do would have to be kept.
- **Read the Queue's published state from the Script.** Rejected: it does not show who asked for a **Run** or which item waits for its **Daily step**.

## Consequences

- Alone in the **Queue** under the **Fill hold**, the character can stand in the town for hours and does not fight.
- A stop between two **Cycles** now leaves the character in the town, where it was at home for seconds before. ADR 0117 (#753) solves that: "stop at home", pressed at any moment of a stay, ends **Auto** with a last **Run** that follows the record, with no other **Cycle** before it, and the page's "home" brings it home once the item is out of the **Queue**. A one-use mode of the Sushi Station that runs during a stay works in the town and then brings the character home by the record, with AUTO as it was before the first trip. An item taken out by a × still brings nothing back by itself, and nobody waits for it (ADR 0115).
- An item that waits for a Save after an app start is not seen by `beforeNextRun`, as it has no turn yet. Released by that Save during a stay it finds the character away, as above.
- A pause between two **Cycles** of a stay leaves the character in the town with the record kept. The next **Cycle** after the resume goes on from it.
- A player who walks the character to another map during a stay, or goes on with another character, makes the next **Cycle** drop the record. AUTO then stays off on the character that was away, and the log does not name what it was.
- While a step of the **Daily plan** waits for hours, each **Cycle** still comes home.
- An item that is due sends the character home also when its **Run** then finds nothing to do. Research's and Minehead's hourly looks are such **Runs** on most hours, so with those **Autos** on, one or two trips home an hour are to be expected, each with its trip out again and, at worst, its wait for a newer Save.

- **A Game restart between two Cycles of a stay** has no **Run** in progress, so the record alone decides (ADR 0110, #739). When the game comes back with the character on the record's own map, "stop at home" and "home" set AUTO back by the record (ADR 0117). A next **Cycle** does not: go-away drops the record and AUTO stays as the restart left it. With stays that no longer needs a stop or a failure before it. Setting AUTO back from the record there too is a follow-up in the shared go-away, not part of this decision.
- After a stay the **Run**'s way home (`way-home.ts`) is not cleared, since the character is not back. It is the right way home, and the next **Cycle** writes it again.

## Not verified

This was built without the game. The path of the next **Cycle** was seen live after a stop (#740), not after a stay.
