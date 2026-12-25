/**
 * The drags that lay a planned Cog board, in the order they are made (ADR
 * 0065): Side columns, characters, then the rest page by page. Among the ways
 * to do that it takes the fewest drags, and then the fewest page turns it
 * finds.
 *
 * Where a Cog ends among the Spare places does not matter, so it stays where
 * its drag left it: `DragOrder.layout` says where.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { isMaker } from "./cog-moves";
import {
  type ConstructionCogs,
  EMPTY,
  joinedSquares,
  PLACES,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";

/** Spare places the game shows at a time. */
export const SPARE_PAGE = 15;

/** One drag. What lies on its two places changes places. */
export type CogDrag = {
  /** Indexes of `CogO`. */
  from: number;
  to: number;
  /** The id of the Cog that is dragged, and of the one that comes back: -1
   *  when the place was free. */
  cog: number;
  other: number;
  /** Whether the shelf with the makers must be open; else it must be closed,
   *  as it covers a part of the Cog board. */
  shelfOpen: boolean;
  /** The page of Spare places that must show, from 0; null when any may. */
  page: number | null;
};

export type DragOrder = {
  drags: CogDrag[];
  /** The id on each place after the last drag. */
  layout: number[];
  /** The ids of characters that stay where they are, as no Spare place was
   *  free for them to go through. */
  staying: number[];
};

const isSpare = (place: number): boolean =>
  place >= SPARE_FROM && place < SIDE_FROM;

/** The page of a Spare place, from 0; null for any other place. */
export const sparePage = (place: number): number | null =>
  isSpare(place) ? Math.floor((place - SPARE_FROM) / SPARE_PAGE) : null;

/** Which one of its page a Spare place is, from 0. */
export const spareOf = (place: number): number =>
  (place - SPARE_FROM) % SPARE_PAGE;

/** What is left open by the order. Each way is tried. */
type Way = {
  /** Whether the pages are gone over from the first to the last. */
  sideUp: boolean;
  restUp: boolean;
  squaresFirst: boolean;
  /** Which free Spare place a Cog goes to. */
  free: "nearest" | "first" | "last";
};

const UP_OR_DOWN = [true, false];
const WAYS: readonly Way[] = UP_OR_DOWN.flatMap((sideUp) =>
  UP_OR_DOWN.flatMap((restUp) =>
    UP_OR_DOWN.flatMap((squaresFirst) =>
      (["nearest", "first", "last"] as const).map((free) => ({
        sideUp,
        restUp,
        squaresFirst,
        free,
      }))
    )
  )
);

export const orderDrags = (
  save: Pick<ConstructionSave, "sparePlacesUsable">,
  account: ConstructionCogs,
  from: ArrayLike<number>,
  /** The layout to reach. Its Spare places do not count. */
  to: ArrayLike<number>,
  /** The page of Spare places that shows before the first drag. */
  page = 0
): DragOrder => {
  const task: Task = {
    account,
    from,
    to,
    page,
    sparesTo: SPARE_FROM + save.sparePlacesUsable.atLeast,
    squares: joinedSquares(account, to).map((places) =>
      places.map((place) => to[place]!)
    ),
  };
  const { drags, layout, staying } = WAYS.map((way) => play(task, way)).reduce(
    (best, one) =>
      (one.staying.length - best.staying.length ||
        one.drags.length - best.drags.length ||
        one.turns - best.turns) < 0
        ? one
        : best
  );
  return { drags, layout, staying };
};

type Task = {
  account: ConstructionCogs;
  from: ArrayLike<number>;
  to: ArrayLike<number>;
  page: number;
  /** The first Spare place that is not proven usable. */
  sparesTo: number;
  /** The ids of each Excogia square of the layout to reach. */
  squares: number[][];
};

const play = (
  { account, from, to, page: firstPage, sparesTo, squares }: Task,
  way: Way
): DragOrder & { turns: number } => {
  const at = Int16Array.from(from);
  const where = new Int16Array(PLACES).fill(EMPTY);
  /** Where each Cog belongs that does not end on a Spare place. */
  const goal = new Int16Array(PLACES).fill(EMPTY);
  for (let place = 0; place < PLACES; place++) {
    if (at[place] !== EMPTY) {
      where[at[place]!] = place;
    }
    if (to[place] !== EMPTY && !isSpare(place)) {
      goal[to[place]!] = place;
    }
  }
  const placed = Array.from(goal.keys()).filter((id) => goal[id] !== EMPTY);
  const squareOf = new Map(
    squares.flatMap((square) => square.map((id) => [id, square] as const))
  );
  const staying = new Set<number>();
  const drags: CogDrag[] = [];
  let page = firstPage;
  let turns = 0;

  const isLeft = (id: number): boolean =>
    goal[id] !== EMPTY && where[id] !== goal[id] && !staying.has(id);
  const turnsTo = (place: number): number =>
    Math.abs((sparePage(place) ?? page) - page);
  /** The Cog that lies on the page the fewest turns away. */
  const nearest = (ids: readonly number[]): number =>
    ids.reduce((best, id) =>
      turnsTo(where[id]!) < turnsTo(where[best]!) ? id : best
    );

  const freeSpare = (): number | null => {
    const free: number[] = [];
    for (let place = SPARE_FROM; place < sparesTo; place++) {
      if (at[place] === EMPTY) {
        free.push(place);
      }
    }
    if (free.length === 0) {
      return null;
    }
    return way.free === "first"
      ? free[0]!
      : way.free === "last"
        ? free.at(-1)!
        : free.reduce((best, place) =>
            turnsTo(place) < turnsTo(best) ? place : best
          );
  };

  const drag = (id: number, end: number): void => {
    const start = where[id]!;
    const other = at[end]!;
    const shown = sparePage(start) ?? sparePage(end);
    drags.push({
      from: start,
      to: end,
      cog: id,
      other,
      shelfOpen: isMaker(start) || isMaker(end),
      page: shown,
    });
    turns += Math.abs((shown ?? page) - page);
    page = shown ?? page;
    at[end] = id;
    where[id] = end;
    at[start] = other;
    if (other !== EMPTY) {
      where[other] = start;
      // It is off its maker after all.
      staying.delete(other);
    }
  };

  /** The four pieces one after the other, `last` at the end. */
  const putSquare = (square: readonly number[], last?: number): void => {
    for (;;) {
      const left = square.filter(isLeft);
      if (left.length === 0) {
        return;
      }
      const others = left.filter((id) => id !== last);
      const id = nearest(others.length > 0 ? others : left);
      drag(id, goal[id]!);
    }
  };

  /** Brings a Cog where it belongs; false when no Spare place is free for it
   *  to go through. */
  const put = (id: number): boolean => {
    const end = goal[id]!;
    const start = where[id]!;
    const other = at[end]!;
    // This drag would lay one piece of a square, so all four are laid now.
    const square = other === EMPTY ? undefined : squareOf.get(other);
    if (square && goal[other] === start && !square.includes(id)) {
      putSquare(square);
      return true;
    }
    // The makers show only with the shelf open, the other places only with it
    // closed. Spare places show with both.
    if (isMaker(start) !== isMaker(end) && !isSpare(start)) {
      const through = freeSpare();
      if (through === null) {
        staying.add(id);
        return false;
      }
      drag(id, through);
    }
    drag(id, end);
    return true;
  };

  /** Brings a character to its maker. The Cog that belongs on its place comes
   *  first, so that the character is on a Spare place by the same drag. */
  const putAtMaker = (id: number): void => {
    while (!isSpare(where[id]!) && !isMaker(where[id]!)) {
      const next = to[where[id]!]!;
      if (next === EMPTY || !isLeft(next)) {
        break;
      }
      const square = squareOf.get(next);
      if (square) {
        putSquare(square, next);
      } else if (!put(next)) {
        break;
      }
    }
    if (isLeft(id)) {
      put(id);
    }
  };

  const isCharacter = (id: number): boolean =>
    account.cogs[id]?.kind === "player";
  const putCharacters = (): void => {
    for (;;) {
      const left = placed.filter((id) => isCharacter(id) && isLeft(id));
      // One on a Spare place first: it is half on its way. Then those to a
      // maker, as they may leave one from there on a Spare place.
      const groups = [
        left.filter((id) => isSpare(where[id]!)),
        left.filter((id) => isMaker(goal[id]!) && !isMaker(where[id]!)),
        left,
      ];
      const group = groups.find(({ length }) => length > 0);
      if (!group) {
        return;
      }
      const id = nearest(group);
      if (isMaker(goal[id]!)) {
        putAtMaker(id);
      } else {
        put(id);
      }
    }
  };

  /** Page by page, then what needs none, then what only has to leave. */
  const putAll = (belongs: (id: number) => boolean, up: boolean): void => {
    for (;;) {
      const left = placed.filter((id) => belongs(id) && isLeft(id));
      if (left.length === 0) {
        return;
      }
      const spare = left.filter((id) => isSpare(where[id]!));
      put(
        spare.length === 0
          ? left[0]!
          : spare.reduce((best, id) => {
              const further = where[id]! - where[best]!;
              return (up ? further < 0 : further > 0) ? id : best;
            })
      );
    }
  };
  const clear = (first: number, end: number): void => {
    for (let place = first; place < end; place++) {
      const id = at[place]!;
      if (id !== EMPTY && to[place] === EMPTY && goal[id] === EMPTY) {
        const free = freeSpare();
        if (free !== null) {
          drag(id, free);
        }
      }
    }
  };

  const isSmall = (id: number): boolean => account.cogs[id]?.small != null;
  putAll(isSmall, way.sideUp);
  clear(SIDE_FROM, PLACES);
  putCharacters();
  const putSquares = (): void => {
    for (const square of squares) {
      putSquare(square);
    }
  };
  if (way.squaresFirst) {
    putSquares();
  }
  putAll(
    (id) => !isSmall(id) && !isCharacter(id) && !squareOf.has(id),
    way.restUp
  );
  putSquares();
  clear(0, SPARE_FROM);
  return { drags, layout: Array.from(at), staying: [...staying], turns };
};
