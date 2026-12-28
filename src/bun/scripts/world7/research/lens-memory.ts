// What the `lenses` mode has done and measured in the game, kept while the app
// runs (#411): where the Lenses are until a Save can show it, what a stopped
// Run left undone, and the Research multiplier the screen gave.

import {
  lensSum,
  type PlacedLens,
  type ResearchAccount,
} from "../../../../shared/research/rules";
import type { Lens } from "../../../../types/research";
import type { ResearchRate } from "../../../../types/scripts";
import { createSaveAge, SAVE_TRAVEL_MS } from "../../_shared/save-age";

/** A layout left undone longer ago is planned anew. */
const LEFT_OVER_MS = 24 * 60 * 60_000;

/** After the last drag. The Lenses are the account's, whichever character
 *  dragged them. */
type Drags = {
  lenses: Lens[];
  at: number;
  /** False from a drag until its check: the Lens may be anywhere. */
  sure: boolean;
};
type Undone = { character: number; layout: PlacedLens[]; at: number };

/** What the Research multiplier belongs to, beside the Lenses. */
const basisOf = ({
  level,
  squares,
  observations,
  bonuses,
}: ResearchAccount): string =>
  JSON.stringify([
    level,
    squares.map((square) => [square.level, square.shape]),
    observations.map(({ found, insightLevel }) => [found, insightLevel]),
    Object.entries(bonuses).sort(([a], [b]) => a.localeCompare(b)),
  ]);

export const createLensMemory = (
  publish: (rate: ResearchRate) => void = () => {}
) => {
  let drags: Drags | null = null;
  let undone: Undone | null = null;
  /** By character, each kept when another one plays (#757): their gear is part
   *  of the multiplier (ADR 0051). */
  const measured = new Map<number, { of: string; multiplier: number }>();

  return {
    /** After a Game restart (#457): the drags may be lost. The layout left
     *  undone is a plan, and the multiplier is checked on screen before use. */
    forgetGame: (): void => {
      drags = null;
    },
    /** Until when a Save can show what was done in the game. */
    builtAt: createSaveAge(),
    /** Where the character's Lenses are; not sure when only a newer Save can
     *  tell. */
    lenses: (saved: {
      lenses: Lens[];
      builtAt: number;
    }): { lenses: Lens[]; sure: boolean } => {
      return drags === null || saved.builtAt > drags.at + SAVE_TRAVEL_MS
        ? { lenses: saved.lenses, sure: true }
        : drags;
    },
    /** The first time a Save can show the last drag. */
    shownFrom: (): number => (drags === null ? 0 : drags.at + SAVE_TRAVEL_MS),
    undone: (character: number, now: number): PlacedLens[] | null =>
      undone?.character === character && now - undone.at < LEFT_OVER_MS
        ? undone.layout
        : null,
    /** The multiplier last read on screen; null when the account is not the
     *  one it was read on. */
    multiplier: (
      character: number,
      account: ResearchAccount
    ): number | null => {
      const own = measured.get(character);
      return own?.of === basisOf(account) ? own.multiplier : null;
    },
    /** Why `multiplier` has none, for the log. */
    whyNoRate: (character: number): string =>
      measured.has(character)
        ? "the Research level, a Grid square or an Insight level changed since the last read"
        : measured.size > 0
          ? "it was read with another character only, and the multiplier is each character's own"
          : "none was read since the app started",
    startsOn: (character: number, layout: PlacedLens[], now: number): void => {
      undone = { character, layout, at: now };
    },
    /** A drag is about to be sent (`sure` false), or was checked. */
    dragged: (lenses: Lens[], now: number, sure: boolean): void => {
      drags = { lenses, at: now, sure };
    },
    finished: (character: number): void => {
      if (undone?.character === character) {
        undone = null;
      }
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
      const multiplier = perHour / lenses;
      measured.set(character, { of: basisOf(account), multiplier });
      publish({ character, perHour, multiplier, at: now });
    },
  };
};

export type LensMemory = ReturnType<typeof createLensMemory>;
