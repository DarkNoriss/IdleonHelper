// The way home of a Research Run that was cut off because the game froze (#457,
// #461). Only the Run knows the character's own map and whether AUTO was on,
// and the next one would take the trip's map for home. So both are kept for
// its Queue item, unless the player stops it or goes on with another character.

import { mapName } from "./away";

export type WayHome = {
  /** The active character's number; null when the Save did not say. */
  readonly character: number | null;
  /** Its own map, and where it is brought: another one when the world map
   *  cannot teleport there. */
  readonly map: number;
  readonly end: number;
  /** AUTO before the Run. */
  readonly auto: "on" | "off";
  /** For the log: where the character is now, or between which two maps. */
  readonly place: () => string;
};

/** What a mode tells of its way, once it knows it can go home. */
export type WayHomeOfRun = {
  /** Before the first input that has to be undone. */
  leaves: (way: WayHome) => void;
  /** The character is on its map again, with AUTO as it was. */
  back: () => void;
};

/** What a mode gets from the Run around it. */
export type BackFromBefore = {
  wayHome?: WayHomeOfRun;
  /** The map this Run has already brought the character to: the Save may not
   *  show it yet. */
  broughtTo?: number;
};

export const leftText = ({ place, map, auto }: WayHome): string =>
  `the character was left on ${place()}: its own map is ${mapName(map)}, and AUTO was ${auto}`;

export const createWayHomes = (
  /** The items in the Queue now. */
  queue: () => readonly { itemId: string }[]
) => {
  /** Of the Runs in progress, by Queue item. */
  const away = new Map<string, WayHome>();
  /** Of the Runs that were cut off and start over. */
  const kept = new Map<string, WayHome>();
  /** An item the player took out of the Queue keeps nothing. */
  const keptNow = (): Map<string, WayHome> => {
    const queued = new Set(queue().map(({ itemId }) => itemId));
    for (const itemId of kept.keys()) {
      if (!queued.has(itemId)) {
        kept.delete(itemId);
      }
    }
    return kept;
  };
  return {
    /** A Run starts: takes over what its item kept. It is kept again only
     *  when this Run is cut off too, so a player's stop drops it. */
    take: (itemId: string): WayHome | null => {
      const way = kept.get(itemId) ?? null;
      kept.delete(itemId);
      if (way !== null) {
        away.set(itemId, way);
      }
      return way;
    },
    ofRun: (itemId: string): WayHomeOfRun => ({
      leaves: (way) => {
        away.set(itemId, way);
      },
      back: () => {
        away.delete(itemId);
      },
    }),
    /** A Run was cut off. */
    cutOff: (itemId: string, startsOver: boolean): void => {
      const way = away.get(itemId);
      away.delete(itemId);
      if (way !== undefined && startsOver) {
        kept.set(itemId, way);
      }
    },
    /** Drops every way home kept, and returns them. */
    drop: (): WayHome[] => {
      const dropped = [...keptNow().values()];
      kept.clear();
      return dropped;
    },
    /** Whether a Queue item keeps a way home. */
    isKept: (): boolean => keptNow().size > 0,
  } as const;
};
