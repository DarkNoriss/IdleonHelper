# One travel helper tells the map and teleports

_Closes the navigation part that #797 and the "Selected Map" point of #795 were parked for._

Until now the table of maps, the rule for which of them are open and the teleport by the world map were Research's: built for the **Observation trip**, with the portals of only the maps a trip stops at. No **Script** could ask "which map is the character on", and the check "is it on this map" said "elsewhere" whenever the world map opened with another world's town selected.

The owner asked for one helper for every **Script**:

> it will have all maps in the game mapped, and should have a way to detect where we are on which map, so other scripts can use it to teleport to desired map (only teleport not walking around), and confirm they are there

## The decision

`createTravel` in `src/bun/scripts/game-nav/travel.ts` is what a **Script** asks: `whereAmI`, `isOn`, `shouldReach` and `goTo`. The tables under it are the game's, for every map (`src/shared/world-map/`).

**The Save says what to expect, the world map says what is so.**

- From the **Save**: how many tabs the world map has, which maps should be open to the active character (the game's own rule, `canReach`), and whether a teleport would harm it. Maps are open per character, and a player may not have every world: both are in the Save's kills left for each portal.
- From the screen: where the character is. The Save lags by minutes, so its `CurrentMap` is only the first guess. The world map's title "Current Map: X" is the proof; the game writes it only for the map the character is on.
- A map the Save has closed is still tried, with a log line: a click on a closed point selects nothing, so nothing is lost, and the Save may be behind.

**`goTo` sends one TELEPORT at most and then looks.** It answers "arrived" only when the world map, opened anew, names the map as the current one. A TELEPORT that was sent and not confirmed is "elsewhere" or "unconfirmed", never "arrived".

**It only teleports.** A map without a point on the world map is "closed" to it. Walking from a neighbouring map is each **Script**'s own, as the Research desk's is.

**It does not touch AUTO.** A **Script** that works on a map still goes by `goAway` (ADR 0111), which sees to AUTO and to the panels.

## Considered

- **Tell the map from the Save alone.** Rejected: it is minutes old, and a **Script** that just teleported would read where it was.
- **Tell the map from the picture of the map itself** (a template for each of some 250 maps). Rejected: the world map already names it in letters the app reads, for every map.
- **Read the marker on the character's own point**, to tell the map under a title that names another one selected. Left out: it needs glyph images that are not cut yet. Until then such a title gives "unknown" unless the character is where it is expected.

## Consequences

- `lookOnMap` now selects the map asked for under a title that names a third one, so it no longer says "elsewhere" for a character that is there. This sends clicks on the world map, never a TELEPORT.
- A title with one letter unread still names its map (#797).
- Research's trip rules import the shared rule; nothing of Research's behaviour was meant to change but those two reads.
- The Sushi Station, Minehead and Research still go to the town by `goAway`. Moving them onto `createTravel` is not done here.

## Not verified

Built without the game. The world map's behaviour on opening and its title are from the game's code and the Frames of #408; maps 41, 42, 120 and 216 and every map outside Worlds 4, 6 and 7 were never clicked live. Whether the read gives exactly one "?" for a letter that a character's picture covers is from one Frame (#797).
