// What the `shapes` mode has done in the game and a Save cannot show yet, kept
// while the app runs (#415, #789): where the Grid shapes lie and which owns each
// square during a Run, and for the Runs after it only when the last move was
// made. The Additive part is published for the page and the alerts, and no
// later Run goes by it.

import type { OutsideMultiplier } from "../../../../shared/research/rules";
import type { Owners } from "../../../../shared/research/shape-job";
import type { GridShape, GridSquare } from "../../../../types/research";
import type { ResearchAdditive } from "../../../../types/scripts";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";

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
    /** False from a move until its check, and in every later Run. */
    sure: boolean;
  } | null;
};

export const createShapeMemory = (
  publish: (additive: ResearchAdditive | null) => void = () => {}
) => {
  let state: State | null = null;
  const own = (character: number): State =>
    state?.character === character ? state : { character, moved: null };

  return {
    /** A Run begins: where an earlier one left the Grid shapes is for a newer
     *  Save to say. */
    newRun: (): void => {
      state = state && {
        ...state,
        moved: state.moved && { ...state.moved, sure: false },
      };
    },
    /** After a Game restart (#457): the moves may be lost. */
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
    /** When the last move was made; 0 for none. */
    sentAt: (): number => state?.moved?.at ?? 0,
    /** A move is about to be sent (`sure` false), or was checked. */
    moved: (
      character: number,
      layout: ShapeLayout,
      now: number,
      sure: boolean
    ): void => {
      state = { ...own(character), moved: { layout, at: now, sure } };
    },
    measured: (
      character: number,
      outside: OutsideMultiplier,
      now: number
    ): void => {
      publish({ character, ...outside, at: now });
    },
    /** The screen contradicted what was worked out with it. */
    doubted: (): void => {
      publish(null);
    },
  };
};

export type ShapeMemory = ReturnType<typeof createShapeMemory>;
