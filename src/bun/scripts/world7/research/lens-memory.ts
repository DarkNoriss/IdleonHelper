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
import type { SaveSnapshot } from "../../../save/save-holder";

/** The time a Save may take from the game to the app: one that comes sooner
 *  after a drag may have been written before it. */
export const SAVE_TRAVEL_MS = 10_000;

/** A layout left undone longer ago is planned anew. */
const LEFT_OVER_MS = 24 * 60 * 60_000;

type State = {
  character: number;
  /** After the last drag; null until one was made. */
  drags: {
    lenses: Lens[];
    at: number;
    /** False from a drag until its check: the Lens may be anywhere. */
    sure: boolean;
  } | null;
  undone: { layout: PlacedLens[]; at: number } | null;
  measured: { of: string; multiplier: number } | null;
};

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
  let state: State | null = null;
  /** The game data of the last Save looked at, and when the app first had it. */
  let had: { data: unknown; at: number } | null = null;
  const own = (character: number): State =>
    state?.character === character
      ? state
      : { character, drags: null, undone: null, measured: null };

  return {
    /** After a Game restart (#457): the drags may be lost. The layout left
     *  undone is a plan, and the multiplier is checked on screen before use. */
    forgetGame: (): void => {
      state = state && { ...state, drags: null };
    },
    /** Until when a Save can show what was done in the game: when it was first
     *  built, not received, since an old one can be received again hours later
     *  (#408). The app also builds one again from the same game data, for a
     *  companion update for one, and that shows nothing new. 0 for one from
     *  the cache, whose age is not known. */
    builtAt: ({
      save: { data },
      lastUpdated,
      receivedAt,
      fromCache,
    }: SaveSnapshot): number => {
      // About 1 ms for a real Save.
      if (had === null || !Bun.deepEquals(had.data, data)) {
        had = { data, at: fromCache ? 0 : (lastUpdated ?? receivedAt) };
      }
      return had.at;
    },
    /** Where the character's Lenses are; not sure when only a newer Save can
     *  tell. */
    lenses: (
      character: number,
      saved: { lenses: Lens[]; builtAt: number }
    ): { lenses: Lens[]; sure: boolean } => {
      const { drags } = own(character);
      return drags === null || saved.builtAt > drags.at + SAVE_TRAVEL_MS
        ? { lenses: saved.lenses, sure: true }
        : drags;
    },
    /** The first time a Save can show the last drag. */
    shownFrom: (character: number): number => {
      const { drags } = own(character);
      return drags === null ? 0 : drags.at + SAVE_TRAVEL_MS;
    },
    undone: (character: number, now: number): PlacedLens[] | null => {
      const { undone } = own(character);
      return undone !== null && now - undone.at < LEFT_OVER_MS
        ? undone.layout
        : null;
    },
    /** The multiplier last read on screen; null when the account is not the
     *  one it was read on. */
    multiplier: (
      character: number,
      account: ResearchAccount
    ): number | null => {
      const { measured } = own(character);
      return measured?.of === basisOf(account) ? measured.multiplier : null;
    },
    startsOn: (character: number, layout: PlacedLens[], now: number): void => {
      state = { ...own(character), undone: { layout, at: now } };
    },
    /** A drag is about to be sent (`sure` false), or was checked. */
    dragged: (
      character: number,
      lenses: Lens[],
      now: number,
      sure: boolean
    ): void => {
      state = { ...own(character), drags: { lenses, at: now, sure } };
    },
    finished: (character: number): void => {
      state = { ...own(character), undone: null };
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
      state = {
        ...own(character),
        measured: { of: basisOf(account), multiplier },
      };
      publish({ character, perHour, multiplier, at: now });
    },
  };
};

export type LensMemory = ReturnType<typeof createLensMemory>;
