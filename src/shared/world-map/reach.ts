/**
 * Which maps the world map can teleport the active character to, by the Save:
 * the game's own rule for the points it lights (N.js, 2026-12-29). The Save
 * lags the game, so a Script takes this for what to expect and the world map
 * for what is so.
 * @see docs/game-data/world-map.md
 */
import type { KillsLeft, Whereabouts } from "@/types/whereabouts";
import { GAME_MAPS, PORTALS_TO, townOf, worldOf, WORLDS } from "./maps";

/** Always on the world map once its tab is. */
const ALWAYS_OPEN: ReadonlySet<number> = new Set([
  0, 6, 50, 51, 54, 100, 101, 102, 150, 200, 250, 300,
]);

/** Maps that something else than a portal opens, and what says so. */
const OPENED_BY: ReadonlyMap<number, (whereabouts: Whereabouts) => boolean> =
  new Map([
    [41, ({ petParkOpen }: Whereabouts) => petParkOpen],
    [42, ({ owlPerchOpen }: Whereabouts) => owlPerchOpen],
    [73, ({ oasisOpen }: Whereabouts) => oasisOpen],
    [120, ({ equinoxOpen }: Whereabouts) => equinoxOpen],
    [166, ({ riftOpen }: Whereabouts) => riftOpen],
    [216, ({ holeOpen }: Whereabouts) => holeOpen],
  ]);

/** Ploppy Sewers is open once Rats Nest is, the map its own portal leads to. */
const PLOPPY_SEWERS = 8;
const RATS_NEST = 15;

/** Portal 0 of these maps also needs this many characters to have done its
 *  kills (`MapMulticharReq`). */
const CHARACTERS_NEEDED: ReadonlyMap<number, number> = new Map([
  [255, 2],
  [259, 3],
  [261, 3],
  [303, 5],
  [305, 2],
  [311, 6],
  [317, 6],
  [320, 5],
  [324, 7],
  [325, 11],
]);

/** One the Save has no number for is open, as the game reads it. */
const killsAt = (kills: KillsLeft, map: number, portal: number): number =>
  kills[map]?.[portal] ?? 0;

/** How many tabs the world map has for the active character: a world's town
 *  opens the next one. */
export const openWorlds = ({ killsLeft }: Whereabouts): number => {
  let worlds = 1;
  while (worlds < WORLDS && killsAt(killsLeft, townOf(worlds), 0) <= 0) {
    worlds++;
  }
  return worlds;
};

const isPortalOpen = (
  { killsLeft, killsLeftOfAll }: Whereabouts,
  map: number,
  portal: number
): boolean => {
  if (killsAt(killsLeft, map, portal) >= 1) {
    return false;
  }
  const needed = portal === 0 ? (CHARACTERS_NEEDED.get(map) ?? 0) : 0;
  return (
    killsLeftOfAll.filter((kills) => killsAt(kills, map, 0) <= 0).length >=
    needed
  );
};

/** Whether the world map can send the active character to a map. A map
 *  without a point never can be: it is entered by a portal. */
export const canReach = (whereabouts: Whereabouts, map: number): boolean => {
  if (!GAME_MAPS.get(map)?.point || worldOf(map) > openWorlds(whereabouts)) {
    return false;
  }
  if (map === PLOPPY_SEWERS) {
    return canReach(whereabouts, RATS_NEST);
  }
  return (
    ALWAYS_OPEN.has(map) ||
    OPENED_BY.get(map)?.(whereabouts) === true ||
    (PORTALS_TO.get(map) ?? []).some(([from, portal]) =>
      isPortalOpen(whereabouts, from, portal)
    )
  );
};

/** Every map the world map can send the active character to, lowest first. */
export const reachableMaps = (whereabouts: Whereabouts): number[] =>
  [...GAME_MAPS.keys()].filter((map) => canReach(whereabouts, map));

/** Why the active character must not teleport at all. */
export type NoTeleport = "teleport-bane" | "in-form";

export const noTeleportReason = ({
  carriesTeleportBane,
  isInForm,
}: Whereabouts): NoTeleport | null => {
  if (carriesTeleportBane) {
    return "teleport-bane";
  }
  return isInForm ? "in-form" : null;
};

export const NO_TELEPORT_TEXT: Record<NoTeleport, string> = {
  "teleport-bane":
    "the character carries an item (Quest105) that kills it when it teleports",
  "in-form":
    "the character is in its Tempest or Arcanist form, which changes the maps it can go to",
};
