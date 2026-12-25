# What the Alchemy screens look like to the Game, and how they take input

For [#636](https://github.com/DarkNoriss/IdleonHelper/issues/636), map [#632](https://github.com/DarkNoriss/IdleonHelper/issues/632).

A second sitting, 05:09 to 05:12 the same day, opened the other panels ([#654](https://github.com/DarkNoriss/IdleonHelper/issues/654)). It is in [The panels](#the-panels-second-sitting); what it changed above is marked #654. A third one, 16:57 to 16:59, looked at [a sigil](#a-sigil-third-sitting) and at [the liquid shop](#the-liquid-shop-third-sitting).

Marks: **seen** = live on 2026-12-25, 04:44 to 04:52 local time, one sitting, on the fighting map The Glowing Underbelly with AUTO on. **code** = `N.js` of the installed game (`app.asar` of 2026-12-20), not tried live. **unknown** = neither.

Points are Frame points (960 x 572). **Frame y = game y + 32**; x is the same.

Nothing was bought, dragged, assigned or picked. The Saves of 04:47:37 and 04:53:48 hold the same bubble levels, vials, places of the characters, particles, Particle upgrades left and prisma. Only what grows by itself grew.

The same holds for the second sitting: the Saves of 05:08:47 and 05:14:28 hold the same bubble levels, vials, places, cauldron and liquid upgrade levels, sigil tiers, particles, Particle upgrades left, prisma and storage. Only liquid, stored progress and sigil charge grew. The same again for the third, by the Saves of 16:55:42 and 17:02:05, and also for the Bargain Tags held and all that was bought in the shop.

## The way in and out

- **Seen, twice:** CODEX (714, 537), the QUIK REF tab, ALCHEMY (460, 347). No trip, no teleport. AUTO stayed on, and the character went on fighting on the same map. The game kept Quick Ref open both times, so the click on its tab was not needed or tried.
- The ATTACKS case of `construction/way-in.ts` did not come up. Only this one map was tried.
- The Codex panel has DAILY GIFTS at its bottom left, about (404 to 510, 452 to 490). Keep off it.
- **One Escape closes all of Alchemy**, also with a bubble's panel open (seen once with, once without). It does not go back from the panel to the cauldrons. To close only the panel, click the same bubble again or a place outside the panel (seen, #654). **EXIT at (741, 70) closes all of Alchemy with one click** (seen once, #654, from the Brewing tab with no panel open). The `alchemy-upgrade` Script of today sends an Escape after each bubble and goes on as if the cauldrons were still open, which does not fit this.

## What stands still

Everything a Script clicks stands still, apart from vials. The brew, steam and glow behind it move.

| Part                                    | Where on the Frame                                                                                      | Source                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------- |
| Tabs: Brewing, Liquid, Vials, Pay 2 Win | (39, 70), (122, 70), (205, 70), (288, 70)                                                               | seen                      |
| EXIT                                    | (741, 70)                                                                                               | seen, clicked once (#654) |
| Bubble page up                          | x 49, 233, 417, 601; y 122                                                                              | seen                      |
| Bubble page down                        | the same x; y 165; not drawn on page 1                                                                  | seen                      |
| Page dots, 8 a cauldron                 | x 19, 203, 386, 569; page 1 at y 179, 10 px up for each page                                            | seen                      |
| Particle button, with a bubble open     | (644, 65); reacts at 600 to 686, 44 to 87                                                               | seen, area from code      |
| Character list                          | 793 to 952, from y 46, 69 px each, 6 a page                                                             | seen, area from code      |
| Character pages                         | back (812, 475), on (933, 475); "PAGE n" between them                                                   | seen                      |
| Liquid shelf pages                      | back (221, 240), on (561, 240); 2 pages here                                                            | seen                      |
| Vials                                   | they move sideways by a drag or the slider at the bottom                                                | code; the slider was seen |
| Sigils (on the Pay 2 Win tab)           | 2 rows of 12, 18 to 516, 366 to 444, 42 px each                                                         | seen, area from code      |
| Pay 2 Win upgrade buttons               | cauldrons 240 to 327, liquids 508 to 595, vials 684 to 771, y 267 to 313; player 677 to 764, 427 to 473 | code                      |

A bubble has its fixed place on its page, not in a straight column. A click takes the nearest bubble within 50 px (code).

**The open bubble's panel** is 352 x 224 and stands beside its column. Its corner in game coordinates (code; the first was seen):

| Column  | Corner x | Corner y                                   |
| ------- | -------- | ------------------------------------------ |
| Power   | 194      | the bubble's y - 30, kept within 70 to 219 |
| Quicc   | 378      | the same                                   |
| High-IQ | 62       | the same                                   |
| Kazam   | 246      | the same                                   |

From the corner: upgrade button 254 to 334, 160 to 205; prisma USE 151 to 199, 169 to 196. The panel never covers the bubble that was clicked, so **the click that opens it cannot hit a button in it**. It does cover bubbles of other columns. A click on one of those lands in the panel.

## What can be read

- **Which tab is open:** the picked tab is bright. V at (9, 52), (92, 52), (175, 52), (258, 52) was 195 when picked and 118 when not, on every read.
- **The page of each cauldron:** the one dot with colour. All four read off one Frame, 32 points, never misread in 244 clicks. 8 dots are drawn but only 7 pages can be reached (code: the page index stops at 6; seen: 4 clicks on page 7 did nothing).
- **With a bubble open (seen by eye; no glyphs were cut and no text read was tried):** name, bonus, level, each cost as "have/need", prisma fragments as "n/10", and at the top "Alternate Particle Upgrades Left: n" with particles and liquid as "have/need". All amounts are shortened (`3.47T`, `2.11K`), so a small price does not show in what is left. **The level and the count of Particle upgrades left are whole numbers**: these two are the read-back for an upgrade. A long level runs to the panel's edge.
- **Without a panel no level is on the screen.** Reading a level takes one click per bubble.
- **"Cannot afford":** the short cost is **red**, the others stay white, and the normal button is **grey** instead of green (seen on 4 bubbles, #654; `frames/price-short.png`, `frames/upgrade-button-short.png`). The Particle button does not follow the normal one: it stayed green over a grey normal button. Its own second picture, when particles, liquid or upgrades left are short, is code only: nothing was short for it. The green one is `frames/particle-button.png`.
- **Sigils:** the tier shows as the frame colour of each sigil. Progress shows only in the panel of a picked sigil (see [A sigil](#a-sigil-third-sitting)).
- **Who works where:** the character list says it in words, "SIGIL 21", six at a time.
- **Vial attempts left:** in words at the top of the Vials tab.

**The loot log is drawn over Alchemy** while the character fights: about (5 to 220, 435 to 485). It covers the left end of the first cauldron's bar, the lower left of the first liquid cauldron, and the text and skip counters under the sigils. Do not read there on a fighting map.

## Input

- **Page arrows, 10 ms hold, one click at a time, 200 ms before the first look:** 240 of 240 turns moved exactly one page. None turned two, none was lost. In 232 the first look showed it, in 8 it took one or two looks more. So Alchemy did not show Construction's double turn at 10 ms. An 80 ms click was not tried, so this does not say it would be safe.
- An up arrow turns only when the first bubble of the next page is found (code).
- **The page is kept in the Save** (`CauldronInfo[7]`, 0 to 6), and also when the screen is closed (seen).
- **Tabs, 80 ms click:** 6 clicks, none lost. Of the 4 that were timed, 3 showed within 100 ms. Pay 2 Win took 1.1 s, so wait for it with a read.
- Shelf and character arrows: one click each way, each moved one page.
- **Holding repeats an upgrade (code only):** with a bubble open, each frame with the mouse down counts, wherever it is. Past 30 frames, if the mouse is over the normal or the Particle button, it buys. The next one comes after 8 frames, then 7, and so on down to one every frame. The release buys once more, so a hold of just over 30 frames buys twice. At 60 frames a second (guess) 30 frames are 0.5 s. A game that stalls draws fewer frames, so a short click stays one purchase.

## The panels (second sitting)

Live on 2026-12-25, 05:09 to 05:12, same map, AUTO on, every click held for 10 ms and one Frame about 0.8 s after it. 27 clicks, no other input.

**Before any click on a cauldron, liquid, vial or sigil, the code was read for what that click can spend** (`_event_pressed`, `_event_released`, `_event_2`, `_event_3`):

- The click that opens a panel only picks. Spending needs a click inside a button of the panel. The game sets the panel's corner in the same release, and which handler runs first is **unknown**, so the place of the click must not lie on a button of the panel it opens.
- **Vials**: the button is never within reach of the vial that opens it. The one clicked was at its top level too.
- **Liquids**: for the first one the button is far from it. The others were not worked out click by click.
- **Cauldrons: the first one is safe anywhere. For the second, third and fourth the BREW button of the new panel lies over the cauldron that was clicked**: x 277 to 357, 461 to 541 and 645 to 725, Frame y about 411 to 456. Whether a click there also brews is unknown; click such a cauldron outside that range.
- **Sigils**: a click only picks or drops the pick. With one picked, a click on a character moves it.

### Bubbles

| What was done                                          | What showed                                            |
| ------------------------------------------------------ | ------------------------------------------------------ |
| Another bubble of the same cauldron, with a panel open | The panel **switched** directly                        |
| The same bubble a second time                          | The panel **closed**, Alchemy stayed open              |
| (757, 440), outside the panel and away from any bubble | The panel **closed**, Alchemy stayed open (3 of 3)     |
| Power's page arrow, with a High-IQ panel open          | The page **turned and the panel closed**, in one click |

- One panel was opened in each cauldron. All four look the same; the title, the LEVEL sign and the level have the cauldron's colour (orange, green, purple, yellow). They stood where the code puts them.
- **The top of a bubble with a World 6 item has no Particle part at all** (seen on Farquad Force): the "No Bubble Left Behind" sign stays there. By the code the same holds for Bits and for a first cost under 100M. So "no Particle button" is a third state beside green and short.
- **A prisma bubble's panel has no fragments and no USE** (seen on Codfrey Rulz Ok).
- A level of five digits reaches both edges of its column (12005 ran from x 490 to 585 in a panel that ends at 588).

### A cauldron

Clicked at (125, 440), closed by a second click there. Panel corner (288, 219) in the game, (288, 251) on the Frame.

- Title, a bar with "have/need" (shortened) and a round counter at its left end, "n/HR", "New n%", 8 places for characters (4 locked here), Bubble and Boost with the picked one bright, and BREW. The bar was not full and BREW was grey.
- Above it, "Tap Players to assign them", and white hands at the six characters. **With a cauldron's panel open a click on a character moves it.**
- Whole numbers: the counter (`guess`: full bars that wait).

### A liquid

Clicked at (120, 440), closed by a second click there. Panel corner (149, 219) in the game.

- Title, "have/cap" (shortened), "n/HR", 4 places for characters (1 locked here), CAP and RATE each with its level and "have/need" (shortened), and DECANT. Nothing was picked, and DECANT was grey.
- Whole numbers: the levels of CAP and RATE.
- No sign asked for characters. By the code a click on one moves it all the same.

### A vial

Clicked at (72, 238), closed by a second click there. The vials had not moved.

- Title, what it gives, costs, LEVEL and UPGRADE: the same panel as a bubble's, with an orange title and no prisma part.
- At the top level each cost reads "MAX LV" in yellow and the button is grey. A vial that can still rise was not opened.
- Whole numbers: the level.

### A sigil (third sitting)

**A click sent right after the tab opens is late, not lost** (one try of each):

| When the click was sent                           | The panel showed                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| 3 s after the Pay 2 Win tab opened, at (249, 387) | on the first Frame, taken 0.13 to 0.26 s after the click                |
| as soon as the tab read as picked, at (249, 429)  | not on the Frame of 0.55 to 0.81 s, but on the next one, 0.81 to 1.07 s |

Both panels then stayed for the 5 s that were watched. This fits the second sitting: there (249, 429) was clicked about 0.5 s after the tab, no panel showed 0.8 s later, and a second click at 1.3 s left none. The likely reason (`guess`): the first click showed late, and the second dropped the pick again.

For a Script: read until the panel shows, for clearly more than 1.1 s, before it calls a click lost. **Never send a second click on the same sigil blindly**: it drops the pick. Why the game is slow there is unknown.

- **Place:** 255 x 148, beside the sigil, as the code says. Corner on the Frame: x = 57 + 42 x column, less 296 for columns 6 to 11; y = 333 for the upper row and 356 for the lower one. Seen for column 5 in both rows, at (267, 333) and (267, 356).
- **What it shows:** the sigil's picture, its name, a bar with "have/need", the bonus, and 4 places for characters. A sigil at the top tier says "MAXED" in place of the numbers (seen on one). On the other, "have" was written in full, to the unit, and "need" as `60,000M`.
- **Is one picked:** the panel is dark blue, HSV about (113, 233, 68) at (280, 440), (510, 440) and (400, 470) for column 5. Without it these points were (152, 129, 117) twice and (0, 0, 93).
- **Closing:** a second click on the same sigil, tried twice. The first Frame after it still showed the panel, the next one did not (taken 0.28 to 0.54 s and 0.65 to 0.92 s after the click).
- **Do not click a place with a character in it:** by the code that takes the character off. The places are at corner + 16 to 230, + 80 to 151. The panel covers at most the last 3 px of the sigil that opened it.
- **The character list counts sigils from 1, the Save from 0** (code, and the Save beside the Frame): Duster Studs is `117.x` in the Save's jobs and "SIGIL 18" in the list.

### The liquid shop (third sitting)

The shelf is always drawn on the Liquid tab; the shop has no panel of its own. A click on an item opens that item's panel.

**What can spend (code):** the purchase has one caller, in `_event_2`. It needs an item's panel to be open and a click inside its button. The Bargain Tag's place lies outside that button, whichever handler runs first.

- **Shelf:** 3 x 3 items, each 98 x 88, from (254, 107) on the Frame. The Bargain Tag is the middle one of the upper row on page 2: click (401, 151). A second click there closes the panel (seen once).
- **Its panel:** corner (448, 102) on the Frame, 352 x 224. Title, what it does, "COSTS" with "have/need" for liquid 2 and liquid 3, "Deposit In" with Chest and Items, and PURCHASE.
- **PURCHASE** reacts at (702 to 782, 262 to 307) on the Frame. By the code one click buys one; whether on the press or on the release was not checked. It was not clicked. It was green; how it looks when a liquid is short was not seen.
- **Tags held:** the text says "Next upgrade is 25% off!". By the code that is `min(90, 100 x (1 - 0.75^n))`, rounded to a tenth, with n = `OptionsListAccount[62]`. The Save had n = 1, so it is the discount of the tags **held**, not of the next one to buy. With none held it should read 0% (code).
- **Tags bought today** are not shown as a number, only through the price. They are `CauldronInfo[10][10]`, which was 0 while one tag was held: a tag kept from an earlier day still counts, and the price starts again at 1 + 1.

## Speed on the fighting map

One look for one Target, medians:

| When                       | Median        | Range      |
| -------------------------- | ------------- | ---------- |
| Before, no panel, fighting | 264 ms        | 258 to 271 |
| Right after Alchemy opened | 266 ms        | 192 to 784 |
| Each tab                   | 264 to 272 ms | 238 to 278 |
| A bubble's panel open      | 265 ms        | 258 to 273 |
| After, no panel            | 266 ms        | 256 to 282 |

- The open panel makes no difference. A look for 11 Targets took 443 to 595 ms, a `readSlots` of tab points under 100 ms.
- One slow look (784 ms) came right after opening. No read failed.
- There is no reading in a town from this sitting to compare with.

## Not seen

- A sigil's panel on the right half (columns 6 to 11), and a character sent to a sigil.
- A purchase in the liquid shop: how the panel changes after it, and PURCHASE when a liquid is short.
- The Particle button when particles, liquid or the upgrades left are short.
- BREW, DECANT and a vial's UPGRADE when they can be used, and a vial below its top level.
- Entry from any other map, and with ATTACKS open.
- Whether a held button really repeats at the rate above.

## Frames

`frames/` holds crops of the controls only, without names or amounts: the four tab states, pages 1 to 7 of the bubbles (the strip from (0, 98), 640 x 90), both pages of the shelf arrows and of the character arrows, EXIT, both upgrade buttons and the grey prisma USE. From the second sitting: the title strip of a bubble's panel in each cauldron, the grey normal button, the end of a red price, the top without a Particle part, the cauldron's title and BREW, DECANT, and the vial's title and top-level part. From the third: the head of both sigil panels, the hint without a pick, the Bargain Tag on its shelf, and the head and the button of its panel. The whole Frames show the account's amounts and stay on the machine.
