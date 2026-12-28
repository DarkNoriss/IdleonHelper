# The Research multiplier is measured, not added up from its sources

_#370, on the findings of #363, #365 and #367. The rate from two Saves is built and on the Research page (#410). The one-use `lenses` mode reads the total rate on the screen (#411), and the one-use `shapes` mode measures the additive part (#415). **Research Auto** does both, and measures the additive part by its buys too (#420); it is gone since ADR 0113._

About 40 sources across the game multiply Research EXP. The **Research** **Script** and page do not add them up. They compute the part a plan can change (the **Lenses**, **Insight**, **Grid shapes** and **EXP squares**) from the **Save**, and measure the rest as one number.

- **The Research multiplier** is the Research EXP per hour on the screen divided by the Lens formula's sum. While no **Run** has read the screen it comes from two **Saves** with the same layout: the EXP gained over the time paid.
- **The additive part**, the size of the one sum most sources share, comes from two screen reads a few seconds apart, with a different sum of the EXP squares: before and after a Grid shape moves or a square is bought.
- **The screen wins** over a computed value, and every difference is logged.

## Why

- Added up from its sources, the multiplier came out 5% low, and 3.7% stayed unexplained after a known omission (#363). The screen shows it exactly, to the last digit.
- The formulas for the part we compute match the screen to about 1 in 7 million (#365). So one measured number is enough to predict any other layout.
- A game update that adds a source changes the measured number and breaks nothing. A list of sources would be wrong without a sign.

## Considered

- **Parse all sources.** Rejected: about 25 features nothing parses today, each able to go wrong silently, for a number the screen gives.
- **Everything from the screen.** Rejected: the screen shows no list of where the Lenses are or what each square would give. Reading them from pictures costs more than reading the Save.
- **Learn the additive part over hours, from the Insight levels gained.** Rejected: a level moves the rate by a fraction of a percent, and a changed meal or a new card moves it as much.
- **A fixed typical value for the additive part.** Rejected as the rule: it differs per account and decides which square is worth buying. It is needed only until the first measurement.

## Consequences

- To measure the additive part, a Run may move one Grid shape away and back. That costs some Research EXP for a few seconds.
- The page can show gains in percent before any measurement, but Research EXP per hour only after one.
- The screen shows all digits only up to 1e9 per hour (game code). Above that it gives a few digits, and small gains cannot be checked on it.
- The measured numbers belong to one character: its gear is one of the sources.
- _Amended by ADR 0113:_ each Run that moves a Grid shape measures the additive part anew, to check its moves by, and no plan goes by it. Within the Run it counts as not measured once the Research multiplier is more than 5% from what it predicts (#370). What the app works out itself, as a Grid shape that moved or a new Insight level, is in the prediction and does not count.
