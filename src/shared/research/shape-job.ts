/**
 * What the `shapes` mode asks its planning worker (#415, ADR 0014): the
 * moves to play, and every state the Research grid can be in after each.
 */
import type { GridShape, GridSquare } from "@/types/research";
import { additiveChange, outsideOf } from "./additive-part";
import {
  expPerHour,
  type OutsideMultiplier,
  owned,
  type ResearchAccount,
} from "./rules";
import {
  findMoves,
  plannedOwners,
  READINGS,
  samePlace,
  type ShapeMove,
  waitingPlaces,
} from "./shape-moves";
import { planShapesAlone } from "./shape-plan";
import {
  canPress,
  playSteps,
  SHAPE_LIMITS,
  type ShapeGrid,
  touchedSquares,
} from "./shapes";
import { type Point, SHAPES } from "./tables";

/** The Grid shape of every square, by index. */
export type Owners = readonly (number | null)[];

export type ShapeJobRequest = {
  /** Tells it from the `lenses` mode's request. */
  job: "shapes";
  /** With its Lenses and the owners of its Grid squares as they are now. */
  account: ResearchAccount;
  /** Where the owned Grid shapes lie, by number. */
  shapes: GridShape[];
  /** Squares the game still offers to every shape once more. */
  offeredAgain: number[];
  /** The rate on screen divided by the Lenses' sum; null when not known. */
  multiplier: number | null;
  /** The multiplier outside a plan, as an earlier measurement gave it. */
  known: OutsideMultiplier | null;
  /** Whether to measure the Additive part first when it is not known. */
  mayMeasure: boolean;
  /** Where the shapes should lie. `given` is played whatever it earns; what an
   *  earlier Run left undone, only while no better layout is open. */
  layout: { places: Point[]; given: boolean } | null;
};

/** A state the Research grid can be in after a move. */
export type GridState = {
  owners: Owners;
  offeredAgain: number[];
  /** The states of the move before that it can come from. */
  after: number[];
  /** Whether the game made a pass at the old place before the drag; null when
   *  both ways lead here. */
  passedBefore: boolean | null;
};

export type StatedMove = ShapeMove & {
  /** More than one when what the game does between a press and a drag makes a
   *  difference. Before the first move there is one, number 0. */
  states: GridState[];
};

export type ShapeJob = {
  /** `measure`: one shape goes away and back for the Additive part. */
  kind: "measure" | "place";
  moves: StatedMove[];
  /** Where the shapes lie at the end. */
  places: GridShape[];
  /** The states of the last move with every square's planned owner; none when
   *  no order found ends that way. */
  planned: number[];
};

/** The Grid shapes the account owns. One that a square shows counts also when
 *  the bonus that gave it is not known. */
export const ownedShapes = (account: ResearchAccount): number =>
  Math.max(
    owned(account).value.shapes,
    ...account.squares.map(({ shape }) => (shape ?? -1) + 1)
  );

/** Why these places cannot be played; null when they can. */
export const layoutFault = (places: unknown, owns: number): string | null => {
  if (!Array.isArray(places) || places.length !== owns) {
    return `it must name a place for each of the ${owns} Grid shapes`;
  }
  for (const [shape, place] of places.entries()) {
    const { x, y } = (place ?? {}) as Partial<Point>;
    if (
      x === undefined ||
      y === undefined ||
      !Number.isInteger(x) ||
      !Number.isInteger(y)
    ) {
      return `the place of Grid shape ${shape + 1} is not two whole numbers`;
    }
    const { width, height } = SHAPES[shape] ?? { width: 0, height: 0 };
    if (
      x < SHAPE_LIMITS.left ||
      y < SHAPE_LIMITS.top ||
      x + width > SHAPE_LIMITS.right ||
      y + height > SHAPE_LIMITS.bottom
    ) {
      return `Grid shape ${shape + 1} cannot lie at ${x}, ${y}`;
    }
  }
  const names = new Set(places.map(({ x, y }: Point) => `${x},${y}`));
  return names.size < places.length
    ? "two Grid shapes cannot lie at one place: the screen could not tell them apart"
    : null;
};

export const withOwners = (
  squares: readonly GridSquare[],
  owners: Owners
): GridSquare[] =>
  squares.map((square, i) => ({ ...square, shape: owners[i] ?? null }));

/** States kept after one move. Every press settles the grid, so there are
 *  seldom more than two. */
const MOST_STATES = 64;

const nameOf = ({ squares, offeredAgain }: ShapeGrid): string =>
  `${squares.map(({ shape }) => shape ?? "").join()}|${[...(offeredAgain ?? [])].sort((a, b) => a - b).join()}`;

/** Plays the moves by every reading of each, also mixed. */
const stateAll = (
  start: ShapeGrid,
  moves: readonly ShapeMove[]
): StatedMove[] => {
  let now: ShapeGrid[] = [start];
  return moves.map((move) => {
    const next = new Map<
      string,
      { grid: ShapeGrid; after: Set<number>; readings: Set<number> }
    >();
    now.forEach((grid, i) => {
      for (const [reading, stepsOf] of READINGS.entries()) {
        const after = playSteps(grid, stepsOf(move));
        const name = nameOf(after);
        const same = next.get(name);
        if (same) {
          same.after.add(i);
          same.readings.add(reading);
        } else if (next.size < MOST_STATES) {
          next.set(name, {
            grid: after,
            after: new Set([i]),
            readings: new Set([reading]),
          });
        }
      }
    });
    const states = [...next.values()];
    now = states.map(({ grid }) => grid);
    return {
      ...move,
      states: states.map(({ grid, after, readings }) => ({
        owners: grid.squares.map(({ shape }) => shape),
        offeredAgain: [...(grid.offeredAgain ?? [])],
        after: [...after],
        passedBefore: readings.size > 1 ? null : readings.has(1),
      })),
    };
  });
};

type AllowedOwners = ReadonlyMap<number, readonly (number | null)[]>;

const jobOf = (
  kind: ShapeJob["kind"],
  start: ShapeGrid,
  moves: readonly ShapeMove[],
  places: readonly GridShape[],
  allowed: AllowedOwners
): ShapeJob => {
  const stated = stateAll(start, moves);
  return {
    kind,
    moves: stated,
    places: [...places],
    planned: (stated.at(-1)?.states ?? []).flatMap(({ owners }, i) =>
      [...allowed].every(([square, may]) => may.includes(owners[square]!))
        ? [i]
        : []
    ),
  };
};

/** The least change of the Additive part worth measuring by, in percent
 *  points. */
const LEAST_CHANGE = 1;

/**
 * One Grid shape goes away and comes back with every square as it was. One
 * whose squares no other touches goes first, then the one with the fewest
 * moves, then the one that changes the sum most. Null when none does.
 */
const planMeasuring = (
  account: ResearchAccount,
  start: ShapeGrid
): ShapeJob | null => {
  const { squares, shapes } = start;
  const present: AllowedOwners = new Map(
    squares.flatMap(({ level, shape }, i) =>
      level >= 1 && shape !== null ? [[i, [shape]] as const] : []
    )
  );
  const touched = shapes.map((place, shape) =>
    touchedSquares(shape, place).filter((i) => (squares[i]?.level ?? 0) >= 1)
  );
  const found = shapes.flatMap((lying, shape) => {
    const to = waitingPlaces(squares, shapes, shapes, [shape]).get(shape);
    if (!to || samePlace(to, lying) || !canPress(shapes, shape)) {
      return [];
    }
    const away: ShapeMove = { shape, kind: "aside", to };
    const [state, ...others] = stateAll(start, [away])[0]!.states;
    if (state === undefined || others.length > 0) {
      return [];
    }
    const after = withOwners(squares, state.owners);
    const change = Math.abs(
      additiveChange(account, { ...account, squares: after })
    );
    if (change < LEAST_CHANGE) {
      return [];
    }
    const back = findMoves(
      {
        squares: after,
        from: shapes.map((place, i) =>
          i === shape ? { ...place, x: to.x, y: to.y } : place
        ),
        to: shapes,
        offeredAgain: new Set(state.offeredAgain),
        owners: present,
      },
      () => 1
    );
    const job = jobOf("measure", start, [away, ...back.moves], shapes, present);
    const isShared = touched[shape]!.some((square) =>
      touched.some((other, i) => i !== shape && other.includes(square))
    );
    return back.asPlanned &&
      job.planned.length === job.moves.at(-1)!.states.length
      ? [{ job, isShared, change }]
      : [];
  });
  found.sort(
    (a, b) =>
      Number(a.isShared) - Number(b.isShared) ||
      a.job.moves.length - b.job.moves.length ||
      b.change - a.change
  );
  return found[0]?.job ?? null;
};

export const planShapeJob = ({
  account: given,
  shapes,
  offeredAgain,
  multiplier,
  known,
  mayMeasure,
  layout,
}: ShapeJobRequest): ShapeJob => {
  // The Research screen is open, so its totals are counted anew.
  const { counted: _, ...account } = given;
  const { squares } = account;
  const start: ShapeGrid = {
    squares,
    shapes,
    offeredAgain: new Set(offeredAgain),
  };
  const { outside, measured } = outsideOf(account, multiplier, known);
  const measuring =
    mayMeasure && !measured ? planMeasuring(account, start) : null;
  if (measuring !== null) {
    return measuring;
  }

  const planFrom = (of: readonly GridSquare[], lying: readonly GridShape[]) =>
    planShapesAlone({
      account: { ...account, squares: of },
      multiplier: outside,
      shapes: lying,
    });
  /** What an earlier Run left is finished unless something better is open
   *  from there. */
  const isBest = (to: readonly GridShape[]): boolean => {
    const owners = plannedOwners(squares, to);
    const there = squares.map((square, i) => {
      const may = owners.get(i);
      return may ? { ...square, shape: may[0] ?? null } : square;
    });
    return planFrom(there, to).moves.length === 0;
  };
  const wanted =
    layout === null || layoutFault(layout.places, shapes.length) !== null
      ? null
      : shapes.map(({ angle }, i) => ({
          x: layout.places[i]!.x,
          y: layout.places[i]!.y,
          angle,
        }));
  let to: readonly GridShape[];
  if (wanted !== null && (layout?.given === true || isBest(wanted))) {
    to = wanted;
  } else {
    const plan = planFrom(squares, shapes);
    if (plan.moves.length === 0) {
      return { kind: "place", moves: [], places: [...shapes], planned: [] };
    }
    to = plan.shapes;
  }
  const { moves } = findMoves(
    { squares, from: shapes, to, offeredAgain: start.offeredAgain },
    (of) => expPerHour({ ...account, squares: of }, outside).value
  );
  return jobOf("place", start, moves, to, plannedOwners(squares, to));
};
