# The Divine Knight and the Royal Guardian stay on the Cog board, all others make Cogs

_#578, the supervisor's rule. Replaces the section "When a character leaves its maker" of ADR 0063 for every account with one of the two classes. Calculated only: no board was laid in the game._

Every Divine Knight and Royal Guardian lies on the **Cog board**, as Construction is what they specialize in. Every other character sits on the **Cog shelf**, at the best maker (Ulti, then Superb, Decent, Nooby) that has a free place and takes its Construction level. **Construction Auto** seats them so by itself.

The seating comes first and the search second. The search may lay these two anywhere on the board, but neither takes a character off the shelf nor sends one there. So a plan may be **worse than the present board**, when other characters lie on it: then the page says how much, and that the rule is why. A character that already sits at a better maker stays; when several want one place, the one with the highest build rate gets it.

## What it costs

From the planner on the **Sample Save** with the Auto goal, as times the board of that day (#462):

| On the Cog board                            | Build | EXP  | Flaggy | Combined | Drags |
| ------------------------------------------- | ----- | ---- | ------ | -------- | ----- |
| **Both**                                    | 1.69  | 0.86 | 1.14   | 1.16     | 20    |
| Only the Royal Guardian                     | 1.16  | 0.23 | 0.67   | 0.61     | 19    |
| Only the Divine Knight                      | 0.75  | 0.72 | 0.47   | 0.54     | 16    |
| ADR 0063's plan: nine on it, two at a maker | 1.79  | 0.96 | 1.51   | 1.44     | 37    |

The rule gives up about a quarter of the **Flaggy rate** of ADR 0063's plan, for seven more characters making **Cogs**. What those Cogs are worth later was not modelled.

## Who is who

The **Save** has each character's class, but not which **Player cog** is which character. The app takes the **Player cogs** with the highest build rate of their own for these two classes, as many as there are such characters. That is a guess; the evidence is in [the Game-data doc](../game-data/construction.md#which-player-cog-is-which-character). When it is wrong, the best builders are on the board all the same. The levels of the others are dealt out by build rate too; when one is wrong, the game refuses a drag.

When a class or a **Player cog** cannot be read, nobody is moved between board and shelf.

## Considered

- **Only one of the two on the board.** Far worse than the present board, by the table.
- **The search decides, as in ADR 0063.** Better rates, but not what the supervisor wants the characters for.
- **An account with neither class.** The rule says nothing of it, so ADR 0063's section still holds there.
