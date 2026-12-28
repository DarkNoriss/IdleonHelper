# The Research plan looks 30 days ahead again every day, in three searches with one score

_The Lens and Grid shape plans are superseded by ADR 0113: 7 days, placed once, and no **Research Auto**. The score still ranks the **EXP squares** to buy._

_#371, on the findings of #367, #368, #370 and #388 and a model run of its own. The searches for the **Lenses** (#410), the buys (#412) and the **Grid shapes** (#414) are built, and **Research Auto** carries them out (#420)._

Each time **Research Auto** plans, it looks a full 30 days ahead. There is no fixed last day it works towards. **Buys**, **Lenses** and **Grid shapes** are three searches in that order, and all three compare layouts by one score: Research EXP per hour now, plus what the **Insight** gained per hour is worth over those 30 days (for the shapes, see also below). The formulas and the game's rules live in one pure module that the Script, its worker and the page share (as ADR 0009 did for the Sushi Station).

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

**Recomputed with the built rules (#410).** The model above left out Jelly 7, which multiplies **Insight** EXP by 1.4 on that account. The same daily plans, without finds, played forward by `src/shared/research/lens-plan.ts`: **+30% at day 30, +80% at day 60 and +105% at day 90**; the total passes the unmoved layout between day 14 and day 30. The fixed periods, the finds and the least gain were not measured again. Still modelled, not seen in the game.

**Grid shapes are also played over the 30 days (#414).** The score sees one day, the first of an investment, while a shape lies for weeks. For the known Save's planned Lenses the score wants the diamond on squares 91 and 92 as well: +0.23% at once and +0.37% over 30 days. The blue circle on square 125 alone, the best layout for today's EXP, gives +0.46% and +0.49%. So both layouts are searched, by the score and by today's EXP, both are played forward with daily **Lens** plans, and the one that earns more over the 30 days is the plan, if that is at least 0.1% too. With shapes planned again every day the score's layouts were ahead at day 90 (+0.69% against +0.50%), so this too is not proven best. When square 52, 72 or 93 changes its owner, **Lenses** and shapes are planned again, at most three rounds, and the Lenses are those for the shapes chosen.

## Considered

- **Fixed 30-day periods.** Rejected for the reasons above. It earns more over the first month: 4% without finds, 9% with them.
- **One search over all three.** Rejected in the app: slower for no gain measured. It stays as a test. The measurement was one account, today's EXP only, without squares 91 and 92.
- **IdleonToolbox's optimizer as the yardstick.** Rejected: it scores the rate at the end of the time, leaves out two EXP squares, and is GPL-3.0.

## Consequences

- The first days cost a little more than ADR 0054 showed: on the model the total passes the unmoved layout between day 14 and day 30 without finds, and between day 7 and day 14 with them.
- (ADR 0112) A Lens that lies on no Observation is placed however little it gives.
- A new layout must score at least 0.1% higher, also to be worth taking the character to town. In the model that cost 0.1% of the EXP against taking every gain, and 0.5% cost 1%. Neither saved moves: nearly every daily plan has a larger gain. For **Grid shapes** the 0.1% is an estimate.
- The one-use `lenses` mode does not use this score: it never lowers today's Research EXP per hour and only places the Monocles for later (#372).
- The rule is simple and not proven best. A better one can replace it behind the same score.
- All of this is modelled; no layout was tried in the game.
