# The world map and the character's way

Where a character is, and which maps the world map can teleport it to. Every Script that leaves a map needs both (ADR 0118), an **Observation trip** first of all (ADR 0055), and every Script that works in the World 7 town needs to know whether a teleport is safe (ADR 0111). Parser: `parseWhereabouts` in `src/parsers/whereabouts.ts`; the rule for which maps are open is `src/shared/world-map/reach.ts`; the game's own tables of every map and its portals are in `src/shared/world-map/maps.ts`. A Script asks `createTravel` in `src/bun/scripts/game-nav/travel.ts`.

## Sources

- **N.js**: the installed game's code (file dated 2026-12-20), read 2026-12-23 (`CanWeEnterPortal`, the world map's menu, `SceneTransitions`, `MapDispName`, `MapDetails`) and again 2026-12-29 for every map: how the world map builds its list of open maps (`_MapsUnlocked`), how it opens (`_event_Map`) and how it writes its title.
- **Known Save**: a real Save of 2026-12-23, 11 characters; the Sample Save carries its `KLA_<char>`, `CurrentMap_<char>` and `BuffsActive_<char>`.
- **Frames**: the world map of the active character, Worlds 6 and 7, 2026-12-22.
- **Live, 2026-12-29** (ADR 0118): 14 teleports to maps of all seven worlds, and 13 clicks on points the rule below has closed for that character; the game agreed each time.

## Keys

| Key                                                | Type / unit   | Meaning                                                                                                                                             | How we know                                                                                          | Confidence | Checked    |
| -------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| `CurrentMap_<char>`                                | int           | The number of the map the character is on, or was on when last saved                                                                                | N.js; 300 while the active character stood in Shimmerfin Grove                                       | verified   | 2026-12-23 |
| `KLA_<char>[m][p]`                                 | number, kills | Kills the character still needs on map `m` for its portal `p` (`KillsLeft2Advance`). Below 1 the portal is open; it goes far below 0 as kills go on | N.js; the 41 points of Worlds 6 and 7 that are lit or grey on screen are just those these rules give | verified   | 2026-12-23 |
| `KLA_<char>[m][p]` for a portal that needs nothing | number        | 0. The game also reads a missing entry as 0, so as open                                                                                             | N.js                                                                                                 | game code  | 2026-12-23 |
| `OptLacc[265]`                                     | int           | 1 once Grand Owl Perch (map 42) is open                                                                                                             | N.js; the map was open with it set (live)                                                            | game code  | 2026-12-29 |
| `OptLacc[266]`                                     | int           | 1 once The Oasis (map 73) is open                                                                                                                   | N.js                                                                                                 | game code  | 2026-12-23 |
| `Lv0_0[0]`                                         | int, level    | The first character's class level. Above 16, Pet Park (map 41) is open to every character                                                           | N.js; the map was open with it set (live)                                                            | game code  | 2026-12-29 |
| `Dream[2]`                                         | number        | 1 or more once Equinox Valley (map 120) is open. What else it counts is **unknown**                                                                 | N.js; the map was open with it set (live)                                                            | game code  | 2026-12-29 |
| `Holes[1][0]`                                      | number        | 1 or more once The Hole (map 216) is open. What else it counts is **unknown**; 20 on the known Save                                                 | N.js; the map was open with it set (live)                                                            | game code  | 2026-12-29 |
| `QuestComplete_<char>.Rift_Ripper1`                | int           | 1 once the quest is done; The Rift (map 166) is open to that character then                                                                         | N.js                                                                                                 | game code  | 2026-12-23 |
| `BuffsActive_<char>[i][0]`                         | int           | The number of a buff that is on: 420 is the Tempest's form, 585 the Arcanist's                                                                      | N.js                                                                                                 | game code  | 2026-12-23 |
| `BuffsActive_<char>[i][1]`, `[2]`                  | number, s     | What is left of it, and how long it lasts in all; the unit is a guess                                                                               | N.js reads `[1]` as what is left; on the known Save `[1]` is always below `[2]`                      | guess      | 2026-12-23 |
| `InventoryOrder_<char>[s]`                         | string        | The item in inventory slot `s`, by the game's own name                                                                                              | N.js                                                                                                 | game code  | 2026-12-23 |

`KLA_<char>` is a JSON string: a list with one entry a map (327), each a list with one number a portal. The other fields of `QuestComplete_<char>` are not mapped. `QuestComplete_<char>`, `InventoryOrder_<char>` and `OptLacc` stay `unknown` in the key index, so the Sample Save carries no one's items or purchases.

## Which maps can be teleported to

From N.js, for the active character. The world map builds this list for the tab it shows, and only a map on it takes a click:

- **A world's tab** is there once portal 0 of the town before it is open: `KLA[0][0]`, `[50][0]`, ... `[250][0]` for Worlds 2 to 7.
- **A map** is open when any portal that leads to it from a map of its own world is open. `PORTALS_TO` has those portals for every map, worked out from `SceneTransitions` as the game does it.
- **More characters**: portal 0 of maps 255 (2), 259 (3), 261 (3), 303 (5), 305 (2), 311 (6), 317 (6), 320 (5), 324 (7) and 325 (11) also needs that many characters with their own kills done. On the known Save map 326 stays grey by this.
- **Always open** with their tab: 0, 6, 50, 51, 54, 100, 101, 102, 150, 200, 250 and 300.
- **By other means**, see the keys: maps 41, 42, 73, 120, 166 and 216 (The Hole also by its portal, 1 of map 203). Map 8 is open once map 15 is.
- **Never**: a map without a point (below), and a map with a point that no portal of its world leads to and nothing else opens: the colosseums and the boss maps 36, 40, 66, 68, 114, 165, 214, 215 and 266.
- **The Tempest's and the Arcanist's forms** (game code) change the rule: their own lists open maps then, and maps 42, 73, 120, 166 and 216 are closed. The app does not read those lists and sends no TELEPORT while buff 420 or 585 is on.
- **`Quest105` in the inventory** (game code): a teleport destroys the item and kills the character. The app sends no TELEPORT then.

The Save lags the game, so this rule says what to expect. What is so is what the world map does: a click on a closed point selects nothing.

## Where a map is on the screen

The world is `floor(map / 50) + 1`, its town the first map of the fifty. `MapDetails[map][2]` is the place on the world map, and the point on the Frame is that plus `(15, 47)`: clicked live for maps 311, 315, 163 and 263 (#366). A map with 9999 there has no point: 69 and 70, for example, which are entered by portal from maps 64 and 67.

How the world map answers a click (game code, partly seen live in #366, #394 and #406):

- Its title is "Current Map: ..." with the map the character is on when nothing is selected or that map is, and "Selected Map: ..." for any other map (game code). So "Current Map: X" is proof that the character is on X, and "Selected Map: T" only that it is not on T. A click on a point selects it; on a closed point it does nothing, and the title stays.
- It opens with nothing selected, on the character's own world, until a tab is clicked. From then until the next map is loaded it opens on the tab clicked last, with that world's town selected (game code; seen live 2026-12-23, #408, twice: "Selected Map: Outer World Town" while the character stood in World 7, then "Selected Map: Shimmerfin Grove"). After a teleport it opened on the character's own map each time.
- Under "Selected Map: T" the map the character is on is told only by selecting it: the title turns to "Current Map". The app tries the one map it expects, by the Save or its last TELEPORT, and says "unknown" when that is not it (`whereAmI` in `src/bun/scripts/game-nav/teleport.ts`).
- The point of the map the character is on is drawn with another glyph than an open one, and the character's own picture stands above it (game code). The app does not read either. The picture can cover a letter of the title: one unread letter still names one map, for every map of the table (#797).
- A click on a tab that is not shown shows that world and selects its town. A click on the tab already shown **teleports** to the map that is selected, and so does a click on the point that is already selected.
- A teleport to the World 7 town from map 301, the map next to it, ends at the right end of the town, with the Research desk out of view to the left (seen live 2026-12-23, #413, twice). From map 305 and from World 6 the desk was in view (seen live, #411).
- Escape closes it. Once it stayed open through at least five Escapes (#810: one Run's log and a Frame after it, 2026-12-29); why is unknown. `guess`: a click on MAP closes the open world map. In the Run after that one, two more Escapes did nothing, then came a click on MAP, and the next Escape opened the game menu, so nothing was open by then; the closing itself was not seen. MAP stays in view on the open world map.
- The icon of the character stands on its map's point and can reach under the title: with an Arcane Cultist in Shimmerfin Grove its hat lies in the last two rows that the title is read on, and one "m" does not read (one Frame, #797, #810).
- The shown tab is bright, the others are darkened by 40.
- The World 7 tab is the top one and World 1 the lowest, 32 pixels apart. A character with fewer worlds has its highest one at the top.

## Open questions

1. Which maps the forms of the Tempest and the Arcanist open (`Compass[2]` and `Tess[0]` by the game's code, not read by the app).
2. Whether the Save is ever written while a character is between two maps, and what `CurrentMap_<char>` holds then.
3. Whether `QuestComplete_<char>.Rift_Ripper1` is all that opens The Rift: the world map reads a flag of its own for it, not followed to its source on 2026-12-29.
4. Maps 41, 42, 73, 120, 166 and 216 were open on the one Save tried and took a teleport (seen live 2026-12-29, ADR 0118): none was seen closed against its key.
