# Research: bringing an Observation's sparkles into view, and one real roll (#394)

For wayfinder ticket #394 of map #362. Continues [#366's findings](../research-observations-366/README.md).

**code** = the installed game's `N.js` and scene files (`app.asar` of 2026-12-20). **live** = seen in the Game window on 2026-12-23, 00:46 to 00:57, with posted background input. Points are Frame coordinates (960x572). One Observation roll was used, with the supervisor's yes.

## Short answer

1. **All three missing Observations can be brought into view.** 26 and 27 are in view after the teleport. 28 is in view when the character teleports to map 305 first and to 315 from there.
2. **One rule covers the maps, fed by a small table read from the game's code.** Of 43: 25 by one teleport, 15 through a neighbouring map, 1 by walking, 2 not by teleport at all (13 and 17, no world map point). Only 26, 27 and 28 were checked live.
3. **A posted hover only counts once after a click.** Later hovers are ignored until the next click.
4. **The roll worked in the background**: 39, a miss. The panel showed it about 0.7 s after the click, the Local save within 5 s.
5. **Which maps can be reached is in the Save**: `KLA_<character>`, with a few exceptions below.

## Where a character arrives

- Each map's code sets the arrival by the map the character was on before (`_LastMap`). From a neighbour it is that neighbour's portal, from anywhere else a fixed place (code).
- **This also holds for a teleport** (live, twice: 305 to 315 arrived at the upper portal). So a teleport to the neighbour first chooses the portal. It costs one more teleport.
- The camera then follows the character and stops at the map's edges. With the node heights, the scene's size and the start camera from the code, the place of the sparkles can be worked out beforehand:

| Observation | Worked out | Live |
|---|---|---|
| 26, map 311 | (798, 261) | panel at (801, 250) and (801, 258) |
| 27, map 163 | (453, 213 to 273) | (455, 265) in #366 |
| 28, map 315 from 305 | (604, 307) | hover box centred near (602, 306) |

- The camera rule in short: the view moves until the character is within 30 px of (480, 230) in the game's own coordinates, or (480, 320) on maps 150, 166, 310 and 312. The sparkles are then at map position minus camera, plus 32 in y.
- **Why #366 did not see 26**: probably the character stood in front of it in that Frame, and hovers after the first were ignored (inferred, see below). The guess "above the view" was wrong for 26 and right for 28.

## Walking, when there is no such arrival

- A click on the platform the character stands on, or on the one next to it, walks there. A click about 90 px above the floor did nothing. A click on a rope climbs it. Clicks below y 502 never move the character (code).
- **Live on map 315**: two platform clicks and one rope click took the character from the middle floor to the top in about 13 s with waits. The sparkles of 28 were then in view at the same place.
- Not walked: the lower part of the route from the normal arrival on 315 (8 to 1), and any other map.
- With AUTO on the character walks off by itself, so AUTO must be off for the trip. Letting AUTO roam was not tried and is not needed.
- A click to the right on the top floor of 315 made the character fall off. So a Script clicks nothing in the map area except planned steps and the sparkles.

## Hovering

- The hover box is about 88 x 84 px around the sparkles' centre (live on 28: x 556 to 646, y 264 to 348, give or take 6). An aim that is 30 px off still hits.
- **Only the first posted hover after a click counts** (live: every hover sent after a click registered, about 30 of them; hovers without one were ignored in every try, also after 15 s). The cause is unknown; the Probe sends a mouse wheel message along with the move, which may be it (guess).
- A click on the HP bars at `(280, 540)` before the hover works and does nothing else.
- The panel `tpl-observation-panel.png` matched at over 0.9999 with it and 0.55 without. Its number is one higher than ours.
- The Game seam has no hover. The `scroll` with delta 0 used here does the job; a hover of its own is for the build.

## The roll

On 26, map 311, 2026-12-22T23:55:02Z.

| | On screen | Local save |
|---|---|---|
| Before | `OBSERVATION #27`, `MUST ROLL: 100+`, `ROLLS LEFT: 9` | rolls 9, misses 0 |
| 0 to 0.57 s after the click | unchanged; the number stood still at 102 | |
| 0.67 to 1.14 s | **39 in red**, `ROLLS LEFT: 8` | |
| from 1.2 s | white numbers change again | |
| after 4.8 s | | rolls 8, misses 1, 26 not found |

- **The white number is not a roll.** It changes all the time while the mouse hovers. Only the red one was the roll. So a Script reads `ROLLS LEFT`, not the number.
- A Frame taken in the first half second still shows the old count: wait for the count to go down by one, not for a fixed time.
- 4.8 s is an upper limit; the save was polled.
- **A find was not seen.** By the code the number has another font, the panel is replaced by an animation of about 4.7 s, and the sparkles are gone.
- The next roll needs no new hover: the panel stays while the mouse is there.

## Which maps can be reached

A map has its point on the world map when one of these holds (code):

- it is a portal's target on a map of the same world, and that portal's `KillsLeft2Advance[map][portal]` is under 1. In the cloud Save this should be `KLA_<character>` (by name, not opened here);
- for portal 0 of maps 255, 259, 261, 303, 305, 311, 317, 320, 324 and 325, enough characters must also have opened it (2 to 11, `MapMulticharReq`);
- special ones: 1, 50, 51, 54, 100, 101, 102 and the towns are always there; 73 needs `OptionsListAccount[266]` = 1; 166 needs the quest `Rift_Ripper1` done.

Checked against the World 7 map on screen: the kills rule gives 22 maps, and the one of them that is grey there is 326, whose portal needs 11 characters. An active Tempest or Arcanist form changes the rule (code); a Script should not travel then. The "Selected Map" title stays the check before TELEPORT.

## A character too weak for the map

- **Being hit does not matter**: hovering and rolling have no condition on health or standing (code). This character lost about 1% HP in half a minute on 311.
- **Dying** closes open menus and leaves the character lying where it is; it gets up at the same place after up to 10 minutes (code). The view stays, so rolls should go on (from the code, not seen).
- **Unknown**: whether a dead character can teleport home. A Script that sees the way back fail waits for the respawn and tries again.

## All 43

"In view after" is from the code. The point is where the sparkles should be. "Walk" lists platforms by the game's node numbers (`arrivals.json` has the places); it is the way out when the neighbour map is not reachable yet.

| Observation | Map | In view after | Sparkles on the Frame | Walk from the direct arrival instead |
|---|---|---|---|---|
| 0 Bored Tree | 14 | teleport to 2, then to 14 | (553, 208) | n6 rope 443 n4 rope 527 n3 > n2, x 89 to 259 |
| 1 Shopping Oyseter | 300 | teleport | (694, 343) |  |
| 2 Bridge Plank | 51 | teleport | (370, 374) |  |
| 3 Carrot Patch | 24 | teleport to 19, then to 24 | (597, 254) | n4, x 742 to 967 |
| 4 Salty Seawebs | 301 | teleport, then walk | - | n1 rope 636 n3, x 559 to 1394 |
| 5 Dogbone Tombstone | 27 | teleport | (551, 305) |  |
| 6 Ominous Signage | 19 | teleport to 24, then to 19 | (46, 404) | n2 rope 796 n4, x 522 to 892 |
| 7 Canyon Pointerino | 59 | teleport | (195, 454) |  |
| 8 Corange Coral | 302 | teleport to 301, then to 302 | (845, 277) | n2 rope 425 n1, x 893 to 1088 |
| 9 Oasis Erosion | 73 | teleport | (585, 447) |  |
| 10 Barnacle Brothers | 304 | teleport | (298, 193 to 225) |  |
| 11 Green Shallowrock | 303 | teleport to 304, then to 303 | (278, 401) | n1, x 662 to 712 |
| 12 Broken Spacerocks | 154 | teleport to 155, then to 154 | (450, 231) | n10, x 861 to 881 |
| 13 Meenie Cactus | 69 | no world map point | (102, 367) |  |
| 14 Coraltree Branch | 305 | teleport to 306, then to 305 | (155, 377) | n4 > n3 rope 978 n1, x 565 to 590 |
| 15 Useless Anchor | 61 | teleport | (410 to 470, 201) |  |
| 16 Oboe Coral Trio | 308 | teleport to 307, then to 308 | (769, 388) | n15 > n14, x 683 to 753 |
| 17 Spadespire | 70 | no world map point | (670, 408) |  |
| 18 Seaswept Ruins | 307 | teleport | (316, 75) |  |
| 19 Tetrino Stones | 65 | teleport | (831 to 891, 232) |  |
| 20 Stalagtite | 118 | teleport | (696, 191) |  |
| 21 OG Secret Rock | 64 | teleport to 63, then to 64 | (169, 138) | n1 rope 54 n2, x 5 to 310 |
| 22 Happy Piggy | 157 | teleport | (92, 207) |  |
| 23 Treeception | 18 | teleport | (327, 245) |  |
| 24 Keymaster | 12 | teleport | (729, 377) |  |
| 25 Space Drip | 159 | teleport to 160, then to 159 | (753, 299) | n6 > n3 > n1, x 866 to 1086 |
| 26 Coralcave Coral | 311 | teleport | (798, 261) |  |
| 27 Unblinking Eye | 163 | teleport | (453, 213 to 273) |  |
| 28 Monster Decoy | 315 | teleport to 305, then to 315 | (604, 307) | n8 > n7 > n5 > n4 > n3 > n2 > n1 > n12 > n13 rope 72 n0, x 5 to 375 |
| 29 Standard Stump | 16 | teleport to 14, then to 16 | (192 to 252, 398) | n0, x 680 to 705 |
| 30 Big Ol Reef | 309 | teleport to 308, then to 309 | (40, 248) | n3 > n4 > n5 > n6 > n7 > n8 > n9, x 712 to 752 |
| 31 Oasis Palm | 53 | teleport | (180, 227) |  |
| 32 Stalagmite | 110 | teleport | (749, 374) |  |
| 33 Rope Lamp | 62 | teleport | (233, 92) |  |
| 34 Unremarkable Rock | 312 | teleport | (500, 473) |  |
| 35 Standard Mine | 316 | teleport | (439, 390) |  |
| 36 Ancient Chainrope | 11 | teleport | (439, 313) |  |
| 37 Birchtree Bitty | 17 | teleport | (496, 292) |  |
| 38 Unreachable Grate | 15 | teleport | (843, 489) |  |
| 39 Genuine Deadwood | 26 | teleport to 24, then to 26 | (223, 373) | n3 rope 809 n1, x 388 to 903 |
| 40 Rifty Crystals | 166 | teleport | (259, 305) |  |
| 41 Pirate Flag | 316 | teleport to 317, then to 316 | (784, 189) | n4 rope 177 n7 > n6 > n5, x 1312 to 1477 |
| 42 Happy Tree | 1 | teleport | (763, 306) |  |

## State left

World 7 town (map 300), AUTO off, Sushi Station panel closed: the map and AUTO as found. Rolls 8, misses 1. Teleports: 732 before, 725 by count after the last one. The dev app was stopped.
