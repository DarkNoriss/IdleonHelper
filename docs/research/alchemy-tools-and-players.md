# Alchemy: how other tools and players rank what to upgrade

Research for wayfinder ticket #635 (map #632). Words as in `CONTEXT.md` on branch `docs/alchemy-auto`. The formulas are in [alchemy-bubbles-save-and-formulas.md](https://github.com/DarkNoriss/IdleonHelper/blob/research/alchemy-bubbles-save-and-formulas/docs/research/alchemy-bubbles-save-and-formulas.md) (#633) and [alchemy-cauldrons-sigils-and-workers.md](https://github.com/DarkNoriss/IdleonHelper/blob/research/alchemy-cauldrons-sigils-and-workers/docs/research/alchemy-cauldrons-sigils-and-workers.md) (#634), called **our formulas** below.

## Sources

All read on 2026-12-25. No tool was run, none got a Save or a login, and no code was taken.

- **Idleoneer** ("Game model v1.27", 2026.12.21): `/w2/alchemy/bubbles`, `prisma`, `sigils`, `vials`, `liquids`. The logic is in `/assets/BubblesPage-BWu8F6Jk.js`, `bubbles-D06FhgGx.js` (share of the highest value), `prisma-measures-9sDlHX9x.js`, `PrismaPage-C_l_602A.js`, `SigilsPage-D-8Wh0Rn.js`, `VialsPage-BANrh1C-.js`, `LiquidsPage-45oKOxYH.js`. Names change with each release.
- **IdleonToolbox**, commit `e0840eadb4`: `pages/account/world-2/bubbles.jsx`, `parsers/world-2/alchemy.ts`, `utility/dashboard/account.js`, `alertMeta.js`.
- **AutoReview**, commit `e6d213fce1`: `mysite/consts/progression_tiers.py`, `mysite/w2/alchemy_*.py`, `mysite/general/active.py`.
- **idleon-advisor**, commit `323c868ab5`: `engine/boards/w2.mjs`, `engine/playbooks/early.mjs`, `engine/ladders.mjs`.
- **Read through a page summarizer, not word by word**: Games Finder's [Alchemy guide](https://gameslikefinder.com/article/idleon-alchemy-guide/) (updated 2026-09-17) and [Legend talents guide](https://gameslikefinder.com/article/idleon-legend-talents-guide/) (2026-10-24); DigitalTQ's [Prisma list](https://www.digitaltq.com/wiki/idleon/prisma-bubbles-guide-priority) (2026-10-12), [Kattlekruk bubbles](https://www.digitaltq.com/wiki/idleon/kattlekruk-bubbles) (2026-10-12) and [Legend talents](https://www.digitaltq.com/wiki/idleon/legend-talents) (2026-04-01); [Power Up Gaming's bubble list](https://powerupgaming.co.uk/2025/11/11/legends-of-idleon-tier-list-best-alchemy-bubbles/) (2025-11-11); the [wiki's Sigils page](https://idleon.wiki/wiki/Sigils) (edited 2026-12-24).
- **Not found**: a Reddit or Steam thread on which bubbles to give Particle upgrades. Discord was not read.

## Short answer

1. **The user's idea is what both big tools do.** Idleoneer and IdleonToolbox each show a bubble's share of its highest value against one target for all, and both start at **75%**. Neither says which bubble comes first beyond "furthest from the target".
2. **Taken literally, that idea breaks on 22 of the 133 real bubbles.** 11 have no highest value, and 11 more reach 75% only at level 200,000.
3. **AutoReview has the only bubble order with levels**: the same share, but only for a chosen list, in steps of 10% to 99%. idleon-advisor copies it.
4. **Nobody ranks bubbles by gain per price.** Idleoneer ranks *prisma* choices by the largest relative gain of one total, for one character.
5. **Particle upgrades: "use them all every day" is the only advice found.** The one rule with a target is AutoReview's: Laaarrrryyyy until level 501, before anything else.
6. **Prisma: three lists share the same first five**, which are also the first five of our user's list.

## Bubbles

### Idleoneer and IdleonToolbox

| | Idleoneer | IdleonToolbox |
| --- | --- | --- |
| Target | One share (75%) or one level (100), the player changes it | One share (75%) |
| Order | Furthest from the target (default), fewest levels left, or cauldron order | Table sorted by a column |
| Price in the order | No. A filter "affordable now" | No |
| Particle upgrades | A filter for bubbles that can take one, and one for those that can be paid now | The price is shown, and the number left |
| Bubbles without a highest value | Left out, unless the target is a level | Left out |

"Share" is the same in both and as in our formulas: `lv / (lv + x2)` for the decay bubbles, with the 1 of a `decayMulti` taken off.

**Where it breaks** (worked out from our formulas):

- 11 `bigBase` bubbles have no highest value: Power 3, 6, 11, 13; Quicc 2, 7, 11, 13; High-IQ 3, 13; Kazam 8.
- 11 `addDECAY` bubbles have one at level infinity, 100,000 times a level's worth: Power 0, 5, 8; Quicc 0, 5, 8; High-IQ 0, 5; Kazam 0, 5, 10. They reach 50% at level 50,000 and 75% at level 200,000. A decay bubble is at 75% at `3 x x2`, level 36 to 1,500.
- So an order of "lowest share first" puts those 11 first for ever and would give them every upgrade. Four of them are the first bubbles of the cauldrons, which already rise by themselves.

### AutoReview

15 tiers, each a list of bubbles with a level. Its bubbles are in four groups: those that raise 3D Printer samples (Power, Quicc and High-IQ, one group each) and "utility".

- The sample groups follow a **share for each tier**: 10, 20, 40, 50, 60, 70, 80, 85, 90, 95, 98, 99%. The last three tiers bring a second set through 90, 95 and 99%.
- Utility levels are set by hand, no reason given for most. Laaarrrryyyy: 150, 501, 900, 1,900, then 9,900. Grind Time, Call Me Bob and Hammer Hammer, which have no highest value: 10,000. Roid Ragin, Swift Steppin and Stable Jenius: 10,000.
- About half of the bubbles (some 65) are in no tier at all.
- It leaves a bubble out once its use is over: Cropius Mapper with all crops found, Diamond Chef with all meals at their highest level. **The only tool with a "done" beyond a level.**
- It also lists cheap bubbles in danger of being raised by No Bubble Left Behind in place of costly ones.

The levels follow from the shares, so it is numbers for *how far*. For *which bubbles* it gives no numbers.

### idleon-advisor and the guides

- **idleon-advisor** takes AutoReview's tiers and orders a tier by the smallest `goal / level`: what is relatively closest to its goal comes first. It adds: class bubbles and Multorange, Premigreen and Severapurple early, because they multiply others; Laaarrrryyyy to 150 before any long push; no levels by hand on the lowest early bubbles, which rise by themselves.
- **Games Finder**: bubbles that gather materials first; tables of the cost to reach 50, 75, 90, 95 and 99%; no order beyond that.
- **Power Up Gaming**: a tier list without numbers or source, for early play (Wyoming Blood on top, Carpenter at the bottom). Not useful late.

### Laaarrrryyyy, worked out

It raises every other upgrade, also those with particles. `D = 120 x lv / (lv + 100)`, times the prisma multiplier when prismatic. An upgrade gives about `1 + D / 100` levels.

| Level | 150 | 500 | 900 | 1,900 | 9,900 |
| --- | --- | --- | --- | --- | --- |
| Levels an upgrade | 1.72 | 2.00 | 2.08 | 2.14 | 2.19 |
| The same, prismatic at x3 | 3.16 | 4.00 | 4.24 | 4.42 | 4.56 |

After 500 it adds very little more: from 500 to 9,900 it is 10% more levels for everything else, 14% when prismatic. That fits AutoReview's 501, and DigitalTQ's "+4 or +5" for a prismatic one.

## Particle upgrades

- **Alerts**: IdleonToolbox warns while any are left (on by default), AutoReview lists them among the daily jobs with the number left, idleon-advisor shows a daily step with its target bubbles. None warns that they cannot be paid.
- **Where to**: AutoReview: Laaarrrryyyy only, until 501; when its particles cannot be paid, the sample bubbles. idleon-advisor: the bubbles of the tier the account is on. Games Finder: "specific bubbles", not named.
- **Recycled Particle Upgrades**: Games Finder rates it low, because it is better to use them on chosen bubbles; DigitalTQ puts it in its second tier without a reason. Idleoneer shows what is left turning into levels and that using them lowers it. Nobody gives numbers for one against the other: that stays with #637.
- **Before levelling Boron** use the day's upgrades (Games Finder). It agrees with our formulas: a level of Boron sets the number to `2 x Boron`.

## Prisma bubbles

First names of each list, and ours (`prismatic-order.ts`):

| | 1 to 5 | then |
| --- | --- | --- |
| Our user | Laaarrrryyyy, Diamond Chef, Codfrey Rulz Ok, Severapurple, Multorange | Tachyon Bubble, Carpenter, Mage Is Best, Warriors Rule, Startue Exp |
| Games Finder, tier S | Laaarrrryyyy, Codfrey Rulz Ok, Multorange, Severapurple, Diamond Chef | A: Warriors Rule, Mage Is Best, Carpenter, Tachyon Bubble, Startue Exp, Premigreen, Archer Or Bust |
| DigitalTQ, tier 1 | Laaarrrryyyy, Diamond Chef, Codfrey Rulz Ok, Severapurple, Multorange, then Premigreen | Carpenter, Warriors Rule, Archer Or Bust, Mage Is Best, Startue Exp, Kattle Da Goat |
| idleon-advisor | The five of Games Finder, in its order but for the last two | none |

- idleon-advisor names Games Finder as a source, so those two are one opinion. DigitalTQ may share it as well (`guess`).
- **Differences to show the user**: DigitalTQ has Premigreen 6th, we have it 13th and Games Finder in its second tier. Tachyon Bubble is 6th for us and in DigitalTQ's third tier. DigitalTQ also names Lotto Skills and the three coin bubbles (Nickel, Dollar, Penny), which we do not have; Games Finder adds the tool bubbles and Hearty Diggy at the bottom.
- **None of the lists rests on numbers.** Idleoneer's prisma page does: for one character, it works out each of that character's totals with and without the bubble prismatic, takes the **largest relative change of any one total**, and sorts by it. It has no weights between effects, and says so for what it cannot total. For the user this would be a check of the list, not a list: it needs their Save, which no tool may get.
- **AutoReview stops the multiplier at x4**, as our parser does. Idleoneer has x5, as the game's code.

## Vials

- **AutoReview** has an order: 84 vials in groups of 2 to 7 from easiest to hardest material, starting Copper Corona, Sippy Splinters, Jungle Juice, Tea With Pea, then Gold Guzzle, Seawater, Fly In My Drink, Blue Flav. It keeps **10 million** of each material, for the player's "greenstack". A level is ready when the material above that is enough.
- **IdleonToolbox** warns when a level can be paid, and can leave the same 10 million out.
- **idleon-advisor**: closest to 1 billion first, because each vial at 13 adds 2% to all; and the last level of a vial before spending its material on a bubble.
- **Finding vials**: use every attempt daily. AutoReview and idleon-advisor both say dropping several items quickly goes past the daily number. **Not checked**, and one may have it from the other.
- Two pickle vials and the Poison Froge vial are taken as impossible to bring to 13 by hand.

## Cauldrons, liquids, Pay 2 Win

- **Cauldron upgrades**: Games Finder and idleon-advisor both say Speed and Extra first; then Luck while bubbles are missing, then Cost.
- **Liquids**: Rate before Cap (Games Finder). IdleonToolbox warns when a liquid is nearly full.
- **Pay 2 Win**: everything with a cap once and early (AutoReview: before the middle of World 5), then "Player" after each Alchemy level. AutoReview sets no price limit.
- **Liquid shop**: IdleonToolbox warns of a Bargain Tag and the gems not bought today. It counts 8 tags as the most: `0.75^8 = 0.1001`, so a ninth adds nothing worth its price. Our formulas say nine; **eight are enough**.

## Sigils

- **AutoReview** is the only fixed order: all unlocked first, then second tiers from Envelope Pile, Odd Litearture, Big Muscle and Pumped Kicks to Pea Pod and Pipe Gauge, then third tiers from Pea Pod, Envelope Pile and Emoji Veggie. It ends at tier 3 (Ionized) and knows no order for Ethereal and Eclectic. No numbers.
- **idleon-advisor**: AutoReview's, then **Pea Pod** (it makes all others charge faster), then what is closest. Stack the characters on one or two sigils and stay until the tier is done.
- **Idleoneer** gives no order. It shows when each tier is reached and confirms, from the same game code, that **opening the Pay 2 Win tab is what raises a full sigil**. AutoReview tells the player the same, and IdleonToolbox warns of it.
- **How many characters charge**: Idleoneer says the first **eleven**, as our formulas; IdleonToolbox and idleon-advisor say ten, the second quoting the first. So it is two readings of the code against one. A look in the game still settles it (#636).
- Games Finder calls sigils less useful than cauldrons and liquids.

## Numbers or repetition

| Claim | Rests on |
| --- | --- |
| Share of the highest value, levels for each share | The game's formula, read by three tools |
| Which bubbles come first | Opinion. AutoReview, repeated by idleon-advisor |
| Laaarrrryyyy to about 500 early | Opinion in the tools; the numbers above support it |
| The first five prisma bubbles | Opinion of Games Finder and DigitalTQ, repeated by idleon-advisor |
| Pea Pod early | Its effect (charge speed); nobody worked out when it pays back |
| Speed and Extra before Luck and Cost | Opinion of Games Finder, repeated by idleon-advisor |

## What this leaves to the next tickets

- **#637**: compare "share" only for the bubbles where it means something, and treat the 11 `addDECAY` and 11 `bigBase` ones apart. Use AutoReview's tiers as the tier list. Late players get up to 50,000 free levels a day by Kattlekruk (DigitalTQ, not checked), which would settle the bubbles he raises.
- **#638**: no tool gives numbers for "which bubble first", so a tier list there is an opinion and the user's own is as good.
- **#640**: the user's list agrees with the others on the five that matter most.
