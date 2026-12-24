/**
 * The Spare places: how many are free, and how many of those stay free.
 * @see docs/game-data/construction.md#spare-places
 */
import type { ConstructionSave } from "@/types/construction-save";

/** Days of Small cogs that must find a place, should nobody come by. */
const DAYS_OF_SMALL_COGS = 2;
/** To move Cogs around in. */
const PLACES_TO_MOVE_IN = 4;

/** The free places among those proven usable. More can be free past them, and
 *  where a place cannot be read. */
export const freeSparePlaces = ({
  sparePlaces,
  sparePlacesUsable: usable,
}: Pick<ConstructionSave, "sparePlaces" | "sparePlacesUsable">): {
  atLeast: number;
  atMost: number;
} => {
  const proven = sparePlaces.slice(0, usable.atLeast);
  return {
    atLeast: proven.filter(({ cog }) => cog === "empty").length,
    atMost: (usable.exact ? proven : sparePlaces).filter(
      ({ cog }) => cog === "empty" || cog === null
    ).length,
  };
};

/** How many Spare places collecting leaves free (#472); null while the Save
 *  does not say how many Small cogs come a day. */
export const sparePlacesKeptFree = ({
  smallCogsADay,
}: Pick<ConstructionSave["daily"], "smallCogsADay">): number | null =>
  smallCogsADay === null
    ? null
    : DAYS_OF_SMALL_COGS * smallCogsADay + PLACES_TO_MOVE_IN;
