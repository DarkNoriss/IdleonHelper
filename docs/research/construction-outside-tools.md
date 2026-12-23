# Research: how Idleoneer, other tools and players optimize Construction

Research for wayfinder ticket #467 (map #462). What is new here goes into `docs/agents/outside-tools.md` in the build.

## Sources and versions

All read on 2026-12-23. No tool was run and none got a Save, so **how good or how fast any of them is stays unknown**.

- **Idleoneer** ([optimizer](https://idleoneer.com/w3/construction/optimizer), [cog board](https://idleoneer.com/w3/construction/cog-board), [buildings](https://idleoneer.com/w3/construction/buildings)): "Game model v1.27", release of 2026-12-21. The scripts `plan.worker-BN4XKDfW.js`, `plan-input-vhOSsGNd.js`, `cog-board-DwmIY42B.js`, `OptimizerPage-BnlM6QU7.js`, `CogBoardPage-Bw_bWjkm.js`, `shelf-*.js`, `BuildingsPage-*.js`. No licence: facts only.
- **IdleonToolbox** (ITB) at `62db782f00` (2026-12-20): `parsers/world-3/constructionOptimizer.ts` (last changed 2026-12-06), `construction.ts`, `components/account/Worlds/World3/Construction/`. GPL-3.0: facts only.
- **AutoReview** ([TwoSpookyBoos/IdleOnAutoReviewBot](https://github.com/TwoSpookyBoos/IdleOnAutoReviewBot)) at `e6d213fce1`: `mysite/w3/buildings.py`, `mysite/consts/progression_tiers.py`. No licence found.
- **idleon-advisor** at `afb50042a7`: `engine/boards/w3.mjs`. GPL-3.0.
- **Cogstruction** ([automorphis/Cogstruction](https://github.com/automorphis/Cogstruction)): last push 2024-01-09, abandoned by its author. GPL-3.0. README only.
- **Idleon-Injector**, a cheat menu: only the texts of pull requests [#529](https://github.com/Idleon-Injector/Idleon-Injector/pull/529) (2026-12-17) and [#141](https://github.com/Idleon-Injector/Idleon-Injector/pull/141) (2026-11-20).
- **Guides**: [Games Finder](https://gameslikefinder.com/article/idleon-construction-guide/) (updated 2026-08-18), [DigitalTQ](https://www.digitaltq.com/wiki/idleon/construction-refinery-guide) (2026-04-16), the [wiki](https://idleon.wiki/wiki/Construction) (edited 2026-11-09; its last 5% was not read), [BananaMonkeyTaco's Full Guide](https://docs.google.com/document/d/18BpkkUGPSznTOvEMenognPllGvjTchAkcvHUKqrcu64/mobilebasic) (undated, "updated for Elite Class Builds", so old; its last fifth was not read). The guides were read through a page summarizer, not word by word.
- **N.js** of the installed game (2026-12-20), for one check.

Not found or not readable: any Reddit thread on this, and a [Chinese guide](https://www.bilibili.com/read/cv33666110/) that sits behind a bot check.

## Short answer

1. **Nobody has solved our question.** Every tool lays the board for one rate, or for weights the player types. None puts a value on a new Cog slot, on time, or on build rate against EXP. None says how far into the Side columns Flags still pay.
2. **The two serious optimizers work alike**: simulated annealing over swaps, each rate divided by what the board gives now, a limit on drags and on characters, run in a worker. We can copy that shape with our own code.
3. **Side columns are a separate, simple step in both**: only better Small cogs of the same kind are proposed. Which kind to hold is left to the player.
4. **Guides agree on "Flags first, then EXP"**, but all of that is about the 96 board places, which are open on this account. It is no support for finishing the Side columns.
5. **The only ranking for Trimmed slots** is AutoReview's. This account is past nearly all of its goals. For what remains the tools fall back to "quickest first", which agrees with #464.
6. **A Jewel Cog needs 6 Ulti Cogs waiting, not 5.** #465 has this wrong; see [below](#correction-to-465).

## The two optimizers

| | Idleoneer | IdleonToolbox |
|---|---|---|
| Goals | Build rate, Flaggy rate, board EXP percent, Player EXP per hour, or a mix | Build rate, Player EXP, or a mix. No Flaggy-only goal on the page |
| Mix | Weighted mean of `new / present` per rate. Default 60 build, 30 Flaggy, 10 board EXP, 0 Player EXP | The same. Default 1 : 1 : 1 (build, Player EXP, Flaggy) |
| A rate that is 0 now | Measured against what all Cogs give unboosted | Divided by 1e-6, so it swamps the others |
| Other rates in a single goal | Break ties | Ignored |
| Search | Annealing, 12 restarts of 400,000 steps, two of them from a greedy board and the present one, then best swaps until none helps. Fixed seed: the same answer every time | Annealing from the present board, by time: 1, 3 (default), 10 or 30 s. Random: answers differ |
| Characters on the board | Limit, default all. "Leave them where they are" is a choice | Limit, default 2: "Characters on the board stop making cogs" |
| EXP of characters making Cogs | Counted | Not counted, so putting them on the board looks better than it is |
| Drags | Limit, default none; 1, 3, 5, 10, 20 or typed | Plans for 1, 4, 10, 20 and unlimited at once; suggests the cheapest with 95% of the best gain |
| Order of drags | Most valuable first, drags that need each other together; marks where 90% of the gain is reached | Grouped by page of the spare Cogs, so fewer page turns |
| Small gain | Under 1%: says the board is already good and hides the plan | - |
| Useless changes | Taken back out of the plan if the score stays within 0.001% | Swaps of empty places dropped |
| **Excogia** | Can join four loose pieces, move a joined square as a block, or split it | Moves a joined square as a block. Never joins loose pieces, never splits; does not move it when drags are limited |
| **Flags** | Stay where they are. The fill speed with `j` is worked out but not part of any goal | Places with a Flag are not used. `j` is shown, not scored |
| Locked places | Not used | Not used |
| **Side columns** | On the board page, per kind: which spare Small cog beats which | A list of swaps of the same kind; an empty place gets the highest percent of any kind |
| Stored Player cog numbers | Worked out again from the character | EXP worked out again, build and Flaggy rate as saved |

**Lessons for our planner**

- Dividing by the present rate gives a mix without a common unit. Its weakness: the answer depends on where you stand. After each rebuild the "present" moves, so repeated runs can drift. A fixed reference (the best board for each rate alone) would not. This last part is our reasoning, not theirs.
- ITB fills an empty Side column place by the highest percent. Build Small cogs have twice the percent of Flaggy ones and four times that of EXP ones at the same tier, so this always leans to build.
- Both cap the drags. ITB's own comment calls a limited plan "usually most of the gain for a small fraction of the clicking". That is a claim, to be measured in #468.
- With limited drags both start from the best single swaps and then anneal over the **list of swaps**, because two swaps can pay only together. ITB does this in so many words; Idleoneer rejects boards that need too many drags.
- Both re-score the whole board for each step. No cheaper re-scoring was seen.
- Both put an early "greedy" answer beside the best one, which is a cheap check that the search earns its time.
- A lead for #475: Idleoneer says the board's totals after a map load are worked out **before the inventory is counted**, so they are too low until the first drag, or whatever else refreshes the board, works them out again. **Not checked** in the game's code or live. If true, a reading taken before the first drag is no fair "before".

**Older or lesser ones.** Cogstruction is a genetic algorithm (1,000 boards, about 200 rounds, 5 to 15 minutes) that wants the Cogs typed in. No Excogia, no Flaggy boost on characters. Both sites above still export to it. The Injector keeps the board laid for **one** picked rate (default build), rebuilds only when something changed, leaves Cogs that make no difference in place, and can undo a one-time rebuild. Those four are good behaviour for a Script too.

## Which Buildings, and which in the Trimmed slots

**AutoReview**, titled "Priority Tiers for Trimmed Building Slots". With the Rift's Construction Mastery or the Carbon atom:

| Tier | Buildings (goal level) |
|---|---|
| First | Any Building at level 0 |
| SS | 3D Printer (10), Cost Cruncher (60), Automation Arm (5) |
| S | Library (101), Death Note (51), Salt Lick (10), Trapper Drone (20), Boulder Roller (70), Kraken Cosplayer (90), Poisonic Elder (90) |
| A | Chest Space (25), Pulse Mage, Fireball Lobber, Frozone Malone, Party Starter (70), Stormcaller (90), Voidinator (40), Clover, Crescent and Undead Shrine (200) |
| B | Woodular, Isaccian, Crystal, Pantheon, Summereading Shrine (200) |
| C | Atom Collider (200), Primordial Shrine (200) |

At its goal a Building drops: Library, the five basic towers and Voidinator ("scaling is very bad") to C, with new goals of 201 and 240. Kraken, Poisonic and Stormcaller go to A, goal 240. Trapper Drone drops to C at level 20, or when its vial is at 12; Boulder Roller drops to A once Poisonic is at 20.

- **On this account** every first goal is reached. What the list still says: Kraken, Poisonic and Stormcaller first, then Voidinator and the five basic towers. It would not list Isaccian Shrine at all: its shrine goals stop at 200, and the cap here is 310.
- **Why 70, 90 and 40** is not stated. Two of the three fit the game: #464 found that all towers but Voidinator reach their lowest Worship price between about 58 and 70, and Voidinator only at 120. So 40 for Voidinator is not that point.
- **idleon-advisor** gives the same goals (towers 70, the three 90, Voidinator 40, shrines 200), most likely from AutoReview or a common source (**guess**). After them: "whatever is quickest", since every level counts the same in the total and in the Tome. A slow build belongs only in a Trimmed slot; quick ones rotate through the others. With many builds under an hour "salt is the limit, not time".
- **Idleoneer** and **ITB** do not rank. They sort by time or by price.
- **Games Finder**: 3D Printer slots first, then a base of Worship towers, then "account needs". Get every Trimmed slot; on Golden Square, "A" tier in its [Event Shop guide](https://gameslikefinder.com/article/idleon-event-shop-guide/) (2026-12-20).
- **The Injector**: the fastest build first, with High and Low per Building on top and a level to stop at. Keeps slot 8 free once the Yellow Jellyfish is unlocked. Keeps no salts back.
- The wiki and DigitalTQ give no order.

## Flags, build rate or EXP

| Source | Says |
|---|---|
| Games Finder | Fill the whole board with Flags first. "Speed to Flags" Cogs beat Flaggy ones. Then Player EXP boosts around the characters |
| Wiki | No order. EXP Cogs have the largest effect, as the Construction level drives build rate, Flaggy rate and new Cogs |
| DigitalTQ | EXP Cogs are the best: levels raise build rate faster than any Cog |
| BananaMonkeyTaco | EXP Cogs early. The **cheapest** locked places first, four at a time. From about Construction level 80 to 90 turn the whole board to Flaggy rate, with those Cogs around one strong character, and point "Speed to Flags" Cogs at the Flags |
| idleon-advisor | No order. The Side columns come after the 96, each place at least 4 times dearer |

- **"Flags first" is advice for the 96 board places**, where the price is 25 to 2.5e8. None of the guides says when to stop in the Side columns. For #469 and #470 that number has to be our own.
- **"EXP is best" rests on one argument**, a level raises everything, and nobody shows a number. Whether it still holds at level 4,481 is **unknown**; in the formula of #463 speed grows with the level to the power 1.6, so 1% more level is about 1.6% more build rate.
- All of them that sort the Flags say cheapest first.

## Who stands on the board

- Games Finder, DigitalTQ and idleon-advisor: the **Squire** line on the board, everybody else making Cogs. BananaMonkeyTaco adds the Maestro, if its Construction level is higher. That fits #463: beginners and warriors get about 7.7 times the EXP of the others.
- The reason given for few on the board is the Cogs the others make. On this account the makers are as good as full (#465), so that reason is gone. What is left: a character making Cogs still earns EXP, only without boosts from neighbours.
- No source says when to call a character back from the board, or how many a late account should have there.

## Correction to #465

#465 says a click on the Ulti maker gives a Jewel Cog when 5 or more Ulti Cogs wait (`Tower[65] >= 6,250,000`). **It takes 6** (`Tower[65] >= 31,250,000`).

- Idleoneer: "Wait for six Ulti cogs and collect once".
- N.js agrees. The click first takes one Cog off `TowerInfo[62+i]`, and only then asks `4 < CogBuildClaims(3)`. So five must be **left**, as the game's own text says ("while there are 5+ left").
- With exactly 5 waiting, a click gives a plain Ulti Cog and leaves 4.
- For the dashboard (#477): `canCollect` needs `31,250,000`, not `6,250,000`. The worth of the Jewels and the 5 a day do not change. Here an emptied maker has 11 again after a second.

Idleoneer shows the same thing we want on the dashboard: Jewel Cogs left today, when the next is ready, and a warning if no spare place is free.

## What agrees independently

| Claim | Independent sources | Repeats |
|---|---|---|
| Formulas of build rate, Flaggy rate, EXP, shapes, Small cog percents, Side column prices | Our reading of N.js, Idleoneer. ITB probably | idleon-advisor names ITB |
| Place in a Side column does not matter | N.js, Idleoneer, ITB | - |
| Yang Cogs no longer boost the Flaggy rate, Excogia +1.25% build and +20% EXP a piece | N.js, Idleoneer (Excogia only read there) | - |
| Every Trimmed slot is worth getting | Wiki and Games Finder describe the same sources; one fact from the game | idleon-advisor names Games Finder |
| Flags first on the board | Games Finder; the supervisor. BananaMonkeyTaco only from level 80 | - |
| EXP Cogs matter most | Wiki, DigitalTQ, BananaMonkeyTaco early. Same argument, no numbers: count it as one | Games Finder links the wiki |
| Tower goals 70, 90, 40 | AutoReview only | idleon-advisor (**guess**) |
| After the goals, the quickest level first | idleon-advisor, the Injector, #464 | - |
| Six Ulti Cogs for a Jewel | N.js, Idleoneer | - |

Both optimizers use the game's own code as their source, so agreement between them and us shows that three readers read it the same way, not that the running game was measured three times.

## For other tickets

- **#468**: compare our solver with an annealing of about 5 million steps with restarts, and with a list-of-swaps search at 5, 10 and 20 drags. Test repeated runs of a mix for drift.
- **#470**: no outside answer for the goal. The usual answer is weights. The supervisor's "auto should pick" goes beyond every tool read.
- **#471**: use AutoReview's table for accounts below its goals, "cheapest level first" above them.
- **#472**: the Injector leaves Cogs that change nothing in place, waits while the player holds a Cog, and can undo. No tool read trashes by a rule.
- **#474**: join loose Excogia pieces (Idleoneer can), work in a worker, show a greedy answer first, stay put below 1% gain.
- **#475**: order the drags by gain and by page of the spare Cogs. Check the "too low until the first drag" lead.
- **#477**: the correction above.
