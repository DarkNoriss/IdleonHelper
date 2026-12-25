# One Construction rules module and a seeded board search replace the solver

_#474, on the findings of #463, #468 and #469 and model runs of its own. Nothing is built yet, and nothing was tried in the game._

Everything known about **Construction** lives in one pure module in `src/shared`, as ADR 0009 did for the Sushi Station: the Cogs, shapes, rates, prices, **Building order** and **Surplus Cogs**. The Script, its worker and the page all ask it. The present solver and its worker go; only one part of the job is a search.

## How a plan is made

1. **Flags**: a ranking. They stand on the cheapest locked **Cog slots**, and those places take no **Cog**.
2. **Side columns**: a count over every split of the three kinds, the best **Small cogs** of each kind first. The place within a column does not matter.
3. **Cog board**: annealing over swaps, on the weighted sum of logarithms of ADR 0061, with the weights of ADR 0082 for Auto, which may plan twice. Many short runs, each from the board as it lies. A **Player cog** at a maker may come in where ADR 0066 does not seat the characters, a joined Excogia square moves as a block, and four loose pieces are tried joined. A **Cog**'s own numbers always count, as on a young account they matter. While a **Flag** stands on the board, the boost of a **Cog** on that **Flag** counts in the **Flaggy rate** term.
4. **Pruning**: every change that adds less than 0.05% to the goal per drag is taken back. A joined Excogia square goes back whole or not at all: taken apart it boosts nothing, though the numbers in the **Save** still show its boost.
5. **Buildings**: a ranking by the **Building order**.

A board is laid again only when the plan gains at least 1% of the goal: the weighted mean of the three rates, not one of them. Drags that only seat the characters by ADR 0066 need no gain. Drags have no upper limit.

The search ends after a fixed number of steps from a fixed seed, not after a time, so the same Save always gives the same plan. The number is set so that it takes about 5 s on the supervisor's PC. It runs in a worker (ADR 0014) and has no fallback on the thread.

## Which Cogs with a boost are Surplus

This closes the gap ADR 0062 left. A spare **Cog** with a boost is a **Surplus Cog** when both hold:

- **Enough better ones of its shape stay**: 8 for `row` and `column`, 4 for every other shape. "Better" is at least as good in each boost.
- The rule of ADR 0062 for a **Cog** without a boost lets it go too, so a high EXP percent of its own still saves it.

The boost on **Flags** (`j`) counts only while a place on the **Cog board** itself is locked, as it does not reach a **Side column**. The boost `k` does nothing and never counts.

Simulated on a Save of 2026-12-23 with new Cogs added by the game's rules, best board against the one from keeping 12 of every shape:

| Kept, `row` and `column` / others | Boosted spares kept of 257 | Flags first | Build rate | EXP   | Build rate and EXP |
| --------------------------------- | -------------------------- | ----------- | ---------- | ----- | ------------------ |
| **8 / 4**                         | 70                         | +0.1%       | -0.1%      | 0.0%  | +0.4%              |
| 6 / 4                             | 63                         | -0.8%       | -3.8%      | -0.4% | -1.1%              |
| 4 / 4                             | 55                         | -0.2%       | -8.7%      | -3.2% | -2.6%              |

That is 1,000 Ulti Cogs and 150 **Jewel Cogs**. A second draw says the same. With 4,000 and 300, 96 of 712 stay. Differences up to about 1% are noise of the search. Only the limits by shape were simulated, not the second condition, which can only keep more.

## When a character leaves its maker

_Only for an account with neither a Divine Knight nor a Royal Guardian. With one of them ADR 0066 decides: they stay on the **Cog board** and all others make **Cogs**._

- **One always stays at the best maker** the account can use. The search picks who.
- **At every other maker all but one are free** to go wherever the goal is better. The price of the next **Cog** there grows 2 to 5 times with each one waiting, so going from three characters to one costs at most 1.6 **Cogs** between two visits.
- **The last one is free too** once the next **Cog** there is more than a day away, and is wanted back only when nothing waits there. The wide gap keeps it from going to and fro.

## Considered

- **Repairing the solver.** It is within 1% of the best for one rate, but knows one rate only, no **Side columns** and no makers, moves up to 157 **Cogs** where 18 do, and overruns its time. Nothing of it would be left.
- **One search over everything.** Not needed: the **Side columns** multiply the rates of the **Player cogs**, so their logarithm adds to the board's and they can be settled alone. On a young account, where a plain **Cog**'s own rate counts, that is only nearly true.
- **A limit on drags.** The other tools have one because a person makes the drags. Pruning already takes a plan from about 137 drags to about 50 and costs at most 0.5 points of a gain of 27 to 31%.
- **Weights that follow the Cogs owned.** See ADR 0061, and ADR 0082 for Auto.
- **Keeping every Cog with a boost.** They fill the **Spare places**, and the hunt stops.

## Consequences

- A trashed **Cog** is gone. The limits come from one account and may be wrong for a goal the game adds later.
- If the **Spare places** still run short under this rule, the hunt stops. Nothing else is trashed for it.
- The **Sample Save** holds no Construction yet (`CogM`, `CogO`, `FlagU`, `FlagP` and `Tower` are empty). It has to be trimmed again from a raw Save, with the character names inside `CogO` replaced.
