# The sort sends its Swaps 60 ms apart, reads once, and repairs what was lost

_#840. Amends ADR 0123 (a read after every **Swap**), which now holds for the repair only. Brings back the batch and the **Merge** guard of ADR 0021, at a longer gap._

The goal is the shortest time to a sorted **Board**; a repair round is fine. The sort of the **Cook Script**, the sort of Spice's fill and Organize send it in one way (`createSortCarrier`):

1. **Sent blind:** all Moves and **Swaps** of the first plan, one after another, 60 ms after each release (`SORT_GAP_MS`), as one batch.
2. **Read:** the whole **Board**, once. The game takes the drags in the order sent, so once the last one shows, one that does not is lost. When the last one does not show, the read waits up to 1.5 s for it.
3. **Repaired:** where the read differs, the sort is planned again from it and carried out as in ADR 0123: a read after each drag, 4 sends, the look for a **Swap** swapped back. There is no second batch.

The sort says it is done only on a read that leaves nothing to plan.

## Why 60 ms

Measured live on 2026-12-31 with `general.debug.sushiSwapPace`: one Run, the modes in turns, on 12 pairs that share no **Slot**.

| After each release                     | Swaps | Lost        | Streaks           | Send, s a Swap |
| -------------------------------------- | ----- | ----------- | ----------------- | -------------- |
| gap 31 ms (the old batch)              | 240   | 42 (17.5 %) | 2 x12, 3 x2, 4 x3 | 0.096          |
| gap 60 ms                              | 240   | 3 (1.3 %)   | 1 x1, 2 x1        | 0.128          |
| gap 100 ms                             | 240   | 2 (0.8 %)   | 1 x2              | 0.175          |
| gap 155 ms                             | 240   | 14 (5.8 %)  | 2 x4, 3 x2        | 0.224          |
| watch the two Slots, none sent again   | 240   | 2 (0.8 %)   | 1 x2              | 0.204          |
| whole-Board read after each (ADR 0123) | 240   | 0           | none              | 0.235          |

- 60 ms was the fastest of the gaps that lost little.
- **155 ms lost more than 60 and 100 ms**, in streaks, all in second passes. This is unexplained. `guess`: the send cycle beats against the game's frame time. So 60 ms may be good by a margin nobody understands.
- **Not measured:** the gaps near it (45, 75, 90 ms), another day, a loaded PC, and drags that share a **Slot**, as a sort's do. The probe takes a list of `gaps` for the first.

## One batch, not chunks

Simulated (not live) with the sort's own planner, on random **Boards** of 70 **Slots** whose sort takes 36 **Swaps**, a third of them with 5 empty **Slots**. Costs as measured: 0.128 s a **Swap**, 0.1 s a read, 1.5 s when the last drag was lost, 0.235 s a repair. 1.6 % of the repairs lost at 3 s each is taken from ADR 0123. Half of the losses take the next **Swap** with them. 4000 sorts each:

| Loss   | chunks of 6 | of 12  | of 18  | one batch |
| ------ | ----------- | ------ | ------ | --------- |
| 1.3 %  | 5.43 s      | 5.08 s | 4.97 s | 4.88 s    |
| 5.8 %  | 6.20 s      | 5.64 s | 5.51 s | 5.47 s    |
| 17.5 % | 8.28 s      | 7.17 s | 6.90 s | 6.90 s    |

A lost **Swap** does not make the repair grow: the **Swaps** after it put other sushi in its place, but the end **Board** is one **Swap** from right for each one lost (0.47 lost, 0.47 repaired). So a read in between buys nothing. With a read after each, the same 36 take 8.5 s with nothing lost.

## A lost Swap never makes a Merge

A drag onto an equal **Tier** **Merges**, and with the Wind lifts a chain. For each **Slot** dragged since the last read, the batch keeps everything it could hold whichever of those drags were taken: any one, any streak, any mix. Before a drag that could find two equal **Tiers**, or an empty **Slot** to pick up from, it reads the **Board** first (a guard read). If that read is not as predicted, the batch ends there and the repair takes over.

A sort's own plans never needed one, in 3000 simulated plans and in the tests: it puts different **Tiers** next to each other in every chain. The guard costs nothing there and holds for any other plan. `carry-batch.test.ts` plays random plans and sorts against random losses, single, in streaks of 1 to 4 and half of all drags: no **Merge** is sent, and the end **Board** is right.

## Limits

- **A stop** is honoured before every drag: the **Game** sends nothing for a stopped **Run**.
- **A game that takes nothing** gets the whole batch, as nothing is read in it. It counts as one drag lost, not 36: a stall can swallow a short batch, and the Run should not end on what it did not look at. Then come three plans of 4 sends, and the Run stops with "the game took none of the last 13 drags". Calculated for 36 **Swaps**: about 25 s, or 45 s on byte-identical Frames.
- **A batch whose last drag never showed may still land.** The repair's first drag is then looked at for 1.5 s, as one sent again is (ADR 0123). `guess`: nothing lands later than that. A late drag that lands between the repair's read and its press could still meet it.

## Considered Options

- **Keep a read after every Swap.** Rejected: right on the first pass, but about 3.6 s slower for 36.
- **Watch only the two Slots.** Rejected: 0.204 s a **Swap**, and it lost as many as a gap of 100 ms.
- **100 ms.** Rejected: 0.5 points fewer lost, 0.047 s a **Swap** more, 1.7 s for 36.
- **Repair with a second batch.** Rejected: a repair is one or two drags, and when the losses are high a read after each is what ends it surely.

## Consequences

- The log has one line for a sort: how many, the time, the batch, what was repaired and the guard reads. A `repair —` line before it is normal; a "re-plan" is a repair that went wrong.
- **Live check** (not done): seconds a **Swap** and **Swaps** repaired in Cook's sorts and Organize, no wrong end **Board**, no accidental **Merge**.
