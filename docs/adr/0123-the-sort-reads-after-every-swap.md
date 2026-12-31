# The sort reads after every Swap, and sends a lost one again before the next

_#836. Amended by ADR 0124: the first plan of a sort goes as one batch at a 60 ms gap, and what this ADR decides holds for the repair after it._

_Supersedes ADR 0021 (the **Arrangement** sends its **Swaps** back to back and reads once). Amends ADR 0037 (what a **Swap** taken after the timeout does) and ADR 0070 (a batch and one redo round)._

The sort of the **Cook Script**, the sort of Spice's fill and Organize carry the Moves and **Swaps** that sort the **Board** out in one way: send one, read until its **Slots** show it, then send the next. A drag no read showed within 1.5 s (ADR 0037) is sent again before the next one, 4 times in all. After that the sort is planned again from the **Board** as read. The Moves that clear **Slots** for the **Slot layout** before it are not part of this: they keep 2 sends, and their resends are not logged.

## Why

ADR 0021 chose the batch for its speed, when 2 to 7 % of the drags were lost. In 15 sorts on 2026-12-30 and 2026-12-31 it lost 121 of 572 **Swaps** (21 %), always at least two in a row. Drags with a read between them, in the same Runs, lost about 2 to 4 % (`docs/game-input.md`). So the first pass was almost never right, and the redo took the time the batch had saved.

## A Swap that shows late

Sent twice and taken twice, a **Swap** undoes itself. So:

- **Before a resend** the read waits the full 1.5 s, about 2.7 times the slowest first change measured (0.55 s).
- **After a resend** that shows, the **Slots** are watched 1.5 s more. If they go back to what they were, the first send had only shown late, and the **Swap** is made again.
- **Swapped back again and again:** three plans in a row that end on a **Swap** swapped back stop the Run, with a line that says so. Such a send was taken, so it does not count as a lost drag.

**What remains possible:** a resend that shows more than 1.5 s after the first send did. Within a sort the next **Swap**'s read sees it, as it compares the whole **Board**, and the sort is planned again. After the last **Swap** nothing does: the sort is logged as right, a **Burst** sends its first **Merge** on a **Board** that is not as planned and only then reads it, and Spice and Organize end with no later read. That a second send does not show so late is a `guess`.

The look was 0.6 s at first. In a simulation with a clock (one late **Swap**, 351 cases for each delay of the resend), a resend that showed 0.9 s after it was sent left 6 wrong **Boards**, one of 1.5 s left 18, all on the last **Swap**. With 1.5 s both leave none; a resend of 1.8 s still leaves 6. A game that shows **every** drag more than 1.5 s late still ends a sort wrong there.

## The two limits

4 sends of one drag end the plan. 10 drags lost in a row (`DROPPED_DRAGS_LIMIT`) end the Run, weighed at the end of each plan. So a game that takes nothing gets three plans of 4 sends and stops after 12 drags: calculated, about 20 s, or about 37 s where the Frames are byte-identical, as the 1.5 s wait is then made once more for each (`judgeTimedOutWait`). **Merges** keep 2 sends: a **Combo** window of 6 s has no room for more.

## Costs

- A **Swap** that is taken: one drag and one read, 0.23 to 0.35 s by Organize's pace. For 38 **Swaps** about 11 s, against 7.5 s for the batch without its redo.
- A lost send: 1.5 s (3 s on a byte-identical Frame), and 1.5 s for the look after the resend that shows. About 2 % of the **Swaps** need one.

## Considered Options

- **Keep the batch with a longer gap between drags.** Rejected: no fixed timing removes the losses (#292), and a read is what shows that a frame has passed.
- **Two sends, as for a Merge.** Rejected: about 1 in 340 **Swaps** failed twice. With 4, a sort of 36 is calculated, not measured, to end right on its first plan about 99 % of the time.
- **Go on after a resend with no second look.** Rejected: the next **Swap** could then drag a sushi that has gone back, onto one of its own **Tier**, and **Merge**.

## Consequences

- The Merge guard of ADR 0021 is gone: no **Swap** is sent on a **Board** that was not read.
- The log names each resend, and the sort's line says how many **Swaps** there were, the time, and which needed another send. A sort that was right on its first plan has no "re-plan".
- **Live check**: the sorts of a Cook Run end with no "re-plan" line.
