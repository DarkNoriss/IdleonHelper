# The Arrangement sends its Swaps without a read between them and reads the Board once at the end

_Superseded by ADR 0123: back to back 21 % of the Swaps were lost, so each is read now. The guard and the batch came back in ADR 0124, at a longer gap._

_Amends ADR 0009 (predict-and-verify after each step) and ADR 0018 (the Arrangement "checked predict-and-verify like a park"). Merges, the Consolidation and the park are unchanged._

The **Arrangement**'s drags are all Swaps on a full **Board**: none starts a **Wind chain**, none refills the **Combo** window, and none can be cut by the next drag. So **Auto** sends them back to back and reads the **Board** once, after the last:

- **Send.** Each Swap's drag goes as soon as the one before it returns. The Script still marks the **Slots** it acted on (so the end read waits out the drop animation, #259), but reads nothing between drags.
- **Merge guard.** A Swap the game did not take leaves the sushi where the rules say they are not, and a later Swap onto an equal **Tier** would then **Merge** and start a **Wind chain** before the **Burst**. So the Script keeps, for each **Slot** touched since the last read, every **Tier** it could hold whichever earlier drags were taken (a Swap gives both its **Slots** the union of their sets). Before a Swap whose two **Slots** could hold the same **Tier**, it reads the **Board** first and starts the sets again from the read; a read that differs from the **Prediction** so far ends the batch, and the redo plans from it. The park sort's cycles put sushi of different **Tiers** next to each other, so on random full **Boards** (2-8 rows, 13-66 Swaps, descending and sawtooth) the guard never fired: it costs no read on the usual **Board** and rules out the unplanned **Merge** on any other.
- **Read once.** After the last drag, one read compared whole with the last Swap's **Prediction**, with the settle reads a step already has while it still differs and keeps changing (an animation).
- **Redo.** Where the read differs, the sort is planned again from the **Board** as read towards the same **Arrangement** (the picked candidate's **Slot** order) and carried out one read per drag, as the park is: a loop that ends when the read is the **Arrangement**, bounded by the Run's plan guard and `DROPPED_DRAGS_LIMIT`. A read where nothing changed counts as dropped drags, as today.

Measured live before this: a 49-Swap sawtooth **Arrangement** took about 13 s with its forecast, about 0.25 s a Swap, most of it the verify read that waits for a watched **Slot** to change.

## Considered Options

- **Keep one read per Swap** (ADR 0018 as built). Rejected: a read per drag buys nothing a Swap needs. It catches a dropped drag one step earlier, which the end read and the redo also catch.
- **Send all the Swaps with no guard.** Rejected: one dropped Swap can turn a later one into a **Merge** whose **Wind chain** runs before the **Burst** and changes the **Board** the forecast picked. The guard is free where it does not fire.
- **Redo batched as well.** Rejected for now: a redo is a few drags, and a drag the game dropped once may be dropped again for the same reason (a sushi still in its drop animation). One read per drag ends the loop surely. Batch it too if the live pass shows redos are long.
- **Batch the park's sort and the Slot moves too.** Not in this decision: the park ends a Cycle, and its time is not spent before a **Burst**. The same rule fits them if their time matters later.

## Consequences

- The Arrangement's log line gains how its Swaps went: sent, the time from the first drag to the end read, guard reads, and Swaps redone.
- The picked **Arrangement** carries its **Slot** order, so the redo can plan towards it.
- **Live checks** (next live pass): a sawtooth or descending **Arrangement** of 40+ Swaps finishes in well under the 13 s it took; the end read matches the **Prediction** with no redo, or the redo puts it right; no **Merge** and no **Wind chain** happen during the **Arrangement**; the **Burst** after it forecasts and plays as before. Whether the game takes a drag on a sushi still in its drop animation (a cycle's Swaps pick the just-dropped sushi up again) is the open fact: if it does not, the redo shows it, and a gap between drags is the fix.
