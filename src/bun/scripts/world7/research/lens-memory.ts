// What the `lenses` mode has done in the game and a Save cannot show yet, kept
// while the app runs (#411, #788): where the Lenses are during a Run, and for
// the Runs after it only when the last drag was sent. The rate read on screen is
// published for the page and the alerts, and no Run goes by it.

import {
  lensSum,
  type ResearchAccount,
} from "../../../../shared/research/rules";
import type { Lens } from "../../../../types/research";
import type { ResearchRate } from "../../../../types/scripts";
import { createSaveAge, SAVE_TRAVEL_MS } from "../../_shared/save-age";

/** After the last drag. The Lenses are the account's, whichever character
 *  dragged them. */
type Drags = {
  lenses: Lens[];
  at: number;
  /** False from a drag until its check, when the Lens may be anywhere, and in
   *  every later Run. */
  sure: boolean;
};
export const createLensMemory = (
  publish: (rate: ResearchRate) => void = () => {}
) => {
  let drags: Drags | null = null;

  return {
    /** A Run begins: where an earlier one left the Lenses is for a newer Save to
     *  say. Until then they may lie there. */
    newRun: (): void => {
      drags = drags && { ...drags, sure: false };
    },
    /** After a Game restart (#457): the drags may be lost. */
    forgetGame: (): void => {
      drags = null;
    },
    /** Until when a Save can show what was done in the game. */
    builtAt: createSaveAge(),
    /** Where the account's Lenses are; not sure when only a newer Save can
     *  tell. */
    lenses: (saved: {
      lenses: Lens[];
      builtAt: number;
    }): { lenses: Lens[]; sure: boolean } => {
      return drags === null || saved.builtAt > drags.at + SAVE_TRAVEL_MS
        ? { lenses: saved.lenses, sure: true }
        : drags;
    },
    /** When the last drag was sent; 0 for none. */
    sentAt: (): number => drags?.at ?? 0,
    /** The first time a Save can show the last drag. */
    shownFrom: (): number => (drags === null ? 0 : drags.at + SAVE_TRAVEL_MS),
    /** A drag is about to be sent (`sure` false), or was checked. */
    dragged: (lenses: Lens[], now: number, sure: boolean): void => {
      drags = { lenses, at: now, sure };
    },
    /** The total rate read on screen with these Lenses. */
    readRate: (
      character: number,
      account: ResearchAccount,
      perHour: number,
      now: number
    ): void => {
      const lenses = lensSum(account).value;
      if (lenses <= 0) {
        return;
      }
      publish({ character, perHour, multiplier: perHour / lenses, at: now });
    },
  };
};

export type LensMemory = ReturnType<typeof createLensMemory>;
