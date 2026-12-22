# Research: how Observations are found, and what that costs a Script (#366)

For wayfinder ticket #366 of map #362. Raw material for `docs/game-data/research.md`.

Sources: **code** = the installed game's `N.js` (`app.asar` dated 2026-12-20). **Save** = the supervisor's Local save, read-only. **live** = seen in the Game window on 2026-12-22, 18:52 to 18:58, with posted background input. No Observation roll was used. Points are Frame coordinates (960x572).

## Short answer

1. **Finding is cheap in clicks and slow in days.** 26 of 29 open Observations are found. The other three need about 38 rolls on average, about 4 days at 9 rolls a day.
2. **The character does not have to stand near the sparkles.** They only have to be on screen. No distance check exists (code).
3. **Travel is easy for 41 of 43**: their maps are points on the world map. The other two are already found here.
4. **The hard part is getting the sparkles into view.** Of the three missing ones, only Observation 27 was in view on arrival. 26 and 28 were not seen.
5. **The panel shown on hover is the Target to use**, not the sparkles, which are animated and did not match a template.

## How a roll works (code)

- On map load, sparkles appear for each Observation that belongs to this map, is not found, and is open at the **active character's** Research level.
- A roll happens when the mouse button is **released** over the sparkles. It does not matter where it was pressed, so a drag that ends there also rolls.
- It needs a roll left, no menu open and no attack selected.
- The roll is a whole number from the lowest to the highest roll, both included, each as likely. It finds the Observation when it is **at least** the needed roll.
- A miss blocks the next roll for 750 ms. A find plays for about 4.7 s and then the sparkles are gone.
- The code asks for a local save after every roll, hit or miss. So the result should reach the Local save soon, unlike a Lens move. Not tested.

### The range, and Smart Eye

| | Value here | Made of |
|---|---|---|
| Lowest | 2 | 1 + Smart Eye + Mastery 1 |
| Highest | 105 | 100 + level of square 51 + Sushi 30 + Jelly 12 + Mastery 6 |
| Rolls a day | 9 | 3 + level of square 90 + 3 x Event 35 + Sushi 2 |

- **Smart Eye** (square 31, level 3 here) adds `min(misses x level, 25 x level)` to the lowest roll: 3 per miss, at most 75. The square's Grid shape does not change this.
- The misses are counted in `OptLacc[514]`, 0 here. The count carries over to other Observations and other days, and only a find sets it to 0.
- Squares 31, 51 and 90 are all at their maximum here (3, 4, 4). No more rolls or range can be bought on the grid.

### Rolls needed (highest 105, Smart Eye 3, from 0 misses)

| Needed roll | Rolls on average | Days at 9 | Found within 9 rolls | within 18 | within 27 |
|---|---|---|---|---|---|
| 100 | 12.0 | 1.3 | 46% | 78% | 95% |
| 101 | 13.6 | 1.5 | 40% | 71% | 92% |
| 102 | 15.8 | 1.8 | 33% | 63% | 87% |
| 103 | 19.0 | 2.1 | 26% | 52% | 78% |
| 104 | 24.9 | 2.8 | 18% | 38% | 63% |
| 105 | 40.6 | 4.5 | 9% | 21% | 39% |

Missing here: 26 and 27 (roll 100) and 28 (roll 101): 12.0 + 12.0 + 13.6 = **37.7 rolls, 4.2 days**. The order does not change the total, because each find starts the count again.

### When rolls come back

- They are **set** to the daily number, not added to it. Unused rolls are lost, and several days away give one day's rolls.
- It happens when `TimeAway.ShopRestock` (seconds left) reaches 0, together with the shops. While the game is open this counts down on the game's own clock, which can run slow (#364), so the hour can drift. The Save gives the time left.
- One in-game dialogue ("I just reset your daily Research Observation Attempts!") also resets them. What triggers it is **unknown**.

## Getting there

- **MAP, the world's tab, the map's point, TELEPORT `(316,464)`.** All four trips worked first time, and "Selected Map" showed the right name each time.
- World tab: `(38, 86 + 32 * (7 - world))`. Map point: `MapDetails[map][2] + (15, 47)`. A click counts within 30 px (code). Checked on maps 311, 315, 163 and 263.
- The point is there only if a portal to that map is open **for the active character** (`KillsLeft2Advance`), and some maps also need several characters past a gate. All maps of the missing three are open here.
- **Maps 69 and 70** (Observations 13 and 17) have no point. They are entered by portal from maps 64 and 67. Both are found here; another account would have to walk.
- **Cost**: one teleport each way. 737 before, 4 spent, and this account gets dozens a day (code).
- **Nothing in the app does this today** beyond opening the map and the teleport to the World 7 town.

## Seeing and clicking the sparkles

- The sparkles sit at a fixed place on the map: screen = map position - camera + 32 in y (the title bar). The camera follows the character and stops at the map's edges. So **yes, the camera moves them**.
- **Observation 27 (map 163)**: in view on arrival at about `(455,265)` (`01`). Map x is 453, so the camera was at the left edge.
- **Observation 26 (map 311)**: not seen from the left end to the right end of the platform the character arrived on (`03`). By its x it should then have been at about 798. **Guess**: it is above the view, near the cave.
- **Observation 28 (map 315)**: not seen on arrival (`04`), and hovering down its column showed nothing. **Guess**: also above the view. The "Message from Lava" notice covered part of that area.
- **Hovering works in the background and costs no roll** (`02`): a posted mouse move (the `scroll` Probe) shows a panel with the Observation's number (one higher than ours), the needed roll and the rolls left. It showed `#28`, `100+` and `9`. That confirms #363's 9 rolls.
- **Targets**: the panel's title matched at over 0.9999 on later hover Frames and at 0.55 without the panel (`tpl-observation-panel.png`; it holds only the word, not the number). A template of the sparkles matched only its own Frame (0.52 to 0.62 on others), also with a white filter.
- So a Script can hover where the sparkles should be, look for the panel, and only then click. It must never end a click or drag there by accident.
- A real click was not tested, since it would use a roll.

## What moving the character costs

- **Its gains stop for the time away.** The AFK target is whatever the character last targeted, so on a fighting map with AUTO on it becomes that map's monster. If the game closes there, the time away counts for that map.
- **Getting back**: teleport to the old map and restore AUTO. Done here: back on map 263 fighting, about 5.5 minutes after leaving, most of it spent looking.
- A trip to a known place should take well under a minute: about 7 s each way plus about a second per roll (estimate).
- **AUTO keeps its state over a teleport**: it stayed on after the first and off after the next three. #365 noted that each teleport turns it off. So read it, do not assume.
- **Surviving**: this character stood idle on all three maps at full HP. A weaker one was not tested.
- **Research itself loses nothing**: it is paid on any map (#364).
- Sharing: the trip leaves the Sushi Station's town, so it cannot run during its Auto.

## All 43 Observations

Index from 0; the game shows one more. "Level" is what a Lens on it needs. It opens by the count in #363, which is a separate rule.

| # | Observation | Level | Roll | Map | World map point | Sparkles (map x, y) |
|---|---|---|---|---|---|---|
| 0 | Bored Tree | 1 | 1 | 14 Valley Of The Beans | W1 (652,267) | 553, 484 |
| 1 | Shopping Oyseter | 3 | 30 | 300 Shimmerfin Grove | W7 (271,119) | 1462, 795 |
| 2 | Bridge Plank | 5 | 50 | 51 Jar Bridge | W2 (403,235) | 658, 342 |
| 3 | Carrot Patch | 6 | 60 | 24 Vegetable Patch | W1 (685,316) | 1173, 355 |
| 4 | Salty Seawebs | 8 | 70 | 301 Refraction Bend | W7 (308,133) | 993, 708 |
| 5 | Dogbone Tombstone | 10 | 75 | 27 Encroaching Forest Villas | W1 (560,380) | 551, 337 |
| 6 | Ominous Signage | 11 | 80 | 19 Winding Willows | W1 (770,303) | 46, 632 |
| 7 | Canyon Pointerino | 13 | 82 | 59 Pincer Plateau | W2 (525,239) | 611, 458 |
| 8 | Corange Coral | 15 | 85 | 302 Doodle Reef | W7 (230,143) | 1325, 406 |
| 9 | Oasis Erosion | 17 | 90 | 73 The Oasis | W2 (457,255) | 585, 415 |
| 10 | Barnacle Brothers | 20 | 92 | 304 Barnacle Curb | W7 (217,188) | 298, 581 |
| 11 | Green Shallowrock | 22 | 93 | 303 Seaweed Street | W7 (285,189) | 278, 661 |
| 12 | Broken Spacerocks | 24 | 93 | 154 Outskirts of Fallstar Isle | W4 (529,319) | 450, 199 |
| 13 | Meenie Cactus | 27 | 94 | 69 Mummy Memorial | **none** | 102, 335 |
| 14 | Coraltree Branch | 30 | 95 | 305 Balloon Bay | W7 (241,250) | 155, 345 |
| 15 | Useless Anchor | 31 | 95 | 61 Deepwater Docks | W2 (242,262) | 590, 169 |
| 16 | Oboe Coral Trio | 34 | 96 | 308 Puffpuff Overpass | W7 (379,165) | 1117, 744 |
| 17 | Spadespire | 37 | 96 | 70 Heaty Hole | **none** | 670, 563 |
| 18 | Seaswept Ruins | 40 | 97 | 307 Plastic Basin | W7 (412,195) | 316, 173 |
| 19 | Tetrino Stones | 42 | 97 | 65 Djonnuttown | W2 (747,306) | 1061, 200 |
| 20 | Stalagtite | 45 | 97 | 118 Inside the Igloo | W3 (309,395) | 696, 159 |
| 21 | OG Secret Rock | 48 | 98 | 64 Sands of Time | W2 (755,228) | 222, 577 |
| 22 | Happy Piggy | 50 | 98 | 157 Jelly Cube Bridge | W4 (296,281) | 476, 249 |
| 23 | Treeception | 52 | 99 | 18 Hollowed Trunk | W1 (780,216) | 327, 508 |
| 24 | Keymaster | 55 | 100 | 12 Slip Slidy Ledges | W1 (269,270) | 729, 797 |
| 25 | Space Drip | 57 | 100 | 159 Standstill Plains | W4 (329,198) | 1297, 267 |
| 26 **missing** | Coralcave Coral | 60 | 100 | 311 Coralcave Outskirts | W7 (450,122) | 1278, 447 |
| 27 **missing** | Unblinking Eye | 63 | 100 | 163 Enclave of Eyes | W4 (701,154) | 453, 410 |
| 28 **missing** | Monster Decoy | 66 | 101 | 315 Deep End of the Koipond | W7 (367,308) | 604, 365 |
| 29 | Standard Stump | 70 | 101 | 16 Jungle Perimeter | W1 (722,283) | 271, 366 |
| 30 | Big Ol Reef | 72 | 101 | 309 Pinpoint Summit | W7 (372,124) | 320, 892 |
| 31 | Oasis Palm | 74 | 101 | 53 Dessert Dunes | W2 (520,324) | 500, 222 |
| 32 | Stalagmite | 76 | 102 | 110 Waterlogged Entrance | W3 (713,255) | 749, 570 |
| 33 | Rope Lamp | 78 | 102 | 62 The Ring | W2 (581,177) | 233, 256 |
| 34 | Unremarkable Rock | 80 | 102 | 312 Coralcave Perimeter | W7 (416,98) | 500, 783 |
| 35 | Standard Mine | 82 | 103 | 316 Minefield | W7 (471,288) | 439, 481 |
| 36 | Ancient Chainrope | 84 | 103 | 11 Echoing Egress | W1 (371,255) | 544, 543 |
| 37 | Birchtree Bitty | 87 | 104 | 17 Birch Enclave | W1 (687,217) | 496, 260 |
| 38 | Unreachable Grate | 90 | 104 | 15 Rats Nest | W1 (516,183) | 843, 966 |
| 39 | Genuine Deadwood | 92 | 104 | 26 Forest Outskirts | W1 (642,346) | 223, 341 |
| 40 | Rifty Crystals | 94 | 105 | 166 The Rift | W4 (833,97) | 643, 378 |
| 41 | Pirate Flag | 97 | 105 | 316 Minefield | W7 (471,288) | 1744, 287 |
| 42 | Happy Tree | 100 | 105 | 1 Spore Meadows | W1 (618,237) | 763, 274 |

## Not answered

- Where the sparkles of 26 and 28 show, and how to bring the character there: by climbing, by arriving through another portal, or by letting AUTO roam.
- A real roll in the background, and how fast its result reaches the Local save.
- The two maps without a point on the world map.

## State left

Map 263, AUTO on, fighting, as before. Rolls 9, misses 0. Four teleports spent. The dev app was stopped.
