/**
 * Seats the characters by ADR 0066: the Divine Knight and the Royal Guardian
 * on the Cog board, each other one at the best maker with a free place that
 * takes it. Where on the board is for the search to say.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { characterRoles } from "./characters";
import { cogRules, isMaker, makerAt, MAKER_PLACES } from "./cog-moves";
import { COG_MAKERS } from "./makers";
import {
  BOARD_PLACES,
  type ConstructionCogs,
  EMPTY,
  excogiaOffset,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";

export type Seats = {
  /** The id on each place, as in `ConstructionCogs.layout`. */
  layout: Int16Array;
  /** The ids of characters that belong on the board and find no room. */
  staying: number[];
};

export const seatCharacters = (
  save: ConstructionSave,
  account: ConstructionCogs,
  from: ArrayLike<number>
): Seats => {
  const { cogs } = account;
  const at = Int16Array.from(from);
  const roles = characterRoles(save, account);
  if (roles === null || roles.board.size === 0) {
    return { layout: at, staying: [] };
  }
  const { free } = cogRules(save, account, from, "all");
  const places = (first: number, end: number): number[] =>
    Array.from({ length: end - first }, (_, i) => first + i);
  const freeIn = (first: number, end: number): number[] =>
    places(first, end).filter((place) => free[place] === 1);
  const move = (id: number, to: number): void => {
    at[at.indexOf(id)] = EMPTY;
    at[to] = id;
  };

  /** Seats those of the board; the ids of the ones that find no room. */
  const seatOnBoard = (): number[] => {
    const staying: number[] = [];
    for (const id of roles.board) {
      const start = at.indexOf(id);
      if (start < BOARD_PLACES) {
        continue;
      }
      const board = freeIn(0, BOARD_PLACES);
      const gap = board.find((place) => at[place] === EMPTY);
      if (gap !== undefined) {
        move(id, gap);
        continue;
      }
      // Any plain Cog makes way, as the search lays the board anew.
      const plain = board.find((place) => {
        const cog = cogs[at[place]!]!;
        return cog.kind !== "player" && excogiaOffset(cog) === null;
      });
      const spare = isMaker(start)
        ? freeIn(SPARE_FROM, SIDE_FROM).find((place) => at[place] === EMPTY)
        : start;
      if (plain === undefined || spare === undefined) {
        staying.push(id);
        continue;
      }
      const cog = at[plain]!;
      move(id, plain);
      at[spare] = cog;
    }
    return staying;
  };

  const fastestFirst = [...roles.makers.keys()].sort(
    (a, b) => cogs[b]!.own.buildRate - cogs[a]!.own.buildRate
  );
  /** From the best maker down, so that a place one leaves goes to the next. */
  const seatAtMakers = (): void => {
    for (let maker = COG_MAKERS.length - 1; maker >= 0; maker--) {
      const first = BOARD_PLACES + maker * MAKER_PLACES;
      for (const place of places(first, first + MAKER_PLACES)) {
        const next =
          at[place] === EMPTY
            ? fastestFirst.find((id) => {
                const now = at.indexOf(id);
                return (
                  roles.makers.get(id)! > COG_MAKERS[maker]!.aboveLevel &&
                  !(isMaker(now) && makerAt(now) >= maker)
                );
              })
            : undefined;
        if (next !== undefined) {
          move(next, place);
        }
      }
    }
  };

  // The board first: a character that leaves its maker makes room there. One
  // that leaves a Spare place makes room for those that found none.
  let staying = seatOnBoard();
  seatAtMakers();
  while (staying.length > 0) {
    const left = seatOnBoard();
    if (left.length === staying.length) {
      break;
    }
    staying = left;
    seatAtMakers();
  }
  return { layout: at, staying };
};
