# Minehead Auto buys what beats the next Opponent soonest, by value and in no fixed order

_#542 of map #537, on the findings of #538, #540 and #541. Decided before anything is built. All numbers are modelled on one real account._

**Minehead Auto** has one goal: beat the next **Opponent** as soon as possible, then the one after it. It spends **Mine Currency** by itself for that goal, and works the choice out again after every buy that changes the tiles.

- **Damage and tiles**: the **Minehead upgrade** that adds the most **Strength** for its cost goes first. Everything but currency and cost upgrades counts here, lives and **Blocks** too.
- **Currency**: an upgrade that brings more **Mine Currency**, or makes the others cheaper, is bought when it brings back **twice its cost within 30 days**. The 30 days start again at each plan.
- **Saving up**: it waits for a better upgrade that it can pay within **7 days**. A dearer one is passed over until then. While it waits it still buys two things: a currency upgrade that passes the rule above, whatever it costs, and of the rest only what costs under 2% of the one it waits for. Nothing else is kept back.
- **There are no weights**: neither the reward of an **Opponent** nor the best **Hit** counts in the choice, and the player sets none.

## Why

- **The order of Opponents is fixed**, so a reward cannot be chosen, only reached sooner. The same buys reach all of them soonest.
- **A count of Opponents cannot rank two plans.** Nearly every way of spending beats 2 in 30 days. **Strength** still tells them apart, also when the chance to win is about 0.
- **No fixed order is right**, unlike the Buy order of Research (ADR 0054). Here everything has one unit, and the values change with each other: Multiplier Madness is worth nothing at first and is the best buy after the others. By value the 14th **Opponent** falls on day 2, by the guide's order on day 64.
- **Saving up is worth it, and a week is enough.** With the game always open the 15th falls on day 79 if it never saves, day 52 with a limit of 7 days, 53 with 30 days and 53 with none. At the slower pace the end **Strength** differs by less than 10%, near the model's own error of 7%.

## Considered

- **The most Opponents in the next 30 days**, the map's first proposal. It is the same aim, but as a score it says "2" for almost every plan.
- **Weights for the rewards.** Rejected: only 2 or 3 fall in 90 days, in a fixed order.
- **Currency first**, with 90 days to pay back. Rejected: the 14th falls on day 6 instead of day 2, and the 15th no sooner.
- **Never saving up.** Rejected, see above.

## Consequences

- A currency upgrade bought while it waits can delay the better upgrade, even past the 7 days. The plan is then worked out again.
- A buy cannot be undone. A change to these rules reaches only currency not spent yet.
- The rule looks one buy ahead, so two upgrades that help only together can be missed.
- 2x, 30 days, 7 days and 2% are plain constants. 2x, 30 days and 2% are the model's settings; other values of 2% were not tried. The upgrades that need a Research level above this account's, El' Cheapo Upgrado among them, were never modelled.
