# Outside tools

Idleon calculators, optimizers and guides that other people run. Look here before you work out a formula, a table or a plan for a game feature: one of them has probably done it.

## How to use them here

- **As a lead and a cross-check.** The installed game's code and the running game decide. When a tool disagrees with a [Game-data doc](../game-data/README.md), read the game's code.
- **Take facts, not code.** Formulas and table values are facts about the game: write our own code for them and name the tool as the source, with its commit or the date you read it. This repo has no licence file, so GPL code does not go in either.
- **Never give one a Save, a login or an upload, and never run its code on the Save, without the owner's say.** Reading its pages and source is enough. A Save holds account and purchase data.
- Two tools that agree may share a source. Check before you count them as two.

Everything below was checked on **2026-12-23** by reading pages and source. No tool was run and none was given a Save, so what it shows for a real account is **unknown**. What is said about Minehead was read the same way on 2026-12-24 (#540), and about Alchemy on 2026-12-25 (#635). Check the date again before you rely on one: the game updates often.

## Which tool for what

| Tool                                              | Covers                                                                                  | Current to                                              | Licence                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------- |
| [Idleoneer](#idleoneer)                           | Nearly every feature, with optimizers                                                   | Site 2026-12-21, "Game model v1.27"                     | None found: read only   |
| [IdleonToolbox](#idleontoolbox)                   | Nearly every feature; open source                                                       | Commit of 2026-12-20                                    | GPL-3.0                 |
| [Corgan's optimizer](#corgans-research-optimizer) | Research, and stats behind it                                                           | Commit of 2026-12-17                                    | All rights reserved     |
| [idleon-advisor](#idleon-advisor)                 | What to do next, by world                                                               | Commit of 2026-12-22                                    | GPL-3.0                 |
| [Games Finder](#games-finder-guides)              | Research Grid order, Construction, Minehead, Alchemy (guides)                           | 2026-10-19; Construction 2026-08-18; Alchemy 2026-09-17 | None checked: read only |
| [DigitalTQ](#digitaltq)                           | Minehead, Prisma bubbles (guides)                                                       | 2026-10-30; Prisma bubbles 2026-10-12                   | None checked: read only |
| [AutoReview](#autoreview)                         | Goals by feature, the only order for Buildings and the only one with levels for Bubbles | Commit `e6d213fce1`                                     | None found: read only   |
| [Cogstruction](#cogstruction-and-the-injector)    | The Cog board                                                                           | Last push 2024-01-09, abandoned                         | GPL-3.0                 |

The Sushi Station also has a fan Combo optimizer and a wiki page: see the sources of [sushi-station.md](../game-data/sushi-station.md#sources).

## Idleoneer

<https://idleoneer.com>. Who runs it is **unknown**: the site names nobody and links a Discord server. No public repository was found. No licence or terms page was found either, so assume all rights reserved: copy no code, tables or images.

**Reading it.** Without an account most pages show only a description. The logic is in the page's scripts (`/assets/*.js`, minified, but with the game's own names such as `` `Thingies.LoreEpiBon(7)` ``). File names change with each release, so cite the page and the date. Its [patch notes](https://idleoneer.com/patch-notes) are a good list of what a game update changed. It asks for a sign-in to the game account or a Save as JSON: give it neither.

**What it has for features this repo automates or documents**

| Feature                      | Pages                                                                            | What it can help with                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Research                     | `/w7/research/optimizer`, `grid`, `shapes`, `observations`                       | Formulas, route and Lens planning, what each Grid shape is worth where                       |
| Sushi Station                | `/w7/sushi/station`, `shop`, `knowledge`, `rewards`                              | Bucks per hour by Slot, which upgrade pays for itself first, Doublers by effect, Shaker odds |
| Alchemy, Arcade              | `/w2/alchemy/bubbles`, `prisma`, `sigils`, `vials`, `liquids`; `/w2/arcade/shop` | Costs after discounts, and which Bubble to make a Prisma bubble: [below](#alchemy-compared)  |
| Weekly Battle                | `/w2/weekly-battle/battle`                                                       | A search for the picks that beat every difficulty                                            |
| Construction                 | `/w3/construction/optimizer`, `cog-board`, `buildings`                           | Cog placement as drags in order: [below](#construction-compared)                             |
| Trapping                     | `/w3/trapping/traps`, `yields`                                                   | Yield by trap and duration, for how often you check in                                       |
| Farming, Summoning           | `/w6/farming/plots`, `market`; `/w6/summoning/battles`, `upgrades`               | Growth and evolution chances, upgrade costs, opponents                                       |
| Emperor                      | `/w6/emperor/showdowns`                                                          | HP by showdown, attempts, the next bonus                                                     |
| Compass, Grimoire, Tesseract | `/w6/compass/planner`, `/w6/grimoire/planner`, `/w6/tesseract/planner`           | A purchase order for upgrades                                                                |
| Minehead                     | `/w7/minehead/optimizer`, `upgrades`, `doublers`                                 | How to play and what to buy, by simulated games: [below](#minehead-compared)                 |
| Cards                        | `/tools/card-search`                                                             | Card sets and loadouts                                                                       |

It also covers most of the rest of the game (Jelly Operator, Spelunking, Clamworks, Sailing, Breeding, Lab, Caverns and more), and `/tools/formulas` shows how some bonuses combine. Only the Research, Construction, Minehead and Alchemy scripts were read closely; the other rows come from the site's own descriptions and page list.

**Research, compared with our formulas.** Read against [research.md](../game-data/research.md#formulas) and `src/shared/research/rules.ts` (#403), the terms agree: Lens EXP, Insight, EXP to level, Grid bonus, points, Lenses, shapes, rolls, AFK rate and the sources of the Research multiplier. What it adds:

- Squares 94 and 112 count new Insight levels and finds only once the Research screen opens. Confirmed in the game's code: [research.md](../game-data/research.md#research).
- Buying square 173 (Divine Design) also changes the lab, meal and lore bonuses in the multiplier. Corgan's code has this too; the game's code was not read for it.
- It plans the shortest time to a level (with points, Lenses, shapes and the daily tournament registration), or the most EXP or Insight over hours you type. Ours looks 30 days ahead again every day (ADR 0056), so its plans are not a target to match.
- It does **not** rank the squares that give no EXP. It groups them by what they raise and by when that counts: always, during an activity, or at the daily reset. It also flags a square whose bonus is already at its cap (69, 71, 111 and 188). That helps to place Grid shapes, not to choose a buy.

### Construction, compared

Read for #467 on 2026-12-23: Idleoneer's scripts, and IdleonToolbox at `62db782f00` (`parsers/world-3/constructionOptimizer.ts`, `construction.ts`). Neither was run, so **how good or how fast they are is unknown**. Our formulas are in [construction.md](../game-data/construction.md#formulas).

- **The formulas agree** for build rate, Flaggy rate, EXP, shapes, Side column prices and Excogia. All three were read from the game's code, so that shows three equal readings, not three measurements.
- **No tool answers our question.** Each lays the board for one rate, or for weights the player types. None values a new Cog slot, time, or build rate against EXP, and none says how far into the Side columns Flags still pay.
- **Both work alike**: simulated annealing over swaps in a worker, each rate divided by what the board gives now, with a limit on drags and on characters. Dividing by the present rate makes the answer depend on where the board stands.
- **Idleoneer** always gives the same answer (fixed seed, 12 restarts of 400,000 steps), takes useless changes back out, calls a board good when the gain is under 1%, can join four loose Excogia pieces, and counts the EXP of characters at the makers. IdleonToolbox works by time (1 to 30 s, answers differ), offers plans for 1, 4, 10, 20 and unlimited drags at once, never joins loose pieces, and does not count the makers' EXP.
- **Side columns** are a separate step in both: a better Small cog of the same kind. Which kind to hold is left to the player.
- **A Jewel Cog takes 6 waiting Ulti Cogs, not 5.** Found here first, then confirmed in the game's code.
- A lead that was **not checked**: Idleoneer says the totals after a map load are worked out before the inventory is counted, and that the first drag works them out again.

### Minehead, compared

Read for #540 on 2026-12-24: Idleoneer's scripts, IdleonToolbox at `e0840eadb4`, idleon-advisor at `4af7fdd80a`, two guides and the wiki. Our facts are in [minehead.md](../game-data/minehead.md); how our planner differs is in ADR 0073 and 0074.

- **Only Idleoneer calculates how to play.** It plays simulated games, by the same rules as the game's code on every point compared, and picks one number of safe tiles after which to attack, or attacks when the Hit kills. It can also play 1 or 2 tiles a Turn until the last life. That number does not look at Blocks, lives, HP left or what the Turn has shown.
- **Worth taking from it**: the same seeds for every candidate; one simulated game with endless HP answers for every HP, as long as the way of playing ignores the HP left; base damage only scales the result, so a new one needs no new games.
- **How it buys**: the most gain per cost for **one** Opponent, over at most 30 days. A currency upgrade must bring back twice its cost within the plan. It says itself that a route is "not a proof". It leaves out several wins in a day, the worth of rewards and how long a game takes.
- **IdleonToolbox** has the formulas, alerts for tries left and for a currency upgrade that can be paid, and the costs ahead. It has no rules of a game and no advice on play.
- **The guides' upgrade orders rest on no numbers**, but for one right claim: a level of Base Damage II is worth three of Base Damage I.
- **"One tile, then attack" is right early only** (worked out in #540). More tiles pay once the combo per tile (Big Hit Combos and square 146) is about as large as the share of Depth Charges.
- **"Wait until all Golden Tiles show" works only with very few**: a Turn marks about 2, and shows all of 4 in 7 to 10% of Turns (worked out in #540).
- **They disagree** on Golden Tiles: the guides open plain tiles first, Idleoneer the Golden ones, and neither gives numbers for it.
- **Wrong against the game's code**: the button that shows a Depth Charge breaks with 20, 35, 50, 65, then 70%, not 25% (idleon-advisor, and the game's own text); Sushi bonus 16 makes upgrades 50% cheaper, not 60% (Games Finder); there are 32 Opponents, not 23 (DigitalTQ's text).

Not found: a Minehead thread on Reddit or Steam. Discord was not read.

### Alchemy, compared

Read for #635 on 2026-12-25: Idleoneer's scripts, IdleonToolbox at `e0840eadb4`, AutoReview at `e6d213fce1`, idleon-advisor at `323c868ab5`, and guides through a page summarizer. Our formulas come from the game's code (#633, #634); what we do instead is in #638 to #642 and ADR 0100.

**Nobody ranks Bubbles by gain per price.** What each ranks Alchemy by:

| Tool           | Bubbles                                                                                        | Prisma bubbles                                                        | Vials                                            | Sigils                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| Idleoneer      | Furthest from one share of the highest value (75% at first), or fewest levels left to it       | For one character, the largest relative gain of any one of its totals | **unknown**                                      | No order; shows when each tier is reached                                      |
| IdleonToolbox  | A table with the same share (75%), sorted by the column you pick                               | **unknown**                                                           | No order; an alert when a level can be paid      | No order; an alert when a full one waits                                       |
| AutoReview     | The only order with levels: tiers for about half of them, from 10% to 99% of the highest value | **unknown**                                                           | Easiest material first; keeps 10 million of each | The only fixed order, up to the third tier                                     |
| idleon-advisor | AutoReview's tiers, and in a tier the one relatively closest to its goal                       | Games Finder's first five                                             | The one closest to 1 billion of its item first   | AutoReview's, then Pea Pod, then the closest; characters stacked on one or two |
| Games Finder   | Those that gather materials first                                                              | A list in tiers                                                       | **unknown**                                      | No order; rates them under cauldrons and liquids                               |
| DigitalTQ      | **unknown**                                                                                    | A list in tiers                                                       | **unknown**                                      | **unknown**                                                                    |

- **"The same share of the highest value for all" fails for 22 of the 133 Bubbles** (worked out from our formulas). 11 have no highest value, and 11 more reach 75% only at level 200,000, so "lowest share first" would give those every upgrade for ever. The two big tools leave out only the first kind.
- **Which Bubbles come first is opinion.** AutoReview's levels follow from the shares, but not its choice of Bubbles, and idleon-advisor repeats it: one opinion, not two. AutoReview also leaves out a Bubble whose use is over.
- **Particle upgrades: all that speak of them say to use every one each day.** The only target with a number is AutoReview's: Laaarrrryyyy to 501 first. The numbers support that: at 500 each upgrade gives about 2 levels, and at 9,900 only about 10% more. Nobody compares using them with what "Recycled Particle Upgrades" gives for unused ones.
- **The lists of Prisma bubbles share their first five** (Laaarrrryyyy, Diamond Chef, Codfrey Rulz Ok, Severapurple, Multorange) and differ after that. None rests on numbers.
- **Pay 2 Win**: AutoReview buys what has a cap first, then "Player" after each Alchemy level. **Boosts**: Games Finder and idleon-advisor put Speed and Extra first. **Liquids**: Games Finder puts Rate before Cap. No numbers behind any of them.
- **Eight Bargain Tags are enough** (0.75^8 = 0.1001). IdleonToolbox counts them so, and the game's limit is 90% off.
- **Wrong against the game**: 11 characters charge Sigils, not 10 (IdleonToolbox, repeated by idleon-advisor; measured in #641, and Idleoneer has 11); the prisma multiplier stops at x5, not x4 (AutoReview).
- A lead that was **not checked**: AutoReview and idleon-advisor say that dropping several items quickly goes past the day's number of Vial attempts.

Not found: a Reddit or Steam thread on which Bubbles get the Particle upgrades. Discord was not read.

## IdleonToolbox

<https://idleontoolbox.com>, source <https://github.com/Morta1/IdleonToolbox>, by Morta1. The usual first stop: a parser for nearly every feature (`parsers/`) and the game's tables (`data/website-data/`), with tests against live Saves for some. Our parsers cite it often.

GPL-3.0: read it, do not copy it. Its Research optimizer scores the rate at the end of the time and leaves out squares 68 and 125 (ADR 0056, #363). It picks the active character by its own rule, which chose the wrong one on the owner's Save (#363): check that before you trust a number that depends on worn gear.

## Corgan's Research optimizer

<https://corgan.github.io/idleon-research-optimizer/research-optimizer-v2.html>, source <https://github.com/Corgan/idleon-research-optimizer>. Its licence names Jonathan Rock, all rights reserved, for "educational review" only: take facts, no code.

Readable source with a clear formula file for Research and its multiplier. Its Monocle planner names a useful trap: value a Monocle by the best Glass layout after the level, not today's. It buys only squares that raise Research EXP. The comparison with ours is in [#410](https://github.com/DarkNoriss/IdleonHelper/issues/410#issuecomment-7976450175) and [#412](https://github.com/DarkNoriss/IdleonHelper/issues/412#issuecomment-7976449664).

## idleon-advisor

<https://sharkebu.github.io/idleon-advisor/>, source <https://github.com/sharkebu/idleon-advisor>, by sharkebu. One route through an account, and a page per system on what to do next. GPL-3.0: read it, do not copy it.

Its game data comes from IdleonToolbox and its Research route names Games Finder, so it is not a second opinion on either. Useful for the order of things, not for formulas. For this page its README and, for #635, its Alchemy rules were read; the rest is from #368. Its order of Bubbles is AutoReview's: [Alchemy, compared](#alchemy-compared).

## Games Finder guides

<https://gameslikefinder.com/article/idleon-research-guide/>. The only order found for the Grid squares that give no EXP, and one of the sources of our Buy order (#368, ADR 0054). It is one author's opinion, calls that part approximate, and leaves out about a third of the squares. The Research link was checked to open; the content is from #368 and #412.

Its [Construction guide](https://gameslikefinder.com/article/idleon-construction-guide/) says to fill the board with Flags first and then boost the characters' EXP. That is about the 96 places of the Cog board; it says nothing on when to stop in the Side columns. It was read through a page summarizer, not word by word.

Its [Minehead guide](https://gameslikefinder.com/article/idleon-minehead-guide/) (updated 2026-10-19) gives an upgrade order that starts with Mine Currency, and advice on play: [Minehead, compared](#minehead-compared). idleon-advisor repeats it. Read through a page summarizer.

Its [Alchemy guide](https://gameslikefinder.com/article/idleon-alchemy-guide/) (updated 2026-09-17) has tables of what it costs to bring a Bubble to a share of its highest value, and no order beyond "those that gather materials first": [Alchemy, compared](#alchemy-compared). Read through a page summarizer.

## DigitalTQ

<https://www.digitaltq.com/wiki/idleon/mr-minehead-guide>, dated 2026-10-30. A second guide to Minehead, with base damage first in its upgrade order. No numbers behind it; see [Minehead, compared](#minehead-compared). Read through a page summarizer. Its [list of Prisma bubbles](https://www.digitaltq.com/wiki/idleon/prisma-bubbles-guide-priority) (2026-10-12) was read the same way: [Alchemy, compared](#alchemy-compared). Of its other pages only those on Kattlekruk's bubbles and the legend talents were read, for #635.

The [IdleOn wiki's page](https://idleon.wiki/wiki/Mr_Minehead's_Depth_Charge) (edited 2026-10-07) has rules and tables of Minehead, and no advice.

## AutoReview

Source <https://github.com/TwoSpookyBoos/IdleOnAutoReviewBot>, read at `e6d213fce1` (`mysite/w3/buildings.py`, `mysite/consts/progression_tiers.py`). No licence found: read it, copy nothing.

It has the only ranking of **Buildings** for the Trimmed slots: a goal level for each, in tiers. Why its towers stop at 70, 90 and 40 is not stated. idleon-advisor gives the same goals, most likely from there (`guess`), so they are not two opinions. Past the goals, idleon-advisor and the Injector take the quickest level first.

It also has the only order of **Bubbles** with levels, one of **Vials** and one of **Sigils** (`mysite/w2/alchemy_*.py`): [Alchemy, compared](#alchemy-compared).

## Cogstruction and the Injector

[Cogstruction](https://github.com/automorphis/Cogstruction) lays a Cog board with a genetic algorithm from Cogs typed in. Abandoned by its author, and from before Excogia; only its README was read.

[Idleon-Injector](https://github.com/Idleon-Injector/Idleon-Injector) is a cheat menu: do not run it. Only the texts of its pull requests [#529](https://github.com/Idleon-Injector/Idleon-Injector/pull/529) and [#141](https://github.com/Idleon-Injector/Idleon-Injector/pull/141) were read. Good behaviour to take from it: it rebuilds a board only when something changed, leaves Cogs that make no difference in place, and keeps the 8th Build slot free once the Yellow Jellyfish is unlocked.

## Adding a tool

Add a row and a section with the same facts: what it is, who runs it, what it covers, how current it is, its licence, and the date you checked. Write what you did not check as **unknown**.
