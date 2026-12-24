// What the Construction Script did to the Cogs in the game, kept while the app
// runs until a Save can show it (ADR 0065). The modes share it.

import { SPARE_FROM } from "../../../../shared/construction/rules";
import { newestCount } from "../../../../shared/save-lag";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { JewelCogsSeen } from "../../../../types/scripts";
import { createSaveAge, SAVE_TRAVEL_MS } from "../../_shared/save-age";

type State = {
  /** The last time a Cog was collected; null when none was. */
  changedAt: number | null;
  /** Places of `CogO` with a Cog that no Save has shown. */
  collected: ReadonlySet<number>;
};

const NOTHING: State = { changedAt: null, collected: new Set() };

export const createCogMemory = (
  publish: (seen: JewelCogsSeen | null) => void = () => {}
) => {
  let state = NOTHING;
  let jewelCogs: JewelCogsSeen | null = null;
  const sawJewelCogs = (seen: JewelCogsSeen | null): void => {
    jewelCogs = seen;
    publish(seen);
  };

  return {
    /** Until when a Save can show what was done in the game. */
    builtAt: createSaveAge(),
    /** The first time a Save can show the last change. */
    shownFrom: (): number =>
      state.changedAt === null ? 0 : state.changedAt + SAVE_TRAVEL_MS,
    /** The Save with what was done since: a collected Cog is there, but what
     *  it is, only a later Save tells. */
    withDone: (save: ConstructionSave, builtAt: number): ConstructionSave =>
      state.changedAt === null || builtAt > state.changedAt + SAVE_TRAVEL_MS
        ? save
        : {
            ...save,
            sparePlaces: save.sparePlaces.map((spare) =>
              state.collected.has(spare.place) ? { ...spare, cog: null } : spare
            ),
          },
    collected: (spare: number, now: number): void => {
      state = {
        changedAt: now,
        collected: new Set([...state.collected, SPARE_FROM + spare]),
      };
    },
    /** A Save shows it all: from now on it counts. */
    shown: (builtAt: number): void => {
      if (
        state.changedAt !== null &&
        builtAt > state.changedAt + SAVE_TRAVEL_MS
      ) {
        state = NOTHING;
      }
    },
    /** The Jewel Cogs left today, by the newer of the two. */
    jewelCogsLeft: (saved: {
      left: number | null;
      at: number | null;
    }): number | null => newestCount(jewelCogs, saved),
    sawJewelCogs,
    /** After a Game restart (#457) what was done may be lost. */
    forgetGame: (): void => {
      state = NOTHING;
      if (jewelCogs !== null) {
        sawJewelCogs(null);
      }
    },
  };
};

export type CogMemory = ReturnType<typeof createCogMemory>;
