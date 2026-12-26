# Auto counts the Flaggy rate only while the next Cog slot is within a year

_#614. Amends ADR 0061 for the **Cog board goal** Auto. Calculated and modelled on one Save: no board was laid in the game by it yet._

Auto lays the **Cog board** and the **Side columns** for these weights:

| State                                                                                           | Flaggy : EXP : build |
| ----------------------------------------------------------------------------------------------- | -------------------- |
| The next locked **Cog slot** opens within 365 days, measured on the board planned for 1 : 1 : 4 | 1 : 1 : 4            |
| A **Cog slot** is locked, but the next one is further away than that                            | 0.05 : 1 : 4         |
| Nothing left for a **Flag** to open                                                             | 0 : 1 : 4            |

The **Flaggy rate** never weighs exactly 0 while a **Cog slot** is locked. The goals Flags first (4 : 1 : 1), build rate and EXP keep their weights, and the player's overrule stays.

## Why

Modelled over a year on the real account (Save of 2026-12-24), the second character never played:

| Flaggy : EXP : build | **Building** levels in a year | Mean build rate against today | 20th **Side column** slot, at the rates of the first day |
| -------------------- | ----------------------------- | ----------------------------- | -------------------------------------------------------- |
| 4 : 1 : 1 (before)   | +242                          | x1.05                         | 346 days                                                 |
| 1 : 1 : 4            | +260                          | x1.66                         | 428 days                                                 |
| 0.05 : 1 : 4         | +262                          | x1.76                         | 1,018 days                                               |

- **Flags first buys little there.** Even a board laid for the **Flaggy rate** alone gives x1.03 of today's.
- **Exactly 0 stops the Flags**: the slot then takes 117,889 days. With 0.05 they fill at about a third of today's rate.
- **The measure is taken on the planned 1 : 1 : 4 board.** On the board as it lies the days would be 346, 428 or 1,018 by which board that is, and laying one would flip the weights.
- **A good Cog turns it round.** One hunted **Cog** with a Flaggy boost brings the slot to about 300 days on the 1 : 1 : 4 board (simulated), and Auto then lays that board. The slot after it costs about 4 times as much, so Auto goes back.

## How it is measured

- Auto plans for 1 : 1 : 4 first. Within 365 days **that plan is the answer**. Else it plans again for 0.05 : 1 : 4, from the same start.
- The next slot is the first to open at that board's rates, the boosts of **Cogs** on **Flags** counted. A full one is left out: it waits only for the Cogs tab. When the player moves the **Flags**, only the slots with a **Flag** on them count.
- What was measured goes with the plan into the **Construction Cycle**'s summary. The question whether the hunt for Ulti Cogs goes on (ADR 0062, x2 of the **Untouched board**) is asked of the 1 : 1 : 4 board's **Flaggy rate**, whichever board is laid.

## Considered

- **Measuring with fewer steps.** Rejected: it would not be the board that gets laid, and the choice could flip.
- **A second limit for the way back.** Not needed: planned again from its own board, 1 : 1 : 4 gives the same days. From the 0.05 : 1 : 4 board they come out about 10% higher (473 against 428), which delays the switch and does not undo it.
- **0 : 1 : 1 with nothing locked**, as before. Dropped: 0 : 1 : 4 is the far case without the **Flaggy rate**, so EXP and build rate do not change when the last slot opens.
- **Changing Flags first too.** No: it is the player's own overrule.

## Consequences

- Auto may take two plans, about 10 s on the supervisor's PC, in the same worker call (ADR 0014). Each keeps the bound of one plan (ADR 0080).
- **Surplus Cogs** do not ask the goal, so a spare **Cog** with a Flaggy boost stays under every weight until enough as good are there. The keep counts of ADR 0063 were not simulated for 1 : 1 : 4; that they hold there is inferred.
- While the next slot is far, the plan lowers the **Flaggy rate** on purpose, to about a third on the real account.
- 365 days and the weights come from one account.
