import { GAME_MAPS, type GameMap } from "../world-map/maps";
/**
 * The maps the Observations are on.
 * @see docs/game-data/world-map.md
 */
import { OBSERVATIONS } from "./tables";

export type ObservationMap = GameMap & {
  /** For a map without a point: the map whose portal leads to it. */
  portalFrom: string | null;
};

/** The maps without a point, and the map whose portal leads to each. */
const ENTERED_FROM: ReadonlyMap<number, number> = new Map([
  [69, 64],
  [70, 67],
]);

const nameOf = (map: number | undefined): string | null =>
  GAME_MAPS.get(map ?? -1)?.name ?? null;

/** By map number, every map an Observation is on. */
export const OBSERVATION_MAPS: ReadonlyMap<number, ObservationMap> = new Map(
  OBSERVATIONS.flatMap(({ map }) => {
    const details = GAME_MAPS.get(map);
    return details === undefined
      ? []
      : [[map, { ...details, portalFrom: nameOf(ENTERED_FROM.get(map)) }]];
  })
);
