# Research Auto invests for a month, and buys every Grid square in a fixed order

_The month and **Research Auto** are superseded by ADR 0113. The **Buy order** stands._

_#368, on the findings of #363 and #367. The list is built and on the Research page (#412), and both the one-use `buy` mode (#413) and **Research Auto** (#420) buy it. The order itself is one table, `src/shared/research/buy-order.ts`._

**Research Auto** plans for the most Research EXP in total over the next **30 days**, not for the rate at one moment. It may earn less for the first days when the month then ends ahead. It also spends every **Research Point** by itself, without asking:

1. **EXP squares** come first, by computed gain, while one adds at least 1% EXP per point.
2. The other **Grid squares** follow the **Buy order**: one fixed list for every player. The remaining EXP squares have a place in it.

The table began as the one in #368's resolution and differs from it in two places. M6 (Legendary Brown Fever) comes before L6 (Legendary Red Fever), by the owner's word (#412). H6 (Eclectoplasmaticism) stands before G6: #368's table left it out, though its 174 points count it.

## Why

- **The month.** Raising **Insight** costs EXP first. Modelled on the real account, daily plans that may invest give +30% EXP over 30 days: the rate falls from 13.3M to about 5M per hour on day 2 and is back on day 6. Plans that never give up EXP give +12%. The supervisor chose the investment.
- **A fixed list.** What a non-EXP square is worth has no common unit: nothing compares a Refinery tab with Stickers. The supervisor chose full automation over marking squares by hand.
- **The list decides when, not whether.** All squares together cost 174 points, and points keep coming with levels. So a poor place in the list costs time, not the bonus.

## Considered

- **The rate at the end of the time**, as IdleonToolbox scores it. Rejected: it hides what was given up on the way.
- **Never below today's best rate.** Rejected: it loses more than half of the gain.
- **The player marks the squares, Research Auto buys those.** It was recommended, since a buy cannot be undone. Rejected by the supervisor: it is not fully automatic.
- **Only propose a buy.** Rejected for the same reason.

## Consequences

- Whoever stops Research Auto in the first days of an investment has lost EXP.
- The +30% was modelled with a fixed last day. A plan that looks 30 days ahead again every day was measured later and chosen: +25% after 30 days, +93% after 90 (ADR 0056).
- A square that does nothing yet waits until its condition is met, and so does one whose condition the Save does not say. It is not bought as a way either, so K2 waits behind K3: waiting costs time, a wrong buy a point.
- **Before every buy** the screen must name the listed square, one level below the listed one, with a point left. After it the level must be one up and the points must have fallen as the rules say: by one, but for what a new Research level or a level of square 50 gives. Otherwise the Run buys no more (#413). The one exception is a click the game lost (#292): when both reads say that nothing was bought, UPGRADE is clicked once more.
- A buy cannot be undone. A change to the Buy order reaches only points not spent yet.
- A Grid square the list does not know, after a game update, is not bought until the list has it. The log and the page name it.
