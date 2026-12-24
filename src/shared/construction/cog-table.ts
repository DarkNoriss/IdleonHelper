/** A layout while it is being worked on: only moves the game allows, each of
 *  which can be taken back. */
import { type CogRules, isMaker, makerAt } from "./cog-moves";
import {
  BOARD_PLACES,
  type CogBoard,
  COLUMNS,
  type ConstructionCogs,
  EMPTY,
  EXCOGIA_OFFSETS,
  excogiaOffset,
  layCogs,
} from "./rules";

export type CogTable = {
  readonly board: CogBoard;
  /** Swaps two places, or says no. A piece of a joined Excogia square stays. */
  move(place: number, other: number): boolean;
  /** Puts four pieces, one of each kind, together with the first at `corner`.
   *  They may be a joined square. No other square is taken apart for it. */
  join(pieces: readonly number[], corner: number): boolean;
  /** The four pieces of each joined square, first piece first. */
  squares(): readonly (readonly number[])[];
  /** Every swap since the last `keep`. */
  takeBack(): void;
  keep(): void;
  /** Whether what lies on these places may lie there, and enough characters
   *  are left at the makers. For swaps made on `board` itself. */
  allows(places: readonly number[]): boolean;
  /** Finds the joined squares again after such swaps. */
  refresh(): void;
};

export const cogTable = (
  account: ConstructionCogs,
  rules: CogRules,
  layout: ArrayLike<number>
): CogTable => {
  const { cogs } = account;
  const board = layCogs(account, layout);
  const at = board.layout;
  const offset = cogs.map(excogiaOffset);
  const firsts = offset.flatMap((o, id) => (o === 0 ? [id] : []));
  const isPiece = (id: number): boolean => id !== EMPTY && offset[id] !== null;

  let squares: number[][] = [];
  const joined = new Uint8Array(cogs.length);
  const findSquares = (): void => {
    joined.fill(0);
    squares = firsts.flatMap((first) => {
      const corner = board.placeOf(first);
      const pieces = EXCOGIA_OFFSETS.map((o) => at[corner + o] ?? EMPTY);
      const whole =
        fits(corner) &&
        pieces.every(
          (id, i) => isPiece(id) && offset[id] === EXCOGIA_OFFSETS[i]
        );
      return whole ? [pieces] : [];
    });
    for (const id of squares.flat()) {
      joined[id] = 1;
    }
  };
  if (firsts.length > 0) {
    findSquares();
  }

  const made: number[] = [];
  const swap = (place: number, other: number): void => {
    board.swap(place, other);
    made.push(place, other);
  };

  const working = (maker: number): number => {
    let count = 0;
    for (let i = 0; i < 3; i++) {
      count += Number(at[BOARD_PLACES + maker * 3 + i] !== EMPTY);
    }
    return count;
  };
  /** Whether the character on this place may go with none in return. */
  const mayLeave = (place: number): boolean =>
    !isMaker(place) || working(makerAt(place)) > rules.stay[makerAt(place)]!;

  const canSwap = (place: number, other: number): boolean => {
    const id = at[place]!;
    const otherId = at[other]!;
    return (
      id !== otherId &&
      rules.free[place] === 1 &&
      rules.free[other] === 1 &&
      rules.takes(id, other) &&
      rules.takes(otherId, place) &&
      (otherId !== EMPTY || mayLeave(place)) &&
      (id !== EMPTY || mayLeave(other))
    );
  };

  return {
    board,
    move: (place, other) => {
      const id = at[place]!;
      const otherId = at[other]!;
      if (
        (id !== EMPTY && joined[id] === 1) ||
        (otherId !== EMPTY && joined[otherId] === 1) ||
        !canSwap(place, other)
      ) {
        return false;
      }
      swap(place, other);
      if (isPiece(id) || isPiece(otherId)) {
        findSquares();
      }
      return true;
    },
    join: (pieces, corner) => {
      if (!fits(corner)) {
        return false;
      }
      const wanted = squares.filter((square) => square[0] !== pieces[0]);
      for (const [i, id] of pieces.entries()) {
        const target = corner + EXCOGIA_OFFSETS[i]!;
        const place = board.placeOf(id);
        if (place !== target) {
          if (!canSwap(target, place)) {
            return false;
          }
          swap(target, place);
        }
      }
      findSquares();
      return wanted.every(([first]) => joined[first!] === 1);
    },
    squares: () => squares,
    takeBack: () => {
      let pieces = false;
      while (made.length > 0) {
        const other = made.pop()!;
        const place = made.pop()!;
        pieces ||= isPiece(at[place]!) || isPiece(at[other]!);
        board.swap(place, other);
      }
      if (pieces) {
        findSquares();
      }
    },
    keep: () => {
      made.length = 0;
    },
    refresh: findSquares,
    allows: (places) =>
      places.every((place) => rules.takes(at[place]!, place)) &&
      rules.stay.every((least, maker) => working(maker) >= least),
  };
};

/** Whether a square with its first piece here lies whole on the board. */
const fits = (corner: number): boolean =>
  corner >= 0 &&
  corner < BOARD_PLACES - COLUMNS &&
  corner % COLUMNS < COLUMNS - 1;
