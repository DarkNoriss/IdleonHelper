# Alchemy: what the ways of ranking bubbles gain on the real account (#637)

For wayfinder ticket #637 of map #632. Tools: `prototypes/alchemy-ranking-637`. Words as in `CONTEXT.md` on branch `docs/alchemy-auto`; formulas from #633, tiers from #635.

## Sources

- **The account**: the game's Local save of 2026-12-25 04:01 (Poland), read from disk with the app's own reader. The app was not started and the game was not touched. The files still held an older version of 2026-12-20, so five days could be **measured** by comparing the two.
- **N.js** md5 `48f9e379…` for the bubble data and the limits named below.
- **AutoReview**, commit `e6d213fce1`, `progression_tiers.py`: the only tier list with levels.

"Measured" is from the two saves. "Model" is worked out from the formulas. No upgrade was made in the game.

## Short answer

1. **Nothing holds the Particle upgrades back here.** Particles: 3.5 trillion owned, at most 2.7 million needed a day. Liquid is enough for all 220 upgrades a day under every ranking tried, for 30 days.
2. **They are not being used.** In five days at least 217 of the 220 each day were left and went to Recycled Particle Upgrades (measured).
3. **Using them gives far more than leaving them.** Left, they add 0.26% a day to four bubbles. Used, the first day alone takes Dmg Of The Moon from 27% to 76% of its highest value (the bubble's value x2.8).
4. **After about a week the easy gain is gone.** 102 of the 111 bubbles with a highest value are at 90% of it or more, 78 at 95%. From there a whole day of upgrades is worth a few percent on a few bubbles.
5. **Best of the three ideas: the largest relative gain per upgrade, only among bubbles with a highest value.** Close second: the same share for all. The tier list is worst: it does not contain the two bubbles that need it most.
6. **The 22 bubbles without a real highest value have to be decided by hand.** Any formula that includes them gives them everything.

## What was measured

| From 2026-12-20 to 25 | Change | Fits |
| --- | --- | --- |
| Power 0, Quicc 0, High-IQ 0, Kazam 0 | +455 a day | Kattlekruk 345 + recycled 110 = `2 x ceil(220 / 4)` |
| Laaarrrryyyy, Call Me Bob, Call Me Ash, Hammer Hammer | +345 a day | Kattlekruk alone |
| Grind Time | +150 a day | its own source |
| 39 other low bubbles | +3 to +22 in all | No Bubble Left Behind |
| All others | 0 | no upgrade made |
| Particles | +390 billion a day | |
| Liquid 1 | +17,600 a day | below its cap all the time |

110 each means 217 to 220 unused at every reset. This confirms #633's formula for Recycled Particle Upgrades and for Kattlekruk. The other three liquids sat **at their caps** (305,504, 254,586, 239,434), so what flowed in was mostly lost. Worked out, all four bring 16,700 to 18,300 a day, about 70,000 together.

220 a day is `(2 x 50 + 10) x 2`: Boron 50, the achievement, the Gambit bonus.

**Levels per upgrade: 4.0 to 4.8** (model). The prisma multiplier is 2.54 without companions; with companion 88 it is 3.04, with 27 as well 3.14. Companions are not in the Local save. The numbers below use 4.0; with 4.75 the order of the rankings and the bubbles they pick stay the same.

## The rankings

220 upgrades a day, all used each time. "Sum" adds up the relative gain (logarithm) of all bubbles **with** a highest value; it compares rankings and is not a gain of the account.

| Ranking | Sum, day 1 | 7 | 30 | Lowest share after 1, 7, 30 days | Goes to |
| --- | --- | --- | --- | --- | --- |
| Largest gain per upgrade | **135%** | **197%** | **291%** | 72, 83, 88% | 2, 23, 49 bubbles |
| Same share for all | 125% | 178% | 268% | **76, 90, 93%** | 2, 9, 27 bubbles |
| AutoReview's tiers, then share | 4% | 20% | 48% | 27, 27, 27% | 11, 16, 24 bubbles |

And with the 22 others let in:

| Ranking | What it does |
| --- | --- |
| Same share, taken literally | All 6,600 upgrades of 30 days to seven `addDECAY` bubbles, level 760 to 4,570. They are then at 4.6% of their highest value, so it never ends |
| Largest gain per upgrade | 60% of day 1 and nearly everything later to `addDECAY` and `bigBase` bubbles |

### What the first days buy

- **Day 1**, both good rankings: Dmg Of The Moon 109 to 755 or 936 (value x2.7 to x2.8) and Royal Riches 64 to 306 or 125 (+44% or +23%). Nothing else.
- **7 days**, per gain: the same two, then Essence Boost (High-IQ), Bappity Boopity, Anvilnomics, Cheap Shot, Da Daily Drip (+3.8% each), Reely Smart, Bit By Bit, Lil Big Damage, Bone Bubble. Per share: Bone Bubble (+10%) and Dust Bubble (+3%) come earlier, as their high level makes them low in share but slow to rise.
- **30 days**, per gain: 49 bubbles, the lower ones +4 to +8%.
- **AutoReview** starts with Hearty Diggy, 1,157 to 1,924 for +3.3%. It asks for 99% of chosen bubbles before it looks at the rest, and Dmg Of The Moon, Royal Riches, Bone Bubble and Dust Bubble are in no tier. Its list ends before World 7.

### Gain per price

With particles free, the only price is liquid, `base + floor(level / 20)`. Ranking by gain per liquid instead of per upgrade gives nearly the same picks (Dmg Of The Moon and Royal Riches first, 16 against 16 bubbles after 7 days, others let in). Since liquid never ran short, **the upgrade itself is the price**.

## Which bubbles are done

Of the 111 bubbles with a highest value:

| Share reached | Bubbles | Most that is left to gain |
| --- | --- | --- |
| 90% | 102 | 11% |
| 95% | 78 | 5.3% |
| 97% | 42 | 3.1% |
| 99% | 9 | 1% |

- At 99%: Laaarrrryyyy, Mr Massacre, Diamond Chef, Card Champ, Carpenter, Mage Is Best, Penny Of Strength, Dollar Of Agility, Nickel Of Wisdom.
- For `decayMulti` less is left than the share says, as the 1 counts too: Diamond Chef +0.2%, Ninja Looter +0.6%, Big P +0.8%.
- Under 90%: Dmg Of The Moon 27%, Royal Riches 62%, Bone Bubble 81%, Dust Bubble 87%, and Essence Boost (High-IQ), Anvilnomics, Bappity Boopity, Cheap Shot and Da Daily Drip at 88%.
- **More levels of Laaarrrryyyy are worth nothing** (+0.2% at most), and it gets 345 a day for free.

**The 22 without a real highest value:**

- **Four are past a limit of the game**, so a level does nothing: Wyoming Blood, Sploosh Sploosh, Bug] and Molto Loggo stand at about 1,170%, and the game stops the total at 300% + 300% (Holes bonus 2-2 at level 3, N.js). Their ranking gain is false.
- **Eight rise by themselves**: Power 0, Quicc 0, High-IQ 0, Kazam 0, Call Me Bob, Call Me Ash, Hammer Hammer (345 to 455 levels a day) and Grind Time, which cannot take a Particle upgrade.
- **Ten are left to decide on**: Big Meaty Claws, Quick Slap, Name I Guess (base damage), Fmj (defence), Shaquracy (accuracy), Stamp Tramp (a talent's highest level), Cogs For Hands (cog speed), and the three talent point bubbles. One day of all 220 on the seven `addDECAY` ones raises each by 17%; on one of them alone by 117%. That is the bubble's own value, not the damage or speed of the account.

## Particle upgrades against the free levels

| 220 a day | Gives |
| --- | --- |
| Left for the reset | 110 levels to each first bubble. At level 42,000: +0.26% STR, AGI, WIS and LUK a day from these bubbles (measured levels) |
| Used | 890 to 1,045 levels where they are wanted (model) |

- One upgrade left alone gives as much as four: `2 x ceil(n / 4)`. So leaving **one** gives 8 levels for the price of 4, but on bubbles that rise by 455 a day anyway. Not worth a rule.
- The free levels keep coming from Kattlekruk without them: 345 of the 455.
- Leaving them is only better for someone who wants base stats and nothing else.

## What holds them back

- **Particles**: never here. For the dearest open bubble, index 33, one takes 12,404; 220 of them 2.7 million of 3,467,000 million.
- **Liquid**: enough while the level is under about 1,400 when all go to one liquid, or 6,000 when they are spread over four. Stock now: 1.07 million in all.
- **Only the World 7 bubbles at high levels run short**: all 220 on Codfrey Rulz Ok (12,005) would take 137,000 of liquid 4 a day against 18,300 coming in. After the stock is gone that is 29 upgrades a day. "Same share for all" empties liquid 4 by day 30, since the bubbles low in share are the liquid 4 ones; "largest gain per upgrade" does not (it uses 182,000 of 770,000).
- **The liquid at its cap is lost**, so spending it costs nothing. A ranking may look at that, but none here needed to.
- **Material for normal upgrades**: the storage holds 1e9 for 40 of the 128 bubbles paid in materials, once each. So that is 40 normal upgrades against 6,600 Particle upgrades in 30 days. Particle upgrades are the way here.
- **17 bubbles take no Particle upgrade.** One is Grind Time. The other 16 are all at 91% or more; 12 of them are paid in World 6 materials, of which the storage holds under 1e9 each.
- **A cheap bubble may be closed**: Particle upgrades need a cost of 1e8 or more after discounts. Royal Riches at 64 is near that line: open for most characters, closed for a warrior until about level 72 (`guess`, from the discount formula; one look at the bubble settles it).

## Limits of this model

- Free daily levels are left out. They touch the first 30 of a cauldron a little and would lift the low ones a few levels.
- All bubbles count the same, whoever uses them. Whether Dmg Of The Moon matters to the account is not answered: its text says it adds to other Total Damage, so the more there is, the less it shows.
- One account, very late in the game. An account with few particles or Boron levels meets the particle price first: at 100 to 12,404 each the order of the cauldron then decides.
- Cost of computing: 30 days for seven rankings takes about a second in one thread; one day's ranking is a few milliseconds.
