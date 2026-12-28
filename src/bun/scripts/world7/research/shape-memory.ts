// What the `shapes` mode has done and measured in the game, kept while the app
// runs (#415): where the Grid shapes lie and which owns each square until a
// Save can show it, what a stopped Run left undone, and the Additive part.

import type { OutsideMultiplier } from "../../../../shared/research/rules";
import type { Owners } from "../../../../shared/research/shape-job";
import type { Point } from "../../../../shared/research/tables";
import type { GridShape, GridSquare } from "../../../../types/research";
import type { ResearchAdditive } from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";

/** For how long a rate read on screen stands: the Research multiplier can have
 *  moved since, and with it the Additive part. */
const LOOK_MS = 60 * 60_000;

/** A layout left undone longer ago is planned anew. */
const LEFT_OVER_MS = 24 * 60 * 60_000;

export type ShapeLayout = {
  shapes: GridShape[];
  owners: Owners;
  /** Squares the game still offers to every shape once more. */
  offeredAgain: number[];
};

type State = {
  character: number;
  /** After the last move; null until one was made. */
  moved: {
    layout: ShapeLayout;
    at: number;
    /** False from a move until its check. */
    sure: boolean;
  } | null;
  undone: { places: Point[]; at: number } | null;
};

export const createShapeMemory = (
  publish: (additive: ResearchAdditive | null) => void = () => {}
) => {
  let state: State | null = null;
  /** The multiplier outside a plan, as it was when it was measured: by
   *  character, each kept when another one plays (#757). */
  const measured = new Map<number, OutsideMultiplier>();
  /** By character: when the total rate was last seen, and whether it was too
   *  short to measure by. */
  const looks = new Map<number, { at: number; isShort: boolean }>();
  const own = (character: number): State =>
    state?.character === character
      ? state
      : { character, moved: null, undone: null };

  return {
    /** After a Game restart (#457): the moves may be lost. The layout left
     *  undone is a plan, and what was measured is checked on screen. */
    forgetGame: (): void => {
      state = state && { ...state, moved: null };
    },
    /** Where the character's Grid shapes are; not sure when only a newer Save
     *  can tell. */
    layout: (
      character: number,
      saved: {
        shapes: GridShape[];
        squares: readonly GridSquare[];
        /** When the Save was first built (`builtAt` of the Lens memory). */
        builtAt: number;
      }
    ): ShapeLayout & { sure: boolean } => {
      const { moved } = own(character);
      return moved === null || saved.builtAt > moved.at + SAVE_TRAVEL_MS
        ? {
            shapes: saved.shapes,
            owners: saved.squares.map(({ shape }) => shape),
            offeredAgain: [],
            sure: true,
          }
        : { ...moved.layout, sure: moved.sure };
    },
    /** The first time a Save can show the last move. */
    shownFrom: (character: number): number => {
      const { moved } = own(character);
      return moved === null ? 0 : moved.at + SAVE_TRAVEL_MS;
    },
    undone: (character: number, now: number): Point[] | null => {
      const { undone } = own(character);
      return undone !== null && now - undone.at < LEFT_OVER_MS
        ? undone.places
        : null;
    },
    startsOn: (
      character: number,
      places: readonly Point[],
      now: number
    ): void => {
      state = {
        ...own(character),
        undone: { places: places.map(({ x, y }) => ({ x, y })), at: now },
      };
    },
    finished: (character: number): void => {
      state = { ...own(character), undone: null };
    },
    /** A move is about to be sent (`sure` false), or was checked. */
    moved: (
      character: number,
      layout: ShapeLayout,
      now: number,
      sure: boolean
    ): void => {
      state = { ...own(character), moved: { layout, at: now, sure } };
    },
    /** The last look at the total rate; null when it is too long ago. */
    looked: (character: number, now: number): { isShort: boolean } | null => {
      const looked = looks.get(character);
      return looked !== undefined && now - looked.at < LOOK_MS ? looked : null;
    },
    looks: (character: number, now: number, isShort: boolean): void => {
      looks.set(character, { at: now, isShort });
    },
    outside: (character: number): OutsideMultiplier | null =>
      measured.get(character) ?? null,
    measured: (
      character: number,
      outside: OutsideMultiplier,
      now: number
    ): void => {
      measured.set(character, outside);
      publish({ character, ...outside, at: now });
    },
    /** The screen contradicted what was worked out with it. */
    doubted: (character: number): void => {
      measured.delete(character);
      publish(null);
    },
  };
};

export type ShapeMemory = ReturnType<typeof createShapeMemory>;
