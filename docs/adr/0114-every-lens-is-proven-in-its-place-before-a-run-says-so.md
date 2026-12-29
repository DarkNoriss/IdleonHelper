# Every Lens is proven in its place before a Run says so

_#796. Builds on ADR 0112 (a lost drop, and which press is safe) and amends ADR 0113 (when the layout alert is raised). Settles point 4 of #784._

On 28 December 2026 a `lenses` Run ended with "every Lens is in its place" while an Optical Monocle lay on no **Observation**.

## What went wrong

Played again from the **Lenses** as they lay before it, the plan gives the 11 moves and both total rates of the log. So this is what happened:

1. Two Monocles were **Loose**. One of them lay on the cell of Shopping Oyseter, where an earlier drop was lost.
2. Move 1 put the other one on Shopping Oyseter. It arrived, and the line said so.
3. Move 2 was to take the one still loose there, 5 pixels beside it. The press was chosen half a pixel out of reach of the Monocle just placed. The game took that one, and put it on Treeception.
4. The line of Treeception read as planned, whichever Monocle came. The total rate shows no Monocle. Nothing looked at Shopping Oyseter again.

So the drop was not lost, Shopping Oyseter takes a **Lens**, and the first drag after the screen opens is not always lost. Every move was told by a line, so the wait for a **Save** (ADR 0112, for a move no line can tell) had no reason to come. The hole was that each move was proven once, at its own time, and a later press can undo it.

Why the game took the other Lens is a `guess`: the mouse was a pixel off, or the Lens just dropped was still drawn larger, which takes a press from farther away (game code). By that code it is larger for 0.6 s, and at least 0.9 s had passed; the Frames look like longer.

## The rule

1. **After the last move every Lens is proven**, those that did not move too. A **Lens** is proven by a line on screen that would read something else without it, and a line that does not read as it should is read once more. When one has no such line, or a move was untold, a **Save** from after the last move must show them all. The log says once, for the plan that moved something and before the end line, how many Lenses were proven by a line and how many by the Save, and names each line that did not read as it should with both numbers (#784).
2. **What is not proven is a failed plan**: a newer **Save** says where the Lenses are, and the Run plans again from there, once. After that it places what lies loose, once (ADR 0112, rule 6), and fails by name.
3. **A Run whose plan was not finished is not completed**, also when it stopped because the rate is off the formula. Finished means that the Lenses lie as the plan ends, not that each move was told: a Lens the plan leaves loose for want of a free place is where it should be.
4. **A Lens at the edge of a press counts as one the press can take**: 1.5 pixels beyond its reach, and 1.4 times the reach for the Lens dropped last. The press then goes farther from it, or a line is read for that Lens too (ADR 0112, rule 4). The planner goes by the same reach: a Lens that covers another one that far goes aside for its move.
5. **A Loose Lens raises the layout alert whatever its place gains**, when the `lenses` job has a free place for it. The 2 % is for a rearrangement. Its **Run** is the `lenses` job alone, unless the better layout is due as well and its Runs place the Lens too. One outside the Lens panel stays a note.

6. **A hover the game did not take is sent again** (#817). While a line does not read as expected, a mouse move goes to the same **Observation** with each look, and nothing is pressed or dragged. Each failed read of the end check keeps a Frame, and the log says how many moves went where and what the place of the line said. It also names a line that showed only after more moves than the first two. After a line that did not read, a Save is asked only when two such reads fail, and then the log counts them all as proven by the Save.
7. **A line counts only for a panel that opened after the last one went** (#817). Two **Observations** can give the same rate, and in a stall of the game the panel of the one before stays up. So the mouse goes to an Observation only once a look after the click on the empty clipboard shows the total rate. When that takes longer than 1.5 s the read counts as failed, and the log names it.

## Considered

- **Always wait for a Save at the end.** Simplest, and rejected: up to 5 minutes for each Run, where the lines take some 10 seconds.
- **Only the Lines of the Monocles.** Rejected: a Kaleidoscope that strengthens nothing changes no line either.
- **The planner leaves Shopping Oyseter out.** Rejected: a Lens works there.
- **A wait until a dropped Lens is small again**, in place of the 1.4. Rejected: the waits between two moves are longer than the 0.6 s of the game code already, and one more would prove nothing. A line read does.
- **A wait before the first drag.** Not built: the first drag landed on that day with the wait after a drop that #757 brought. The two losses of the same day were before it.

## Consequences

- A Run reads one line for about each **Observation** with a Lens at its end: 11 on the known account.
- A layout with a Kaleidoscope that strengthens nothing costs a wait for a **Save** at each Run that moves something.
- Built without the game: the new end and the new presses were not seen live.
- On 29 December 2026 a live Run read no line at three hovers of its end check, on two Observations that the move had not touched, and waited 4 minutes for a Save (#817). Rule 6 comes from it. Rules 6 and 7 were not seen live either: why the game takes no hover is `unknown`.
