# The Research plan looks 30 days ahead again every day, in three searches with one score

_#371, on the findings of #367, #368, #370 and #388 and a model run of its own. Not built yet._

Each time **Research Auto** plans, it looks a full 30 days ahead. There is no fixed last day it works towards. **Buys**, **Lenses** and **Grid shapes** are three searches in that order, and all three compare layouts by one score: Research EXP per hour now, plus what the **Insight** gained per hour is worth over those 30 days. The formulas and the game's rules live in one pure module that the Script, its worker and the page share (as ADR 0009 did for the Sushi Station).

## Why

Modelled on the real account over 90 days, planned daily. EXP in total, against Lenses never moved:

|                                                   | Day 30      | Day 60        | Day 90        |
| ------------------------------------------------- | ----------- | ------------- | ------------- |
| Again 30 days ahead every day                     | +25%        | +66%          | +93%          |
| Fixed 30-day periods                              | +30%        | +63%          | +89%          |
| The same two, with missing **Observations** found | +78% / +94% | +212% / +217% | +285% / +280% |

- **The gain holds**, which is what ADR 0054 asked to be checked. Looking ahead again is behind at day 30 and slightly ahead at day 90, though day 90 is where a fixed period has just harvested. The two are close.
- **It needs no memory.** Fixed periods need a start date that survives restarts, and stop investing near the end of each one.
- **Three searches gave the joint answer.** The exact joint search found the same layout for today, for about 7 s of CPU (#367).

## Considered

- **Fixed 30-day periods.** Rejected for the reasons above. It earns more over the first month: 4% without finds, 9% with them.
- **One search over all three.** Rejected in the app: slower for no gain measured. It stays as a test. The measurement was one account, today's EXP only, without squares 91 and 92.
- **IdleonToolbox's optimizer as the yardstick.** Rejected: it scores the rate at the end of the time, leaves out two EXP squares, and is GPL-3.0.

## Consequences

- The first days cost a little more than ADR 0054 showed: on the model the total passes the unmoved layout between day 14 and day 30 without finds, and between day 7 and day 14 with them.
- A new layout must score at least 0.1% higher, also to be worth taking the character to town. In the model that cost 0.1% of the EXP against taking every gain, and 0.5% cost 1%. Neither saved moves: nearly every daily plan has a larger gain. For **Grid shapes** the 0.1% is an estimate.
- The one-use `lenses` mode does not use this score: it never lowers today's Research EXP per hour and only places the Monocles for later (#372).
- The rule is simple and not proven best. A better one can replace it behind the same score.
- All of this is modelled; no layout was tried in the game.
