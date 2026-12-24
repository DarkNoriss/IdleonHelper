# Minehead: what better play and better buying gain on the real account

Research for wayfinder ticket #541 (map #537). Words as in `CONTEXT.md` on branch `docs/minehead-auto`. The rules are from [minehead-save-and-formulas.md](https://github.com/DarkNoriss/IdleonHelper/blob/research/minehead-save-and-formulas/docs/research/minehead-save-and-formulas.md) (#538).

**Everything here is a model result.** It was worked out on 2026-12-24 from the newest Local save, read only. No game was played and nothing was bought. The account's levels and currency are left out on purpose. The tools are in `prototypes/minehead-gains-541`.

## Short answer

1. **Unspent Mine Currency is what holds the account back.** Spent by best value, it makes the account 7.4 times as strong. The chance to win a game against the 13th Opponent goes from 3% to 96%.
2. **How it is spent matters more than how the game is played.** By best value the 14th Opponent falls on day 2. By the guide's order it falls on day 64, or day 31 with the game always open.
3. **Good play counts when the Opponent is hard**: it wins 5 times as often there as one tile a Turn, and 1.5 times as often as the best fixed number. Against an easy one it hardly matters.
4. **A simple rule comes close to the best play**: a stop number chosen anew each Turn from the HP left, lives, Blocks and Golden Tiles (measured with today's upgrades only). With one number for the whole game, about a third of the wins are lost in a hard game.
5. **After the bank is spent it gets slow.** In 90 days 2 Opponents fall at the pace of the last four days, 3 with the game always open. Which way of buying is used hardly matters then, as long as it goes by value.
6. **The next wall is Depth Charges, not only HP.** One fewer makes a hard game 3 to 9 times as likely to be won.

## How far to trust it

- The simulated games and the exact calculation were written apart from each other and agree: one tile a Turn wins 0.9% against 1.0%, the best fixed rule 3.0% against 3.2%.
- Base damage was added up from the Save, not read on the screen. The cuts in Depth Charges too. **Both should be checked on the screen first** (#539): a charge more or fewer changes the answer most.
- Server values are October's: 1.01 and 1.31.
- Income was measured between Saves: once over 3 minutes with the game open, once over the last four days. The open pace is 3.7 times the other.
- Left out: Flags, Jackpots, square 166 and tile 19. The account has none of them, or they are too rare. New Research levels, Doublers and other outside bonuses stay as they are.

## The chance to win a game

**The 13th Opponent, nothing bought.** The exact calculation, on 20 tiles with 3 Depth Charges:

| Way of playing | One game | Three tries |
|---|---|---|
| One tile, then attack | 1.0% | 2.8% |
| The best fixed number (8 tiles; 3 to 10 are nearly as good) | 3.2% | 9.2% |
| A stop number chosen each Turn | 4.8% | 13.6% |
| The best play there is | 4.9% | 13.9% |

**The same account, by how hard the Opponent is.** HP as a share of the 13th's:

| HP | One tile | Best fixed number | Chosen each Turn | Best play |
|---|---|---|---|---|
| 29% | 81.1% | 83.7% | 86.9% | 87.0% |
| 43% | 49.5% | 55.7% | 62.8% | 63.0% |
| 57% | 23.4% | 31.3% | 38.3% | 38.6% |
| 71% | 9.2% | 15.6% | 20.9% | 21.0% |
| 100% | 1.0% | 3.2% | 4.8% | 4.9% |

"One tile" attacks at one tile even with a Block left.

**The 14th Opponent, after the bank is spent.** 28 tiles, 4 Depth Charges, one use of the button:

| Way of playing | One game |
|---|---|
| One tile, then attack | none in 20,000 games |
| The best fixed number (20 tiles) | 9.7% |
| The best play there is | 13.4% |

What the measurements say about each rule of thumb:

- **Go on until the Block is spent**: yes. It is in the best rule nearly everywhere up to medium HP. For one tile a Turn it alone lifts 23% to 29%.
- **Plain or Golden Tiles first**: plain first is better in nearly all cases with up to 10 tiles a Turn, by at most 2 points. Golden first is better with 20 tiles, by 1 to 10 points. This was the open question of #540.
- **A quiet phase before the last life** (Idleoneer): never the best here. It needs additive tiles, which this account does not have yet.
- **The best number grows** with the HP and with Big Hit Combos: 1 to 3 tiles for an easy game, 8 for a hard one; after the bank is spent 6 to 20.
- **A wrong number costs little.** The number for half the HP still wins 9.5% where the right one wins 10.7%.

## What each upgrade adds

"Damage" is the damage that would help as much as one level. "Value" is that gain for the same currency, with Grid Expansion as 100.

| Upgrade | Damage per level | Value now | Value after the bank is spent, same scale |
|---|---|---|---|
| Grid Expansion | 30% | 100 | 0.8 |
| Big Hit Combos | 2.8% | 68 | 2.2 |
| Golden Tiles | 2.6% | 67 | 0.3 |
| Mega Damage I | 1.2% | 36 | 2.1 |
| Base Damage II | 1.0% | 30 | 2.2 |
| Bettah Numbahs | 1.1% | 29 | 1.8 |
| Final Round Fury | 0.3% | 7 | 2.0 |
| Legal Cheating Button | 11% | 5 | 1.8 |
| Base Damage I | 0.3% | 4 | 2.2 |
| Extra Lives | 13% | 1.8 | 1.2 |
| Triple Crown Hunter | 0.2% | 0.9 | 0.5 |
| Awesome Additives | 5% | 0.8 | 2.1 |
| Clutch Overtime Block | 21% | 0.4 | 0.5 |
| Numbahs | within the noise | - | 0.2 |
| Multiplier Madness | -1% | none | 2.6 |
| Boom Blocker, 2nd level | 27% | 0 | 0 |

- **Values depend on each other.** Multiplier Madness is worth nothing while Turns are short and is the best buy after the others. So a fixed order of upgrades cannot be right, and the values must be measured again after each buy that changes the tiles.
- After the bank is spent most values lie close together: the sign that the money went to the right places.
- **Miney Farmey I** adds 1.1% currency per hour a level. It pays for itself after 6 days with the game open, after 22 days at the pace of the last four days.

## Opponents beaten in 7, 30 and 90 days

An Opponent counts on the day by which half of all such accounts would have beaten it. Every day all tries are played with the best fixed number.

| Way of spending | Pace of the last four days: 7 / 30 / 90 | Always open: 7 / 30 / 90 |
|---|---|---|
| Nothing | 1 / 1 / 1 | 1 / 1 / 1 |
| The guide's order | 1 / 1 / 2 | 1 / 1 / 2 |
| Damage by best value | 2 / 2 / 2 | 2 / 2 / 3 (day 56) |
| Best value, currency only if it brings back twice its cost in 30 days | 2 / 2 / 2 | 2 / 2 / 3 (day 53) |
| Currency first, if it pays back in 30 days | 2 / 2 / 2 | 2 / 2 / 3 (day 53) |
| Currency first, if it pays back in 90 days | 2 / 2 / 2 | 2 / 2 / 3 (day 55) |

- **Currency or damage first is nearly a draw.** With 90 days of payback the 14th falls on day 6 instead of day 2, and the 15th no sooner.
- The guide's order (Games Finder) names no steps, so it was read as one level of each in turn. It loses because it leaves out Big Hit Combos and puts much into currency.
- "Best value" looks one buy ahead. It is not the best there is: a pair of upgrades that help only together can be missed, and see [When an input is wrong](#when-an-input-is-wrong).

## What the player's own levels lose

The currency already spent on damage, spent again from nothing by best value, would give an account **1.5 times** as strong. Nearly all of the difference is too much in Base Damage I and too little in Big Hit Combos and Grid Expansion. The unspent currency is ten times all that was ever spent on damage, so this loss is small beside it and shrinks with every buy.

## When an input is wrong

| Input | Effect on the chance to win |
|---|---|
| Base damage 10% too high or low | hard game (3%): 2% or 5%. Easy one (96%): 94% or 97% |
| One Depth Charge more | 3% becomes 0.2%; 96% becomes 85%; 11% becomes 2% |
| One Depth Charge fewer | 3% becomes 27%; 11% becomes 36% |
| `A_MineHP` 1.00 or 1.02 instead of 1.01 | 13th Opponent: 3.5% or 2.5%. 20th: 10% less or more HP |
| `A_MineCost` 1.20 or 1.42 instead of 1.31 | what the bank buys changes by a few levels, and the strength came out 7% and 4% lower |

Lower costs should not make an account weaker. That they did shows that **the plan itself is only good to about 7%**: it looks one buy ahead, and small gains drown in the noise of 2,000 games.

So Depth Charges must be read exactly, and base damage well enough. What cuts Depth Charges outside Minehead (#538 lists it) is worth more than most upgrades, and the page could say so.

## How long the calculations take

One thread at low priority, on a busy PC. Rough numbers.

| Calculation | Time |
|---|---|
| Best fixed number for one kit, 2,000 games for the last four of 56 rules | 0.1 to 0.2 s |
| The table of best play for all HP, now (20 tiles, no button) | 22 s |
| The same, after the bank is spent (28 tiles, one button use) | about 2 min |
| The table for a stop number each Turn, now | 42 s |
| The same, after the bank is spent, 24 rules a Turn | over 25 min, stopped |
| What to buy with the whole bank, about 750 measurements | 2.6 min |
| 90 days of one way of spending, about 1,000 measurements | 4 min |

- All of it belongs in a worker (ADR 0014). None fits between two clicks.
- **During a game only a look-up is needed.** A table holds every HP for one set of tile upgrades and one number of Depth Charges. Base damage only changes where to look. So it is made once, before START, and stays good until an upgrade that changes the tiles is bought.
- With additives, Blue Crowns and more button uses the exact table grows too large. The fixed number by simulated games keeps working there, and the tables show what it gives away.
- Planning can be made much faster by keeping measurements: buying base damage changes none of them.

## For the next tickets

- **#542**: the order of Opponents is fixed and only 2 or 3 fall in 90 days, so weighing rewards changes little. Best value for the next Opponent is enough, and the first plan spends the bank.
- **#544**: a stop number per Turn from a table where it can be made, the best fixed number by simulated games elsewhere.
- **#545**: a game has 5 to 15 Turns with 3 tiles or more a Turn, against about 40 with one tile. So good play also takes less time.

## Open

1. The stop number chosen each Turn, after the bank is spent: its calculation was stopped after more than 25 minutes, unfinished.
2. Base damage and Depth Charges against the screen (#539).
3. How close play comes to the best with additives and Blue Crowns.
4. Whether buying pairs of upgrades beats one at a time.
