# The world map and the character's way

Where a character is, and which maps the world map can teleport it to. An **Observation trip** needs both (ADR 0055), and every Script that works in the World 7 town needs to know whether a teleport is safe (ADR 0111). Parser: `parseWhereabouts` in `src/parsers/whereabouts.ts`; the rules are in `src/shared/research/trip.ts`; the game's own tables of maps and portals are in `src/shared/research/world-map.ts`.

## Sources

- **N.js**: the installed game's code, read 2026-12-23 (`CanWeEnterPortal`, the world map's menu, `SceneTransitions`, `MapDispName`, `MapDetails`).
- **Known Save**: a real Save of 2026-12-23, 11 characters; the Sample Save carries its `KLA_<char>`, `CurrentMap_<char>` and `BuffsActive_<char>`.
- **Frames**: the world map of the active character, Worlds 6 and 7, 2026-12-22.

## Keys

| Key                                                | Type / unit   | Meaning                                                                                                                                             | How we know                                                                                          | Confidence | Checked    |
| -------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| `CurrentMap_<char>`                                | int           | The number of the map the character is on, or was on when last saved                                                                                | N.js; 300 while the active character stood in Shimmerfin Grove                                       | verified   | 2026-12-23 |
| `KLA_<char>[m][p]`                                 | number, kills | Kills the character still needs on map `m` for its portal `p` (`KillsLeft2Advance`). Below 1 the portal is open; it goes far below 0 as kills go on | N.js; the 41 points of Worlds 6 and 7 that are lit or grey on screen are just those these rules give | verified   | 2026-12-23 |
| `KLA_<char>[m][p]` for a portal that needs nothing | number        | 0. The game also reads a missing entry as 0, so as open                                                                                             | N.js                                                                                                 | game code  | 2026-12-23 |
| `OptLacc[266]`                                     | int           | 1 once The Oasis (map 73) is open                                                                                                                   | N.js                                                                                                 | game code  | 2026-12-23 |
| `QuestComplete_<char>.Rift_Ripper1`                | int           | 1 once the quest is done; The Rift (map 166) is open to that character then                                                                         | N.js                                                                                                 | game code  | 2026-12-23 |
| `BuffsActive_<char>[i][0]`                         | int           | The number of a buff that is on: 420 is the Tempest's form, 585 the Arcanist's                                                                      | N.js                                                                                                 | game code  | 2026-12-23 |
| `BuffsActive_<char>[i][1]`, `[2]`                  | number, s     | What is left of it, and how long it lasts in all; the unit is a guess                                                                               | N.js reads `[1]` as what is left; on the known Save `[1]` is always below `[2]`                      | guess      | 2026-12-23 |
| `InventoryOrder_<char>[s]`                         | string        | The item in inventory slot `s`, by the game's own name                                                                                              | N.js                                                                                                 | game code  | 2026-12-23 |

`KLA_<char>` is a JSON string: a list with one entry a map (327), each a list with one number a portal. The other fields of `QuestComplete_<char>` are not mapped. `QuestComplete_<char>`, `InventoryOrder_<char>` and `OptLacc` stay `unknown` in the key index, so the Sample Save carries no one's items or purchases.

## Which maps can be teleported to

From N.js, for the active character:

- **A world's tab** is there once portal 0 of the town before it is open: `KLA[0][0]`, `[50][0]`, ... `[250][0]` for Worlds 2 to 7.
- **A map** is open when any portal that leads to it from its own world is open.
- **More characters**: portal 0 of maps 255 (2), 259 (3), 261 (3), 303 (5), 305 (2), 311 (6), 317 (6), 320 (5), 324 (7) and 325 (11) also needs that many characters with their own kills done. On the known Save map 326 stays grey by this.
- **Always open** with their tab: 0, 6, 50, 51, 54, 100, 101, 102, 150, 200, 250 and 300.
- **By other means**: maps 73 and 166, see the keys. Maps 8, 41, 42, 120 and 216 too, but no trip stops there and the app does not read theirs.
- **The Tempest's and the Arcanist's forms** (game code) change the rule: their own lists open maps then. The app does not read those lists and makes no trip while buff 420 or 585 is on.
- **`Quest105` in the inventory** (game code): a teleport destroys the item and kills the character. The app makes no trip then.

## Where a map is on the screen

The world is `floor(map / 50) + 1`, its town the first map of the fifty. `MapDetails[map][2]` is the place on the world map, and the point on the Frame is that plus `(15, 47)`: clicked live for maps 311, 315, 163 and 263 (#366). A map with 9999 there has no point: 69 and 70, for example, which are entered by portal from maps 64 and 67.

How the world map answers a click (game code, partly seen live in #366, #394 and #406):

- Its title is "Current Map: ..." when nothing else is selected, and "Selected Map: ..." for another map. A click on a point selects it; on a closed point it does nothing, and the title stays.
- Closed and opened again without a teleport, it shows the tab that was shown last, with that world's town selected (seen live 2026-12-23, #408, twice: "Selected Map: Outer World Town" while the character stood in World 7, then "Selected Map: Shimmerfin Grove"). After a teleport it opened on the character's own map each time.
- A click on a tab that is not shown shows that world and selects its town. A click on the tab already shown **teleports** to the map that is selected, and so does a click on the point that is already selected.
- A teleport to the World 7 town from map 301, the map next to it, ends at the right end of the town, with the Research desk out of view to the left (seen live 2026-12-23, #413, twice). From map 305 and from World 6 the desk was in view (seen live, #411).
- Escape closes it. Once it stayed open through at least five Escapes (#810: one Run's log and a Frame after it, 2026-12-29); why is unknown. `guess`: a click on MAP closes the open world map. In the Run after that one, two more Escapes did nothing, then came a click on MAP, and the next Escape opened the game menu, so nothing was open by then; the closing itself was not seen. MAP stays in view on the open world map.
- The icon of the character stands on its map's point and can reach under the title: with an Arcane Cultist in Shimmerfin Grove its hat lies in the last two rows that the title is read on, and one "m" does not read (one Frame, #797, #810).
- The shown tab is bright, the others are darkened by 40.
- The World 7 tab is the top one and World 1 the lowest, 32 pixels apart. A character with fewer worlds has its highest one at the top.

## Open questions

1. Which maps the forms of the Tempest and the Arcanist open (`Compass[2]` and `Tess[0]` by the game's code, not read by the app).
2. Whether the Save is ever written while a character is between two maps, and what `CurrentMap_<char>` holds then.
