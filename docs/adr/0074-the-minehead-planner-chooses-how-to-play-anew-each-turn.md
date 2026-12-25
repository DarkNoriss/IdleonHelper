# The Minehead planner chooses how to play anew each Turn, by simulated games

_#544 of map #537, on the findings of #538 to #541 and model runs of its own (branch `research/minehead-planner`, `prototypes/minehead-gains-541`). The numbers up to "As built" are the model's; the planner was built with #564._

One pure module in `src/shared/minehead` holds the rules, a simulator and two searches on it: how to play a **Turn**, and what to buy (ADR 0073). The **Script**, its worker and the page ask the same module.

## Within a game: a Play rule per Turn

At the start of each **Turn** the worker gets what the screen shows: HP, lives, **Blocks**, **Golden Tiles** left and marked, uses of the button, the additive bonus and the Blue Crowns. It plays simulated games from there to the end with each **Play rule** and answers with the one that wins most often. The next **Turn** asks again.

Between two clicks nothing is computed: the Script follows the **Play rule**, and attacks at once when the **Hit** beats the **Opponent**.

- **The seed and the number of games are fixed**, so the same state gives the same answer.
- **Waiting costs nothing**: nothing runs down in a game (#539). A slow answer only makes the game longer.
- **No planning on the thread** (ADR 0014). No worker before START: no game. If it dies in a game and does not start again, the last answer is played to the end.

Chance to win one game, modelled. "Now" is the **Sample Save**, "after" the same with its **Mine Currency** spent, "later" an invented account with additives, Blue Crowns, two **Blocks** and four uses of the button.

| Account, HP in base damages | One rule for the whole game | **Anew each Turn** | A table worked back from the end |
| --------------------------- | --------------------------- | ------------------ | -------------------------------- |
| now, 281                    | 29.9%                       | 34.0%              | 35.7%                            |
| now, 488                    | 3.0%                        | 3.2%               | 4.1%                             |
| after, 769                  | 31.1%                       | 34.7%              | 37.2%                            |
| after, 1,147                | 9.9%                        | 11.8%              | 13.5%                            |
| later, 29,445               | 17.5%                       | 21.0%              | cannot be made                   |

20,000 games each, but 3,000 to 4,000 in the middle column and 500 for "later" (give or take 2 points). The two "now" rows chose this **Turn**'s rule and the rest's apart, which made no difference where both were measured. An answer took 0.03 to 0.06 s on average and 0.45 s for "later", up to 2.6 s on a busy PC.

## Between games: what to buy

- **Strength** is measured with one **Play rule** for the whole game: 2,000 games, the same seeds for every upgrade. Upgrades whose one level is lost in the noise are measured 10 levels at a time.
- **After a buy only the Play rules near the last best one are tried.** Spending the Sample Save's whole currency took 46 s instead of 122 s and gave the same buys.
- What was measured is kept. Buying base damage changes none of it.
- The plan is a list, made in the worker before the Script touches the game. It is made again when a buy does not show what was predicted, after a win, and with a new Save. The `buy` mode does not plan: there a buy that shows something else ends it (#570, ADR 0073).
- **The chance to win** that the page shows comes from the same games. It is a little low, as real play chooses anew each **Turn**. It uses the **Play rule** that is best against that **Opponent**, not the one **Strength** is measured with: against the 13th after the buys that is 95% instead of 89% (#547).

## What the module holds

- **The rules**: tables, HP, costs, **Depth Charges**, tries, the deal, each tile, the **Hit**, and square 166's save. The game's faults too, as the x8 tile that does nothing. Flags are left out: the Script does not place them.
- **The simulator** and the two searches.
- **Not in it**: the Save's format, the screen, the clock. Base damage, HP, **Depth Charges** and **Mine Currency** per hour come in as measured numbers (as in ADR 0051). The two server values are worked out from an HP and a cost on the screen; until then they are 1.01 and 1.31.

## When an input is missing or wrong

- **Depth Charges, HP, base damage or lives not read: no START.** They are never guessed. One **Depth Charge** more or fewer changes a hard game's chance 3 to 15 times.
- **A tile that cannot be read** counts as revealed and adds nothing. The **Hit** and HP on the screen carry the truth.
- **Before each attack the Hit shown is compared with the one worked out**, allowing for the rounding of base damage. The screen wins, and a difference is logged.
  - Off by the same factor each time: base damage was wrong. It is corrected.
  - Off by a changing factor in two **Turns** of a game: the rules are wrong, perhaps after a game update. The game is played on, and so are later tries, as they would be lost anyway. **Nothing more is bought**, since a buy cannot be undone, until a whole game agrees again.
- More **Depth Charges** seen in a **Turn** than expected: the higher number counts from then on.
- Each game's chance at START and its end are logged, so over many games the model can be checked.

## How it is tested

- **Rules**: against numbers seen live in #539 (the **Hit**, costs, base damage, HP).
- **Against the best play**: on a tiny game (3x3, one **Depth Charge**) the test works out the best play exactly. The planner must come within a few points, and never fall below one tile a **Turn**. Seeds are fixed, so the test cannot flake.
- **Buying**: on the **Sample Save**, the whole plan at a small number of games, and the short search against the full one.
- **Off the thread**: the two-part guard of ADR 0014.
- **Time**, in `test:perf`: a **Play rule** within 1 s for the largest kit, the Sample Save's whole currency within 90 s, on a quiet machine.

## Considered

- **A table of the best play, made before START.** It wins 1 to 3 points more. Rejected for now: it takes 5 to 45 s for every set of tile upgrades and grows with each kind of state. Additives, which this account can soon buy, make it too large, so a second way of playing would be needed anyway. It can replace the choice behind the same question later.
- **One Play rule for the whole game**, as Idleoneer does. Rejected: the simplest, but it gives away 2 to 4 points in most games measured, for a choice that costs a twentieth of a second.
- **Choosing this Turn's rule and the rest's apart.** No gain: 34.6% against 34.7%.
- **Four times as many games per choice.** No gain (33.2% and 11.1%, within the noise).
- **A search after every tile.** Not needed: in #541 a stop number per **Turn** came within 0.1 to 0.3 points of the best play. That was before the currency was spent.

## As built (#564)

`planning.ts` is what a worker is asked, `play-rule.ts` and `buy-plan.ts` the two searches. Measured on the **Sample Save** with `scripts/compare-minehead-planner.ts`, on dealt grids and with other seeds than the planner's; 20,000 games each, 4,000 in the last column. In brackets the standard error.

| Account, **Opponent**, HP in base damages | One tile a **Turn** | Best rule for the whole game | **Anew each Turn** |
| ----------------------------------------- | ------------------- | ---------------------------- | ------------------ |
| as in the Save, 13th, 481                 | 0.91% (0.07)        | 3.08% (0.12)                 | 3.62% (0.30)       |
| after the plan's buys, 13th, 311          | 73.12% (0.31)       | 94.92% (0.16)                | 95.70% (0.32)      |
| after the plan's buys, 14th, 1,209        | 0.01% (0.00)        | 10.65% (0.22)                | 11.85% (0.51)      |

The same **Mine Currency** makes 7.55 times the **Strength** by the plan and 2.75 times by the guide's order.

- **Time**, on a PC in use: 17, 21 and 34 ms for one choice on average over all **Turns**, and 36, 58 and 97 ms at START, where the most is left to play. About 0.3 s for the largest kit.
- **Every safe tile** is tried too where a grid has many more than 24. With 45 tiles that won 39% where 24 tiles won 27%.
- **The short search** bought the same 105 levels as the full one, two of them in another order, in 33 to 61 s instead of 147 to 166 s. With only 1M or 2.5M of the currency the two differ by 2 or 3 levels, and by 2% of **Strength** at most.
- **Mine Currency per hour unknown**: no currency upgrade is bought, and the plan saves up for the best upgrade without a limit, as a buy cannot be undone.
- **A currency upgrade that pays back is bought also while it saves up**, as in the model behind ADR 0073.
- **A small buy** may not put the upgrade it saves up for out of the 7 days.

## On the page (#565)

- **What comes after** the list is made by the same rule, one level at a time as the **Mine Currency** comes in. Without a **Mine Currency** per hour it has an order and no times.
- **The table for playing by hand** is a **Play rule** for each number of lives and five shares of the HP, with the list bought. It needs the base damage, as the chance to win does.
- **The Minehead Doubler ranking** scores by **Strength**, those that bring **Mine Currency** by what 30 days of buying lead to. On the **Sample Save** it took 5 s, and 31 s with a **Mine Currency** per hour, so it is asked last. It was never checked in the game.
