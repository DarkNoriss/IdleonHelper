/**
 * The rules of an Observation trip (ADR 0055): which maps the active
 * character can be sent to, how an Observation's sparkles come into view, and
 * which Observation goes first. Pure, for the Script and the page's worker.
 * @see docs/game-data/world-map.md
 */
import type { ResearchData } from "@/types/research";
import type { KillsLeft, TravelData } from "@/types/travel";
import { ARRIVALS, type Arrival, LEFT_TO_THE_PLAYER } from "./arrivals";
import { lensSum, openObservations } from "./rules";
import { OBSERVATIONS } from "./tables";
import { PORTALS_TO, townOf, worldOf } from "./world-map";

const WORLDS = 7;
const THE_OASIS = 73;
const THE_RIFT = 166;

/** Always on the world map once its tab is. */
const ALWAYS_OPEN: ReadonlySet<number> = new Set([
  0, 6, 50, 51, 54, 100, 101, 102, 150, 200, 250, 300,
]);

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
export const openWorlds = ({ killsLeft }: TravelData): number => {
  let worlds = 1;
  while (worlds < WORLDS && killsAt(killsLeft, townOf(worlds), 0) <= 0) {
    worlds++;
  }
  return worlds;
};

const isPortalOpen = (
  { killsLeft, killsLeftOfAll }: TravelData,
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

/** Whether the world map can send the active character to a map an
 *  Observation trip stops at. */
export const canReach = (travel: TravelData, map: number): boolean => {
  if (worldOf(map) > openWorlds(travel)) {
    return false;
  }
  if (map === THE_OASIS) {
    return travel.oasisOpen;
  }
  if (map === THE_RIFT) {
    return travel.riftOpen;
  }
  return (
    ALWAYS_OPEN.has(map) ||
    (PORTALS_TO.get(map) ?? []).some(([from, portal]) =>
      isPortalOpen(travel, from, portal)
    )
  );
};

/** How to bring an Observation's sparkles into view: teleport to `stop`, if
 *  there is one, then to `map`; click `walk`, if there is one. */
export type Way = {
  stop: number | null;
  map: number;
  /** The middle of the sparkles on the Frame then. */
  at: Arrival["at"];
  walk: Arrival["at"] | null;
};

/** The way from the map the character is on; null when none is open. */
export const wayTo = (
  travel: TravelData,
  observation: number,
  from: number
): Way | null => {
  const map = OBSERVATIONS[observation]?.map;
  const arrivals = ARRIVALS.get(observation);
  if (map === undefined || !arrivals || !canReach(travel, map)) {
    return null;
  }
  const { inView, hiddenFrom } = arrivals;
  const way = (stop: number | null, { at, walk }: Arrival): Way => ({
    stop,
    map,
    at,
    walk: walk ?? null,
  });
  const isNeighbour = (other: number) =>
    hiddenFrom.includes(other) || inView.some((a) => a.from === other);
  const elsewhere = inView.find((a) => a.from === null);

  if (from !== map) {
    const direct =
      inView.find((a) => a.from === from) ??
      (isNeighbour(from) ? undefined : elsewhere);
    if (direct) {
      return way(null, direct);
    }
  }
  // A town first: nothing attacks the character there.
  for (let world = openWorlds(travel); elsewhere && world >= 1; world--) {
    const town = townOf(world);
    if (town !== from && town !== map && !isNeighbour(town)) {
      return way(town, elsewhere);
    }
  }
  for (const arrival of inView) {
    if (arrival.from !== null && canReach(travel, arrival.from)) {
      return way(arrival.from, arrival);
    }
  }
  return null;
};

/** Why a missing Observation is not on a trip: it is left to the player, its
 *  map is not open, the way that shows the sparkles is not, or they did not
 *  come into view earlier today. */
export type NotOnTrip = "portal" | "panel" | "closed" | "no-way" | "not-seen";

export type MissingOne = {
  observation: number;
  /** The roll that finds it, or any higher one. */
  roll: number;
  map: number;
  /** null when a trip can go for it. */
  notOnTrip: NotOnTrip | null;
};

/** What the Script knows and the Save does not show yet. */
export type TripMemory = {
  /** Sparkles that did not come into view since the last daily reset. */
  notSeen: readonly number[];
  /** Found since the Save was written. */
  found: readonly number[];
};

/** What one Magnifying Glass on it would add; more is better. */
const worthOf = (
  research: ResearchData,
  level: number,
  observation: number
): number =>
  lensSum({
    ...research,
    level,
    exp: 0,
    bonuses: {},
    lenses: [...research.lenses, { kind: "magnifyingGlass", observation }],
  }).value;

/** Every open Observation not found yet, in the order a trip goes for them:
 *  the lowest roll first, then the one that adds more Research EXP. */
export const missingOnes = (
  research: ResearchData,
  travel: TravelData | null,
  { notSeen, found }: TripMemory
): MissingOne[] => {
  const level = research.activeCharacter?.level ?? null;
  if (level === null) {
    return [];
  }
  const open = openObservations({ level, observations: research.observations });
  const reasonFor = (observation: number, map: number): NotOnTrip | null => {
    const left = LEFT_TO_THE_PLAYER.get(observation);
    if (left !== undefined) {
      return left;
    }
    if (travel === null || !canReach(travel, map)) {
      return "closed";
    }
    if (notSeen.includes(observation)) {
      return "not-seen";
    }
    return wayTo(travel, observation, travel.currentMap ?? map) === null
      ? "no-way"
      : null;
  };
  return OBSERVATIONS.slice(0, open)
    .map(({ roll, map }, observation) => ({
      observation,
      roll,
      map,
      notOnTrip: reasonFor(observation, map),
      worth: worthOf(research, level, observation),
    }))
    .filter(
      ({ observation }) =>
        !research.observations[observation]?.found &&
        !found.includes(observation)
    )
    .sort((a, b) => a.roll - b.roll || b.worth - a.worth)
    .map(({ observation, roll, map, notOnTrip }) => ({
      observation,
      roll,
      map,
      notOnTrip,
    }));
};

/** Why there is no trip to make. */
export type NoTrip =
  | "level-unknown"
  | "nothing-missing"
  | "no-rolls"
  | "rolls-unknown"
  | "map-unknown"
  | "teleport-bane"
  | "no-map";

/** What a trip needs to know of the active character. */
export type TripCharacter = {
  /** Its Research level. */
  level: number | null;
  currentMap: number | null;
  carriesTeleportBane: boolean;
};

export const characterOf = (
  { activeCharacter }: ResearchData,
  travel: TravelData | null
): TripCharacter => ({
  level: activeCharacter?.level ?? null,
  currentMap: travel?.currentMap ?? null,
  carriesTeleportBane: travel?.carriesTeleportBane ?? false,
});

/** null when there is a trip to make; `rollsLeft` is the newest count known. */
export const noTripReason = (
  { level, currentMap, carriesTeleportBane }: TripCharacter,
  missing: readonly Pick<MissingOne, "notOnTrip">[],
  rollsLeft: number | null
): NoTrip | null => {
  if (level === null) {
    return "level-unknown";
  }
  if (missing.length === 0) {
    return "nothing-missing";
  }
  if (rollsLeft === null) {
    return "rolls-unknown";
  }
  if (rollsLeft < 1) {
    return "no-rolls";
  }
  if (currentMap === null) {
    return "map-unknown";
  }
  if (carriesTeleportBane) {
    return "teleport-bane";
  }
  return missing.every(({ notOnTrip }) => notOnTrip !== null) ? "no-map" : null;
};

export const NO_TRIP_TEXT: Record<NoTrip, string> = {
  "level-unknown":
    "the Save does not say the active character's Research level",
  "nothing-missing": "no open Observation is missing",
  "no-rolls": "no roll left today",
  "rolls-unknown": "the Save does not say how many rolls are left",
  "map-unknown": "the Save does not say where the active character is",
  "teleport-bane":
    "the character carries an item (Quest105) that kills it when it teleports",
  "no-map": "no map of a missing Observation can be reached now",
};
