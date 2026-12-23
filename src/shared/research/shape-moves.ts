/**
 * The moves that take the Grid shapes to a planned layout (#388, #414). The
 * order decides who owns a shared Grid square, so every order is played
 * through the game's own rule before it counts.
 */
import type { GridShape, GridSquare } from "@/types/research";
import { distance, touchSets } from "./shape-places";
import {
  type Box,
  boxAround,
  canPress,
  cornersAt,
  playSteps,
  type ShapeGrid,
  type ShapeStep,
  touchedSquares,
} from "./shapes";
import { type Point, SHAPES } from "./tables";

/** One drag of a Grid shape and the press that settles it there, or that
 *  press alone. */
export type ShapeMove = {
  shape: number;
  /** `aside` waits on the Research grid, out of the way of another shape. */
  kind: "aside" | "place" | "press";
  /** Where the shape lies afterwards. */
  to: Point;
};

/** Moves the search plays before it settles for the best order so far. A
 *  count, not a time, so that the same input gives the same plan anywhere. */
export const MOVE_LIMIT = 3000;

/** Passes the game makes while the press after a drag is held. */
const SETTLING_PASSES = 3;

/**
 * The passes one move can make. By the game's code it makes one at the old
 * place when it draws a frame between the press and an `instant` drag, and
 * none when it does not (docs/game-data/research.md), so every move is played
 * both ways: first without that pass, then with it. An order is as planned
 * only by both, and is worth the lower of the two.
 */
export const READINGS: readonly ((move: ShapeMove) => ShapeStep[])[] = [
  ({ shape, to }) => [
    { shape, to, passes: 1 },
    { shape, passes: SETTLING_PASSES },
  ],
  ({ shape, to }) => [
    { shape, passes: 1 },
    { shape, to, passes: 1 },
    { shape, passes: SETTLING_PASSES },
  ],
];

export const percentOf = (shape: number | null): number =>
  shape === null ? 0 : (SHAPES[shape]?.percent ?? 0);

export const samePlace = (a: Point, b: Point): boolean =>
  a.x === b.x && a.y === b.y;

/** For every bought Grid square the shapes that may own it at these places:
 *  the one with the largest bonus. With equal bonuses the present owner keeps
 *  it. */
export const plannedOwners = (
  squares: readonly GridSquare[],
  shapes: readonly GridShape[]
): Map<number, readonly (number | null)[]> => {
  const touching = new Map<number, number[]>();
  shapes.forEach((place, shape) => {
    for (const square of touchedSquares(shape, place)) {
      touching.set(square, [...(touching.get(square) ?? []), shape]);
    }
  });
  const owners = new Map<number, readonly (number | null)[]>();
  squares.forEach(({ level, shape: now }, i) => {
    if (level < 1) {
      return;
    }
    const on = touching.get(i) ?? [];
    const most = Math.max(...on.map(percentOf));
    const strongest = on.filter((shape) => percentOf(shape) === most);
    owners.set(
      i,
      on.length === 0
        ? [null, now]
        : now !== null && strongest.includes(now)
          ? [now]
          : strongest
    );
  });
  return owners;
};

const boxOf = (shape: number, place: GridShape): Box =>
  boxAround(cornersAt(shape, place));

const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Where each of `lifted` waits: on no Grid square that a shape can take, else
 * on the fewest that the plan needs. Clear of every other shape when there is
 * room, so that each can still be pressed, and near where it lies.
 */
export const waitingPlaces = (
  squares: readonly GridSquare[],
  from: readonly GridShape[],
  to: readonly GridShape[],
  lifted: readonly number[]
): Map<number, Point> => {
  const needed = new Set(
    to.flatMap((place, shape) => touchedSquares(shape, place))
  );
  const taken = [from, to].flatMap((places) =>
    places.map((place, shape) => ({ shape, box: boxOf(shape, place) }))
  );
  const waiting = new Map<number, Point>();
  for (const shape of lifted) {
    const { angle } = from[shape]!;
    // Every square in use counts, open or not: that is never worse.
    const cost = (on: readonly number[]): number =>
      1000 * on.filter((square) => needed.has(square)).length +
      on.filter((square) => squares[square] !== undefined).length;
    const sets = touchSets(shape, angle);
    const least = Math.min(...sets.map((set) => cost(set.squares)));
    const others = taken.filter((other) => other.shape !== shape);
    const at = { x: 0, y: 0, angle };
    const own = boxOf(shape, at);
    let best: Point | null = null;
    let bestCost = Infinity;
    for (const set of sets) {
      if (cost(set.squares) > least) {
        continue;
      }
      for (const place of set.places) {
        const box = {
          left: own.left + place.x,
          top: own.top + place.y,
          right: own.right + place.x,
          bottom: own.bottom + place.y,
        };
        const hits = others.filter((other) => overlap(box, other.box)).length;
        const value = 10_000 * hits + distance(place, from[shape]!);
        if (value < bestCost) {
          [best, bestCost] = [place, value];
        }
      }
    }
    if (best) {
      waiting.set(shape, best);
      taken.push({ shape, box: boxOf(shape, { ...best, angle }) });
    }
  }
  return waiting;
};

/** The shapes a plan may have to touch: those that change place, those with a
 *  square that is not theirs in the plan, and every shape on a square of one
 *  of them. */
const involved = (
  squares: readonly GridSquare[],
  from: readonly GridShape[],
  to: readonly GridShape[],
  owners: ReadonlyMap<number, readonly (number | null)[]>
): number[] => {
  const touched = [from, to].map((places) =>
    places.map((place, shape) => new Set(touchedSquares(shape, place)))
  );
  const all = from.map((_, shape) => shape);
  const on = (square: number): number[] =>
    all.filter((shape) => touched.some((sets) => sets[shape]!.has(square)));
  const found = new Set(
    all.filter((shape) => !samePlace(from[shape]!, to[shape]!))
  );
  for (const [square, may] of owners) {
    const owner = squares[square]!.shape;
    if (!may.includes(owner)) {
      for (const shape of on(square)) {
        found.add(shape);
      }
      if (owner !== null && all.includes(owner)) {
        found.add(owner);
      }
    }
  }
  // A shape added here is looked at in turn: a Set goes on to what is new.
  for (const shape of found) {
    for (const [square, may] of owners) {
      if (squares[square]!.shape === shape || may.includes(shape)) {
        for (const other of on(square)) {
          found.add(other);
        }
      }
    }
    if (!canPress(from, shape)) {
      for (const above of all.slice(shape + 1)) {
        if (overlap(boxOf(shape, from[shape]!), boxOf(above, from[above]!))) {
          found.add(above);
        }
      }
    }
  }
  return [...found].sort((a, b) => a - b);
};

type State = {
  /** The grid by each reading of a move. */
  grids: readonly ShapeGrid[];
  moves: readonly ShapeMove[];
};

const nameOf = ({ grids }: State): string =>
  grids
    .map(
      ({ squares, shapes, offeredAgain }) =>
        `${shapes.map(({ x, y }) => `${x},${y}`).join(" ")}|${squares.map(({ shape }) => shape ?? "").join()}|${[...(offeredAgain ?? [])].sort((a, b) => a - b).join()}`
    )
    .join("/");

export type MovesFound = {
  moves: readonly ShapeMove[];
  /** The Grid squares with their owners after the moves. */
  squares: readonly GridSquare[];
  /** The planned shape owns every bought square then. */
  asPlanned: boolean;
  /** False when the search stopped at its limit: fewer moves may do. */
  shortest: boolean;
};

/**
 * The shortest moves from one layout to another that end with the planned
 * owners by every reading. If none does, those that end with the most by
 * `score`, which is then what the plan is worth; none at all when no order
 * takes every shape to its place.
 */
export const findMoves = (
  {
    squares,
    from,
    to,
    offeredAgain,
    owners = plannedOwners(squares, to),
  }: {
    squares: readonly GridSquare[];
    from: readonly GridShape[];
    to: readonly GridShape[];
    /** Squares known to be due for another offer. Left out: none. */
    offeredAgain?: ReadonlySet<number>;
    /** The shapes that may own each square afterwards. */
    owners?: ReadonlyMap<number, readonly (number | null)[]>;
  },
  score: (squares: readonly GridSquare[]) => number,
  limit = MOVE_LIMIT
): MovesFound => {
  const shapes = involved(squares, from, to, owners);
  const waiting = waitingPlaces(squares, from, to, shapes);
  let played = 0;

  const play = (state: State, move: ShapeMove): State | null => {
    if (!canPress(state.grids[0]!.shapes, move.shape)) {
      return null;
    }
    played++;
    const grids = state.grids.map((grid, i) =>
      playSteps(grid, READINGS[i]!(move))
    );
    // The press after the drag needs a free point as well.
    return canPress(grids[0]!.shapes, move.shape)
      ? { grids, moves: [...state.moves, move] }
      : null;
  };
  const playAll = (moves: readonly ShapeMove[]): State | null =>
    moves.reduce<State | null>(
      (state, move) => state && play(state, move),
      start
    );
  const inPlace = ({ grids }: State): boolean =>
    grids[0]!.shapes.every((place, shape) => samePlace(place, to[shape]!));
  const isPlanned = (state: State): boolean =>
    inPlace(state) &&
    state.grids.every((grid) =>
      [...owners].every(([square, may]) =>
        may.includes(grid.squares[square]!.shape)
      )
    );
  /** The reading that is worth less. */
  const worstOf = ({ grids }: State) =>
    grids
      .map((grid) => ({ squares: grid.squares, value: score(grid.squares) }))
      .reduce((a, b) => (b.value < a.value ? b : a));
  const answer = (state: State, shortest: boolean): MovesFound => ({
    moves: state.moves,
    squares: worstOf(state).squares,
    asPlanned: isPlanned(state),
    shortest,
  });

  const start: State = {
    grids: READINGS.map(() => ({ squares, shapes: from, offeredAgain })),
    moves: [],
  };
  if (isPlanned(start)) {
    return answer(start, true);
  }

  // Two orders to fall back on: every shape out of the way, then each to its
  // place, the strongest first or, where one hides another, the lowest number.
  const lift = (shape: number): ShapeMove[] => {
    const aside = waiting.get(shape);
    return aside ? [{ shape, kind: "aside", to: aside }] : [];
  };
  const place = (shape: number): ShapeMove => ({
    shape,
    kind: "place",
    to: { x: to[shape]!.x, y: to[shape]!.y },
  });
  const rebuilt = [
    shapes.toSorted((a, b) => percentOf(b) - percentOf(a) || a - b),
    shapes,
  ].flatMap(
    (order) =>
      playAll([...shapes.toReversed().flatMap(lift), ...order.map(place)]) ?? []
  );

  // Every order, the shortest first.
  let ended = { state: start, value: -1 };
  const end = (state: State) => {
    if (inPlace(state)) {
      const { value } = worstOf(state);
      const same = Math.abs(value - ended.value) <= 1e-12 * value;
      const fewer = state.moves.length < ended.state.moves.length;
      if (same ? fewer : value > ended.value) {
        ended = { state, value };
      }
    }
  };
  for (const state of [start, ...rebuilt]) {
    end(state);
  }
  const seen = new Set([nameOf(start)]);
  let queue: State[] = [start];
  while (queue.length > 0 && played < limit) {
    const next: State[] = [];
    for (const state of queue) {
      const last = state.moves.at(-1);
      for (const shape of shapes) {
        const at = state.grids[0]!.shapes[shape]!;
        const choices = [
          place(shape),
          ...lift(shape),
          { shape, kind: "press" as const, to: { x: at.x, y: at.y } },
        ].filter((move) =>
          move.kind === "press"
            ? last?.shape !== shape
            : !samePlace(move.to, at)
        );
        for (const move of choices) {
          const after = played < limit ? play(state, move) : null;
          if (after === null) {
            continue;
          }
          if (isPlanned(after)) {
            return answer(after, true);
          }
          const name = nameOf(after);
          if (!seen.has(name)) {
            seen.add(name);
            end(after);
            next.push(after);
          }
        }
      }
    }
    queue = next;
  }
  const shortest = played < limit;

  let kept = rebuilt.find(isPlanned);
  if (kept) {
    // Not the shortest for sure: at least without the moves it can spare.
    for (let i = 0; i < kept.moves.length;) {
      const without = playAll(kept.moves.toSpliced(i, 1));
      if (without && isPlanned(without)) {
        kept = without;
      } else {
        i++;
      }
    }
    return answer(kept, false);
  }
  return answer(ended.state, shortest);
};
