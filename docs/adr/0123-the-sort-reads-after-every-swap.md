# The sort reads after every Swap, and sends a lost one again before the next

_#836. Supersedes ADR 0021 (the **Arrangement** sends its **Swaps** back to back and reads once). Amends ADR 0037 (what a **Swap** taken after the timeout does) and ADR 0070 (a batch and one redo round)._

The sort of the **Cook Script**, Spice's fill and Organize carry their Moves and **Swaps** out in one way: send one, read until its **Slots** show it, then send the next. A drag no read showed within 1.5 s (ADR 0037) is sent again before the next one, 4 times in all. After that the sort is planned again from the **Board** as read.

## Why

ADR 0021 chose the batch for its speed, when 2 to 7 % of the drags were lost. In 15 sorts on 2026-12-30 and 2026-12-31 it lost 121 of 572 **Swaps** (21 %), always at least two in a row. Drags with a read between them, in the same Runs, lost about 2 to 4 % (`docs/game-input.md`). So the first pass was almost never right, and the redo took the time the batch had saved.

## A Swap that shows late

Sent twice and taken twice, a **Swap** undoes itself. So:

- **Before a resend** the read waits the full 1.5 s, about 2.7 times the slowest first change measured (0.55 s).
- **After a resend** that shows, the **Slots** are watched 0.6 s more. If they go back to what they were, the first send had only shown late, and the **Swap** is made again.
- A swap back that shows even later is seen by the next **Swap**'s read, which compares the whole **Board**, and the sort is planned again. After the last **Swap** of a sort, the **Burst**'s first read sees it.

That the second send shows within 0.6 s after a stall is a `guess`.

## The two limits

4 sends of one drag end the plan. 10 drags lost in a row (`DROPPED_DRAGS_LIMIT`) end the Run, weighed at the end of each plan. So a game that takes nothing gets three plans of 4 sends and stops after 12 drags, about 20 s. **Merges** keep 2 sends: a **Combo** window of 6 s has no room for more.

## Costs

- A **Swap** that is taken: one drag and one read, 0.23 to 0.35 s by Organize's pace. For 38 **Swaps** about 11 s, against 7.5 s for the batch without its redo.
- A lost send: 1.5 s, and 0.6 s once for the look after it.

## Considered Options

- **Keep the batch with a longer gap between drags.** Rejected: no fixed timing removes the losses (#292), and a read is what shows that a frame has passed.
- **Two sends, as for a Merge.** Rejected: about 1 in 340 **Swaps** failed twice. With 4, a sort of 36 is calculated, not measured, to end right on its first plan about 99 % of the time.
- **Go on after a resend with no second look.** Rejected: the next **Swap** could then drag a sushi that has gone back, onto one of its own **Tier**, and **Merge**.

## Consequences

- The Merge guard of ADR 0021 is gone: no **Swap** is sent on a **Board** that was not read.
- The log names each resend, and the sort's line says how many **Swaps** there were, the time, and which needed another send. A sort that was right on its first plan has no "re-plan".
- **Live check**: the sorts of a Cook Run end with no "re-plan" line.
