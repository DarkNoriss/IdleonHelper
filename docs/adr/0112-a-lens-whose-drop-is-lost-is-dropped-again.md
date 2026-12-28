# A Lens whose drop is lost is dropped again, and none is left on no Observation

_#757. Builds on ADR 0070 (a lost drag is read back) and ADR 0056 (the Investment stays as it is)._

A **Lens** job ended four times in three days with a halved or a zero read, twice with an Optical Monocle on no **Observation**, and counted as planned for a day.

## What went wrong

The reads were right and so was the plan. The log called the rate from _before_ the drag "predicted", so one Monocle fewer looked like a prediction twice too high. The Lens had left its place and had not arrived.

By the game's code (N.js, [research.md](../game-data/research.md#lenses-on-the-research-screen)) a press takes the Lens off its Observation at once, and the release puts it on the Observation **the mouse is on when the game gets to the release**. The Script's next click, on an empty spot, came 80 ms after the release. When both fall into one stall of the game, the release counts at the empty spot: the Lens stays on no Observation, drawn at its old place when the game drew no Frame in between, and at the target when it did. The Frames of 2026-12-28 show both, one in each plan of the same **Run**. That a stall was the reason on that day is a `guess`: it fits the code and the Frames, and was not measured.

## The rule

1. **The mouse stays where it dropped for 300 ms** before the next click. That is longer than most stalls, not all: the longest measured is about 1 s.
2. **A Lens that left and did not arrive is dropped again at once**, from the target and from its old place, twice each. A press that could take another Lens is sent only when that one is alike, and the line of the old place then tells whether it came. A move that no line can tell from a lost drop waits for a Save.
3. **When both plans of a Run fail**, the Run waits for one more **Save** and places every Lens that lies on no Observation where it earns most. That is the last thing it does.
4. **A plan always places a Lens that lies on no Observation** when there is room, however little it gives: the least gain of ADR 0056 does not hold for it.
5. **A failed Lens job is no day's plan.** It is tried again after the wait of a failed Run, 5 minutes doubling to 60. A Save with more Lenses on no Observation than at the last plan makes the job due.
6. **A lower rate is said to be on purpose** when it is what the plan of **Research Auto** gives, with the reason. A rate that is not the plan's is said to be a fault.

What the screen gave (the **Research multiplier**, the **Additive part** and the hidden **Research Points**) is kept for each character while the app runs. Before, a Run on another character threw it away. Where the Lenses are is the account's, so it counts for every character.

## Considered

- **Research Auto never ends with a lower rate than it began with.** It was asked for first, and withdrawn: the lower rate was the **Investment**, not the fault.
- **Only the longer wait.** Rejected: ADR 0070 found no timing that prevents every loss.
- **Only the newer Save.** It was the rule until now. It takes up to 5 minutes for each lost drop, and the job gave up after the second.

## Consequences

- Each Lens move takes 0.3 s longer.
- A stop still acts at once, and can leave a Lens on the clipboard. The next Run places it.
- A Lens can stay on no Observation when no newer Save comes, when the drops of the last try are lost too, or when no place is free. The log says so.
- A Frame of the Research screen is kept at each failed check, at most 20 a Run, on this PC only.
- Built without the game: the new drops were not seen live.
