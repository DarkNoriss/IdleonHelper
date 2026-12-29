# A Lens whose drop is lost is dropped again, and none is left on no Observation

_Rules 8 and 9 are superseded by ADR 0113: no **Research Auto** tries again or lowers the rate on purpose. So is what is kept of the **Additive part** and the **Investment**._

_ADR 0114 adds to rule 4 (a Lens at the edge of a press counts as one it can take) and says when every Lens counts as in its place._

_#784 adds to rules 3 and 4: no key over the open Research screen, and what a Save says after a move no line told._

_#801 adds to rule 5: a loose Lens over another one goes aside when it has no free place yet._

_#757. Builds on ADR 0070 (a lost drag is read back) and ADR 0056 (the Investment stays as it is)._

A **Lens** job ended four times in three days with a halved or a zero read, twice with an Optical Monocle on no **Observation**, and counted as planned for a day.

## What went wrong

The reads were right and so was the plan. The log called the rate from _before_ the drag "predicted", so one Monocle fewer looked like a prediction twice too high. The Lens had left its place and had not arrived.

By the game's code (N.js, [research.md](../game-data/research.md#lenses-on-the-research-screen)) a press takes the Lens off its Observation at once, and the release puts it on the Observation **the mouse is on when the game gets to the release**. The Script's next click, on an empty spot, came 80 ms after the release. When both fall into one stall of the game, the release counts at the empty spot: the Lens stays on no Observation, drawn at its old place when the game drew no Frame in between, and at the target when it did. The Frames of 2026-12-28 show both, one in each plan of the same **Run**. That a stall was the reason on that day is a `guess`: it fits the code and the Frames, and was not measured.

## The rule

1. **The mouse stays where it dropped for 300 ms** before the next click. That is longer than most stalls, not all: the longest measured is about 1 s.
2. **A Lens that left and did not arrive is dropped again at once**, from the target and from its old place, twice each. Each of those drops can be lost too, so the places where it can lie are worked out anew after each press, and only from places where that press takes it. **When no line can tell whether it left**, there is no second drag: another Lens can lie at the old place by then, and no line would say that it was taken. The move fails by name, and a newer Save says where the Lens is. A Lens dropped from the clipboard gets no plain second try: there a lost drop reads like a lost drag, and what lies at the old point now can be another Lens. A move that no line can tell from a lost drop waits for a Save.
3. **No press, drop, click or mouse move of the Lens job is outside the Lens panel** (x 642 to 942, y 71 to 397 on the Frame), above all not on the Grid squares beside it, which take a press as a click. A point outside is refused, and the log says so. Two clicks are outside by nature: the EXIT of the Research screen, and the desk in the town. The desk lies where the Grid squares are when the screen is open, so it is clicked only when the same Frame shows no EXIT. For the same reason the walk to the desk holds no key while the screen is open: when its EXIT does not close it, it is closed again, three times, and then the Run fails by name (#784). A Lens that no press on the panel can take is left where it is with a warning, and the others are placed.
4. **A press goes only where it takes the Lens meant, or another one that a line then tells.** The Script keeps for each Lens where else it can be: a drop on the clipboard that was lost shows nowhere, so a Lens put aside can still lie at its old place, under the next press. Every press is checked against all those places. When no point is safe, a press that can take another Lens is sent only if a line, or for an alike Lens the Save, tells that apart from an arrival, and that line is read after it. If not, the move fails by name. When the press can have taken an alike Lens and no line told, the Lens meant can still lie at its old places, so those count for the alike one too. A Save that shows such moves names each Lens by its slot, also where two alike ones changed places: the rest of the plan goes on by those slots and by the places in that Save (#784). The click that shows the total rate goes where no Lens can lie: by default to a point that no new or pushed-out Lens reaches. The check runs on the Bun main thread and gives it back between two Lenses (ADR 0014).
5. **A Lens that lies over another one** goes aside when it is on an Observation, and goes back also when the move it made room for fails, since that can be the last move of the Run. Its way back is checked by what the lines say with the failed Lens where it is, and the log names it when it does not get back. One that is on no Observation is placed first, or, alike, in place of the one under it. When its own place is still full, or it has none, it is put elsewhere on the clipboard, once, and placed when its place is free (#801). No line shows a move on the clipboard, so the plan waits for a **Save** before the next move. When that move fails, such a Lens stays loose: it had no Observation to go back to. When none of this is possible no press is sent.
6. **When both plans of a Run fail**, the Run waits for one more **Save** and places every Lens that lies on no Observation where it earns most. That is the last thing it does. It does the same when the rate turns out to be off the formula in the middle of a plan and a Lens is still on the clipboard, and the job does not count as done.
7. **A plan always places a Lens that lies on no Observation** when there is room, however little it gives: the least gain of ADR 0056 does not hold for it.
8. **A failed Lens job is no day's plan.** It is tried again after the wait of a failed Run: 5, 10, 20, 40 and 60 minutes. When it fails after the 60 minutes too, it is held for a day, and then starts anew. Each try takes AUTO off and waits for Saves, so it does not go on every hour for ever. A Save with something new ends the hold. The count is each character's own. A Save with more Lenses on no Observation than at the last plan makes the job due.
9. **A lower rate is said to be on purpose** when it is what the plan of **Research Auto** gives, with the reason. A rate that is not the plan's is said to be a fault.

What the screen gave (the **Research multiplier** and the hidden **Research Points**) is kept for each character while the app runs. The multiplier is only shown, and steers no plan (ADR 0113). The **Additive part** is kept for the Run that measured it, and there is no **Investment** any more. Where the Lenses are is the account's, so it counts for every character.

## Considered

- **Research Auto never ends with a lower rate than it began with.** It was asked for first, and withdrawn: the lower rate was the **Investment**, not the fault.
- **Only the longer wait.** Rejected: ADR 0070 found no timing that prevents every loss.
- **Only the newer Save.** It was the rule until now. It takes up to 5 minutes for each lost drop, and the job gave up after the second.

## Consequences

- Each Lens move takes 0.3 s longer.
- A stop still acts at once, and can leave a Lens on the clipboard. The next Run places it.
- A Lens that the player dropped outside the Lens panel is not placed until it is moved back by hand. The log says so at each plan.
- A Kaleidoscope that leaves an Observation it strengthens nothing from costs a newer Save, up to 5 minutes, when its drag does not arrive.
- After a Run that was stopped with a Lens on the clipboard, the next one waits for a newer Save: the Lens may not lie where it was put.
- A Lens can stay on no Observation when no newer Save comes, when the drops of the last try are lost too, or when no place is free. The log says so.
- A Frame of the Research screen is kept at each failed check, at most 20 a Run, on this PC only.
- Built without the game: the new drops were not seen live.
