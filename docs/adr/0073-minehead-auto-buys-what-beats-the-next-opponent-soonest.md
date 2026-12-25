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

## As built: the `buy` mode (#570)

- **The list is the page's**, taken at the press with each level and its cost. The mode adds nothing, orders nothing and never plans anew: a screen that does not fit the list ends it. #545 had it plan again; #570, which is later, ends it.
- **A row is clicked only** while it shows the planned name, the level before the planned one and the planned cost, on the lit `UPGRADE` button that is there only with the Minehead Doubler switch off. An unchanged row is clicked again after 1.5 s, three times in all. After a second click it waits another 1.5 s, as the first may only have been late: two levels are then seen and end the mode.
- **A level that is bought already is passed over**, so a Run that starts over after a **Game restart**, and a second press, go on where the last one ended.
- **The costs of upgrades 11 to 29 hang on a value that only the game's server has.** The plan assumes one (`ASSUMED_SERVER_VALUES`). When the game changes it, their costs differ, and the mode buys none of them. The row it stopped at gives the new value, which is kept with the base damage, so the next list has the right costs.
- **The levels bought are known before a Save has them.** `play` and the next `buy` count them until a Save written after the buys comes, or the game restarts and may have lost them. Without that a `play` right after a `buy` would read the game with the grid and the bonuses of before.
- **Both modes share the way home**: a character that a stopped `buy` or `play` left in town is brought back by the next press of either.
- **The Untouched upgrades** are the Save's levels right before the first click ever, in `<userData>/minehead/untouched-upgrades.json`. A level the screen shows higher counts as the screen has it. When they cannot be kept, nothing is bought, and when that first buy does not come about, they are taken again at the next.

## As built: Minehead Auto (#572)

- **It plans by the Save before the character moves**, and again when the screen shows another **Opponent**, other **Depth Charges** or a **Mine Currency** per hour more than 2% off or not known before, and after each win. A buy that ends on something else is planned again up to twice, unless a click is out whose outcome nothing shows, or the new plan starts with the buy that failed. So is one after which **Mine Currency** per hour is more than 2% off the prediction. A base damage that is off is only logged: it raises the **Strength** of every choice alike.
- **A failed buy does not stop the playing.** The **Minehead Cycle** then ends as failed, and the next **Run** comes after the wait for a failed one.
- **The Mine Currency left after the buys is kept with the levels bought**, for as long, so a later plan does not spend it twice. It is the lowest the shown number can mean.
- **With playing switched off** there is one trip a day only to buy. A trip that bought nothing because it failed does not count.
- **A plan that cannot be made** (the Save lacks something) stops only the buying. Without the worker neither is done, and the character stays: the **Strength** for the summary is asked before it leaves.

## As built: what it gained (#573)

`scripts/minehead-gain.ts` compares three **Strengths**: now, the **Untouched upgrades**, and the guide's order from these with what all levels since then cost. It judges by the table of #548.

- **The same bonuses from outside on every side**: the base damage measured last, **Minehead Doublers** as placed today, and squares 146 and 166 and the **Depth Charges** by the newest game lost. So without a game played (playing switched off) there is no comparison.
- **The Sushi Station's discount is left out**: it is the same factor on every cost, so whoever spends the same gets the same levels.
- **The summary keeps two things for it**: the Research level, as it says what the guide's order could have bought, and the next daily reset, as it says whether tries left were lost.
- **Buying is not judged while the model fails**, since **Strength** comes from the model.
