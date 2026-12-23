# Outside tools

Idleon calculators, optimizers and guides that other people run. Look here before you work out a formula, a table or a plan for a game feature: one of them has probably done it.

## How to use them here

- **As a lead and a cross-check.** The installed game's code and the running game decide. When a tool disagrees with a [Game-data doc](../game-data/README.md), read the game's code.
- **Take facts, not code.** Formulas and table values are facts about the game: write our own code for them and name the tool as the source, with its commit or the date you read it. This repo has no licence file, so GPL code does not go in either.
- **Never give one a Save, a login or an upload, and never run its code on the Save, without the owner's say.** Reading its pages and source is enough. A Save holds account and purchase data.
- Two tools that agree may share a source. Check before you count them as two.

Everything below was checked on **2026-12-23** by reading pages and source. No tool was run and none was given a Save, so what it shows for a real account is **unknown**. Check the date again before you rely on one: the game updates often.

## Which tool for what

| Tool                                              | Covers                                | Current to                          | Licence                 |
| ------------------------------------------------- | ------------------------------------- | ----------------------------------- | ----------------------- |
| [Idleoneer](#idleoneer)                           | Nearly every feature, with optimizers | Site 2026-12-21, "Game model v1.27" | None found: read only   |
| [IdleonToolbox](#idleontoolbox)                   | Nearly every feature; open source     | Commit of 2026-12-20                | GPL-3.0                 |
| [Corgan's optimizer](#corgans-research-optimizer) | Research, and stats behind it         | Commit of 2026-12-17                | All rights reserved     |
| [idleon-advisor](#idleon-advisor)                 | What to do next, by world             | Commit of 2026-12-22                | GPL-3.0                 |
| [Games Finder](#games-finder-research-guide)      | Research Grid order (a guide)         | 2026-10-19                          | None checked: read only |

The Sushi Station also has a fan Combo optimizer and a wiki page: see the sources of [sushi-station.md](../game-data/sushi-station.md#sources).

## Idleoneer

<https://idleoneer.com>. Who runs it is **unknown**: the site names nobody and links a Discord server. No public repository was found. No licence or terms page was found either, so assume all rights reserved: copy no code, tables or images.

**Reading it.** Without an account most pages show only a description. The logic is in the page's scripts (`/assets/*.js`, minified, but with the game's own names such as `` `Thingies.LoreEpiBon(7)` ``). File names change with each release, so cite the page and the date. Its [patch notes](https://idleoneer.com/patch-notes) are a good list of what a game update changed. It asks for a sign-in to the game account or a Save as JSON: give it neither.

**What it has for features this repo automates or documents**

| Feature                      | Pages                                                                  | What it can help with                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Research                     | `/w7/research/optimizer`, `grid`, `shapes`, `observations`             | Formulas, route and Lens planning, what each Grid shape is worth where                       |
| Sushi Station                | `/w7/sushi/station`, `shop`, `knowledge`, `rewards`                    | Bucks per hour by Slot, which upgrade pays for itself first, Doublers by effect, Shaker odds |
| Alchemy, Arcade              | `/w2/alchemy/bubbles`, `prisma`, `sigils`; `/w2/arcade/shop`           | Costs after discounts, and a ranking of which bubble to make Prisma                          |
| Weekly Battle                | `/w2/weekly-battle/battle`                                             | A search for the picks that beat every difficulty                                            |
| Construction                 | `/w3/construction/optimizer`, `cog-board`                              | Cog placement as drags in order                                                              |
| Trapping                     | `/w3/trapping/traps`, `yields`                                         | Yield by trap and duration, for how often you check in                                       |
| Farming, Summoning           | `/w6/farming/plots`, `market`; `/w6/summoning/battles`, `upgrades`     | Growth and evolution chances, upgrade costs, opponents                                       |
| Emperor                      | `/w6/emperor/showdowns`                                                | HP by showdown, attempts, the next bonus                                                     |
| Compass, Grimoire, Tesseract | `/w6/compass/planner`, `/w6/grimoire/planner`, `/w6/tesseract/planner` | A purchase order for upgrades                                                                |
| Cards                        | `/tools/card-search`                                                   | Card sets and loadouts                                                                       |

It also covers most of the rest of the game (Minehead, Jelly Operator, Spelunking, Clamworks, Sailing, Breeding, Lab, Caverns and more), and `/tools/formulas` shows how some bonuses combine. Only the Research scripts were read closely; the other rows come from the site's own descriptions and page list.

**Research, compared with our formulas.** Read against [research.md](../game-data/research.md#formulas) and `src/shared/research/rules.ts` (#403), the terms agree: Lens EXP, Insight, EXP to level, Grid bonus, points, Lenses, shapes, rolls, AFK rate and the sources of the Research multiplier. What it adds:

- Squares 94 and 112 count new Insight levels and finds only once the Research screen opens. Confirmed in the game's code: [research.md](../game-data/research.md#research).
- Buying square 173 (Divine Design) also changes the lab, meal and lore bonuses in the multiplier. Corgan's code has this too; the game's code was not read for it.
- It plans the shortest time to a level (with points, Lenses, shapes and the daily tournament registration), or the most EXP or Insight over hours you type. Ours looks 30 days ahead again every day (ADR 0056), so its plans are not a target to match.
- It does **not** rank the squares that give no EXP. It groups them by what they raise and by when that counts: always, during an activity, or at the daily reset. It also flags a square whose bonus is already at its cap (69, 71, 111 and 188). That helps to place Grid shapes, not to choose a buy.

## IdleonToolbox

<https://idleontoolbox.com>, source <https://github.com/Morta1/IdleonToolbox>, by Morta1. The usual first stop: a parser for nearly every feature (`parsers/`) and the game's tables (`data/website-data/`), with tests against live Saves for some. Our parsers cite it often.

GPL-3.0: read it, do not copy it. Its Research optimizer scores the rate at the end of the time and leaves out squares 68 and 125 (ADR 0056, #363). It picks the active character by its own rule, which chose the wrong one on the owner's Save (#363): check that before you trust a number that depends on worn gear.

## Corgan's Research optimizer

<https://corgan.github.io/idleon-research-optimizer/research-optimizer-v2.html>, source <https://github.com/Corgan/idleon-research-optimizer>. Its licence names Jonathan Rock, all rights reserved, for "educational review" only: take facts, no code.

Readable source with a clear formula file for Research and its multiplier. Its Monocle planner names a useful trap: value a Monocle by the best Glass layout after the level, not today's. It buys only squares that raise Research EXP. The comparison with ours is in [#410](https://github.com/DarkNoriss/IdleonHelper/issues/410#issuecomment-7976450175) and [#412](https://github.com/DarkNoriss/IdleonHelper/issues/412#issuecomment-7976449664).

## idleon-advisor

<https://sharkebu.github.io/idleon-advisor/>, source <https://github.com/sharkebu/idleon-advisor>, by sharkebu. One route through an account, and a page per system on what to do next. GPL-3.0: read it, do not copy it.

Its game data comes from IdleonToolbox and its Research route names Games Finder, so it is not a second opinion on either. Useful for the order of things, not for formulas. Only its README was read for this page; the rest is from #368.

## Games Finder Research guide

<https://gameslikefinder.com/article/idleon-research-guide/>. The only order found for the Grid squares that give no EXP, and one of the sources of our Buy order (#368, ADR 0054). It is one author's opinion, calls that part approximate, and leaves out about a third of the squares. Its [Minehead guide](https://gameslikefinder.com/article/idleon-minehead-guide/) was used too. The Research link was checked to open; the content is from #368 and #412.

## Adding a tool

Add a row and a section with the same facts: what it is, who runs it, what it covers, how current it is, its licence, and the date you checked. Write what you did not check as **unknown**.
