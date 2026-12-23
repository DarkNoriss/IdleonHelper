# Research: how far our solver is from the best Cog board, and why

Research for wayfinder ticket #468 (map #462). Formulas from `construction-cog-board.md` (#463, branch `research/construction-cog-board`).

## Sources and method

- **Save**: the supervisor's Local save of 2026-12-23, read only. One Save, one day. The Save itself is not committed.
- **Our solver**: `src/bun/scripts/world3/construction/construction-solver.ts` at `61a4eb13`, called directly, unchanged.
- **Tools**: [`construction-solver-gap/`](construction-solver-gap/): `model.ts` (the formulas), `anneal.ts` (the throwaway search), `ours.ts`, `bound.ts`, `balance.ts`, `side.ts`, `drags.ts`, `short.ts`, `time.ts`, `gap.ts`. Each takes the Save's path.
- **Check**: the model gives 1.03775e18 build rate and 1.58566e16 Flaggy rate for today's board, the numbers #463 matched to the running game.
- **Nothing was laid in the game.** All gains are calculated. Times are from a PC that ran up to eight searches and other sessions at once, so they are too long rather than too short.

"x1.5" always means 1.5 times what the board gives today. EXP is the sum over all characters, those making Cogs included.

## Short answer

1. **For one rate, our solver is good.** With today's two characters it finds the proven best for EXP in every run, and 99.4% or 100% of it for build rate. The supervisor's complaint is right about the result, but the search is not the cause.
2. **What it leaves out is the loss**: a goal that balances, the **Side columns**, and the nine characters at the makers. It maximizes one rate and gives the rest away: its build board is x1.54 build and x0.77 EXP.
3. **The best first move is five Small cogs**: x1.48 build rate, with EXP and Flaggy rate unchanged.
4. **The Flaggy rate cannot be raised by moving Cogs**, only by characters (up to x1.33 with one left making Ultis) or Small cogs (x1.17, at the cost of nearly all build rate and EXP).
5. **Most of its drags do nothing.** In 4 of 6 build runs it asks for 154 to 157 drags (40 in the others); 18 are enough for the best rate.

## Our solver against the best

Characters and makers as today. "Best" is exact, not only the best found: for every pair of places of the two characters the rest is an assignment problem (`bound.ts`), and annealing reaches that bound.

| Goal | Today | Our solver, 1 min (3 runs) | 10 min (3 runs) | Annealing | Proven best |
|---|---|---|---|---|---|
| Build rate | 1 | 1.5345, 1.5432, 1.5345 | 1.5432, 1.5345, 1.5432 | 1.5432, every run from 0.2 s up | 1.5432 |
| EXP | 1 | 1.0551 x3 | 1.0551 x3 | 1.0551; single runs 1.040 to 1.055 | 1.0551 |
| Flaggy rate | 1 | 1 x3 | not run | 1 | 1 (no owned Cog has `g`) |

- **It gets there at once.** The first climb, from today's board, gives 1.5345 after about 10 s and the EXP best after 8 s. All later time is spent on restarts from shuffled boards that rarely win.
- **It overruns its time.** The limit is only checked between climbs: "1 minute" took 85 to 109 s, and a limit of 5 s took 23 s. It makes one or two moves a second, since it scores the whole board again for some 17,000 swaps per move.
- **A shuffled start ruins the plan.** When one wins, every Cog without effect has moved too: 154 to 157 drags against 40 from today's board, for 0.6% more. In one 10-minute run it gained 1 part in 10^10 that way and still asked for 156 drags.

## Why the result disappoints

| Suspect | Finding |
|---|---|
| The search | Good for one rate; wasteful in time and drags |
| One goal only | **The main cause.** The other rate only breaks ties, so the build board loses 23% EXP |
| Side columns | Never touched. **x1.48 build for five drags** is missed |
| Characters at the makers | Never touched. x1.33 Flaggy rate, x1.18 EXP are missed |
| Wrong scoring | Player EXP is counted twice and the EXP Small cogs multiply only `D` (#463). **No effect today**: with both corrected it lays an equally good board. It would matter once two characters have very different boosts |
| Excogia | No loss today: both squares are joined and their place costs nothing. Loose pieces would never be joined |
| `CogM` at 228 or more | The code would take one for a spare Cog of the main board. **It cannot happen with Small cogs**: they have no `CogM` entry (none here, 252 places read). Spare Small cogs are invisible instead, so their places look empty; the solver never moves a Cog to an empty spare place, so no harm was seen |

## The nine characters at the makers

The makers are as good as full (#465), so a character there gives almost nothing. On the board it adds its own build and Flaggy rate and gets EXP boosts. "10" leaves the Ulti maker one character, enough for the Jewel Cogs by #465's rates (not tested).

| Best for one rate | Today's 2 | 10 on the board | All 11 |
|---|---|---|---|
| Build rate | 1.543 | 1.672 | 1.685 |
| EXP | 1.055 | 1.181 (5 of them) | 1.181 (5) |
| Flaggy rate | 1 | **1.330** | 1.371 |

For more than two characters "best" is the best found; there is no proof. Bringing one takes **two drags**: the game lets a character from a maker go only to an empty place or onto another character (N.js, release of `ActorEvents_481`), so the Cog there must go to a spare place first.

## The balance curve

Build rate against EXP, Side columns as today. Each row is the best board for one weight.

| Today's 2: build | EXP | 10: build | EXP | Flaggy |
|---|---|---|---|---|
| 1.543 | 0.782 | 1.661 | 0.899 | 1.330 |
| 1.489 | 0.865 | 1.601 | 0.985 | 1.330 |
| 1.427 | 0.922 | 1.579 | 1.005 | 1.291 |
| 1.357 | 0.964 | 1.470 | 1.107 | 1.252 |
| 1.233 | 1.013 | 1.389 | 1.150 | 1.173 |
| 1.144 | 1.040 | 1.206 | 1.177 | 1.173 |
| 1.000 | 1.055 | 1.053 | 1.181 | 1.173 |

- **90% of one buys much of the other.** With today's two: 90% of the best EXP (0.95) leaves about x1.37 build, against x1.00 at the full 100%. 90% of the best build (1.39) leaves about 0.94 EXP, against 0.78.
- **A board best for the Flaggy rate gives up nothing here.** With two characters every board has the same Flaggy rate. With ten, the full 1.330 goes with x1.66 build, or with x1.60 build and 0.985 EXP. A Cog with `g` or `j` would change this; the account has none.
- So "Flags or build rate" is no conflict on the board. It is one in the Side columns.

## The Side columns

19 places are open, one of them empty. Owned: 15 build, 15 EXP and 19 Flaggy Small cogs. In the columns now: 2 build, 6 EXP, 10 Flaggy. The three factors multiply the board's rates and do not depend on its layout, so this is a separate, small count over all splits.

| Goal | Build / EXP / Flaggy cogs | Build | EXP | Flaggy |
|---|---|---|---|---|
| **Equal weights** | 6 / 6 / 7 | **1.480** | 1.000 | 1.005 |
| Flaggy counts double | 6 / 5 / 8 | 1.480 | 0.935 | 1.056 |
| Build rate only | 15 / 2 / 2 | 1.834 | 0.560 | 0.522 |
| EXP only | 2 / 15 / 2 | 1.000 | 1.304 | 0.522 |
| Flaggy rate only | 0 / 0 / 19 | 0.006 | 0.016 | 1.171 |
| Build and EXP, no Flaggy | 9 / 10 / 0 | 1.718 | 1.261 | 0.003 |

- **Never drop a kind to none**: the first few Cogs of a kind are worth a factor of 100 and more, the last ones a few percent.
- Equal weights take **five drags**: four build cogs and one Flaggy T7 come in; four weak Flaggy cogs leave and the empty place is filled.

## How many drags

Best board reachable with so many drags, Small cogs not counted (best of 3 searches; not proven).

| Goal | 5 | 10 | 20 | 30 | Full |
|---|---|---|---|---|---|
| Build rate, today's 2 | 1.276 | 1.474 | **1.543** (18) | | 1.543 |
| EXP, today's 2 | 1.047 | **1.055** | | | 1.055 |
| EXP, 10 | 1.101 | 1.154 | 1.175 | 1.176 | 1.181 |
| Flaggy rate, 10 | 1.116 | 1.252 | **1.330** | | 1.330 |
| Equal weights, 10: build / EXP / Flaggy | 1.10 / 1.08 / 1.12 | 1.20 / 1.08 / 1.21 | 1.36 / 1.03 / 1.33 | 1.51 / 1.01 / 1.33 | about 1.47 / 1.11 / 1.25 |

- The first 5 drags give about half of the build gain, 10 give 87%, and 18 give all of it. A full rebuild never needs the 150 our solver asks for.
- A single-rate goal with few drags hurts the others: 5 drags for build rate cost 20% EXP.

## How long a search takes

- **Annealing makes 2 to 10 million steps in 3 seconds**, because a swap only changes the sums of the few characters.
- **Many short runs beat one long run.** Equal weights, today's 2: 20 runs of 0.1 s found the best (1.315, the product of the three rates) in 5 of 5 tries; one run of 10 s averaged 1.278, and one of 30 s was no better.
- With ten characters: 20 runs in 2 s reach 97 to 99.5% of the best found (2.160), 20 runs in 10 s 98.8% to 100%.
- So 2 to 10 seconds is enough. That is far over the 50 ms of ADR 0014: it needs a **worker**, as now. The split of the Side columns is a count of at most a few hundred cases and needs none (not timed).

## For the planner

- **Weigh the logarithms of the rates** (a product of powers). Such a goal does not depend on what the board gives today, so repeated runs do not drift, which #467 feared for weights over present rates. It also never lets one rate go to zero.
- Leave Cogs without effect where they are, and count drags in the search.
- Left out of the annealing's score: the build rate of ordinary Cogs (1e-11 of a character's here). On a young account it matters and must be in.

## Not checked

- Anything in the game: no drag was made, and no total was read after a change.
- Other accounts, and other days of this one.
- Build and Flaggy rate of each character as saved. Which character was being played at the save changes its EXP (#463).
- Whether one character keeps the Ulti maker fast enough for five Jewel Cogs a day. By #465's rates it is seconds.
