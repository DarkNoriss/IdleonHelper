// What the Construction Script did to the Cogs in the game, kept while the app
// runs until a Save can show it (ADR 0065). The modes share it.

import type { CogDrag } from "../../../../shared/construction/cog-drags";
import {
  constructionCogs,
  EMPTY,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import { newestCount } from "../../../../shared/save-lag";
import type { ConstructionSave } from "../../../../types/construction-save";
import type { JewelCogsSeen } from "../../../../types/scripts";
import { createSaveAge, SAVE_TRAVEL_MS } from "../../_shared/save-age";
import type { DragExpected, PlaceSeen } from "./cog-places";
import type { DisplayMode } from "./construction-screen";

/** Where the Cogs lie, by the ids of a Save: that of a Cog is its place there. */
export type KnownCogs = {
  save: ConstructionSave;
  layout: readonly number[];
};

/** A drag that was sent, and not looked at yet. */
export type PendingDrag = {
  drag: CogDrag;
  before: [PlaceSeen, PlaceSeen];
  expected: DragExpected & { isSmall: boolean; flags: readonly number[] };
};

type State = {
  /** The last change in the game; null when there was none. */
  changedAt: number | null;
  /** Null when only a later Save can tell. */
  known: KnownCogs | null;
  pending: PendingDrag | null;
};

const NOTHING: State = { changedAt: null, known: null, pending: null };

const asSaved = (save: ConstructionSave): KnownCogs => ({
  save,
  layout: constructionCogs(save).layout,
});

const swapped = (
  layout: readonly number[],
  { from, to }: Pick<CogDrag, "from" | "to">
): number[] => {
  const next = [...layout];
  [next[from], next[to]] = [layout[to]!, layout[from]!];
  return next;
};

/** The same with a Cog on this place that no Save has shown. It needs an id
 *  that no Cog has: a place that was free in the Save, or one whose Cog is
 *  gone. */
const withCollected = (
  { save, layout }: KnownCogs,
  place: number
): KnownCogs => {
  const next = structuredClone(save);
  const free = [
    ...next.sparePlaces,
    ...next.board,
    ...next.makers.flatMap(({ places }) => places),
    ...next.sideColumns,
  ].filter((one) => one.cog === "empty" || !layout.includes(one.place));
  const id = free.find((one) => one.place === place) ?? free[0];
  if (id === undefined || layout[place] !== EMPTY) {
    // Something lay there after all.
    return { save, layout };
  }
  id.cog = null;
  return { save: next, layout: layout.with(place, id.place) };
};

export const createCogMemory = (
  publish: (seen: JewelCogsSeen | null) => void = () => {}
) => {
  let state = NOTHING;
  let jewelCogs: JewelCogsSeen | null = null;
  let playersDisplay: DisplayMode | null = null;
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

    /** Where the Cogs lie. Null when only a later Save can tell. */
    now: (save: ConstructionSave, builtAt: number): KnownCogs | null => {
      if (
        state.changedAt !== null &&
        builtAt > state.changedAt + SAVE_TRAVEL_MS
      ) {
        state = NOTHING;
      }
      return state.changedAt === null ? asSaved(save) : state.known;
    },

    /** A drag goes out: until it is seen, its Cogs may lie either way. */
    sends: (known: KnownCogs, pending: PendingDrag, now: number): void => {
      state = { changedAt: now, known, pending };
    },
    pending: (): PendingDrag | null => state.pending,
    /** Where they lie now, when they lay so before the job; the ids stay those
     *  of its Save. Null when only a later Save can tell. */
    since: (before: KnownCogs): KnownCogs | null =>
      state.changedAt === null
        ? before
        : state.pending === null
          ? state.known
          : null,
    /** What came of it; `landed` null when it cannot be told. */
    saw: (landed: boolean | null, now: number): KnownCogs | null => {
      const { known, pending } = state;
      const next =
        landed === null || known === null || pending === null
          ? null
          : landed
            ? { ...known, layout: swapped(known.layout, pending.drag) }
            : known;
      state = { changedAt: now, known: next, pending: null };
      return next;
    },
    /** Where they lie after a change that was seen. */
    knows: (known: KnownCogs, now: number): void => {
      state = { changedAt: now, known, pending: null };
    },
    /** The screen does not agree with what is known. */
    distrust: (now: number): void => {
      state = { changedAt: now, known: null, pending: null };
    },

    /** A new Cog went to this Spare place, counted from 0. */
    collected: (save: ConstructionSave, spare: number, now: number): void => {
      const known = state.changedAt === null ? asSaved(save) : state.known;
      state = {
        changedAt: now,
        known:
          // It may have gone to a place of that drag.
          known === null || state.pending !== null
            ? null
            : withCollected(known, SPARE_FROM + spare),
        pending: null,
      };
    },

    /** A Run switches what the Cogs show. The answer is what to put back: what
     *  a stopped Run left there is not what the player had. */
    borrowsDisplay: (shown: DisplayMode): DisplayMode =>
      (playersDisplay ??= shown),
    returnedDisplay: (): void => {
      playersDisplay = null;
    },

    /** The Jewel Cogs left today, by the newer of the two. */
    jewelCogsLeft: (saved: {
      left: number | null;
      at: number | null;
    }): number | null => newestCount(jewelCogs, saved),
    sawJewelCogs,

    /** After a Game restart (#457) what was done may be lost, and only a Save
     *  of the restarted game tells. */
    forgetGame: (now = Date.now()): void => {
      state = { changedAt: now, known: null, pending: null };
      playersDisplay = null;
      if (jewelCogs !== null) {
        sawJewelCogs(null);
      }
    },
  };
};

export type CogMemory = ReturnType<typeof createCogMemory>;
