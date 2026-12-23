/**
 * Which Grid shape owns a Grid square: the game's own rule, on plain data.
 *
 * @see docs/game-data/research.md
 */
import type { GridShape, GridSquare } from "@/types/research";
import { isSquareOpen } from "./rules";
import { COLUMNS, type Point, SHAPES, SQUARES } from "./tables";

/** Pixels from one Grid square to the next. */
const PITCH = 30;
/** The first point of square 0, and how far apart a square's points are. */
const FIRST = { x: 18, y: 27 };
const SPREAD = 21;
const ROWS = 12;

/** The four points of a Grid square the game tests, in its order: top left,
 *  top right, bottom left, bottom right. */
const POINTS: readonly (readonly Point[])[] = Array.from(
  { length: COLUMNS * ROWS },
  (_, square) => {
    const x = FIRST.x + PITCH * (square % COLUMNS);
    const y = FIRST.y + PITCH * Math.floor(square / COLUMNS);
    return [
      { x, y },
      { x: x + SPREAD, y },
      { x, y: y + SPREAD },
      { x: x + SPREAD, y: y + SPREAD },
    ];
  }
);
const pointsOf = (square: number): readonly Point[] => POINTS[square] ?? [];

/** The game's own rounding of a degree: a corner is rounded to a whole
 *  number, so the last digits can count. */
const DEGREE = 0.01745329251994278;

/** The corners of a Grid shape where it lies on the grid. */
export const cornersAt = (shape: number, place: GridShape): Point[] => {
  const info = SHAPES[shape];
  if (!info) {
    return [];
  }
  const middle = { x: info.width / 2, y: info.height / 2 };
  const cos = Math.cos(DEGREE * place.angle);
  const sin = Math.sin(DEGREE * place.angle);
  return info.outline.map((corner) => {
    const x = corner.x - middle.x;
    const y = corner.y - middle.y;
    return {
      x: Math.round(middle.x + place.x + x * cos - y * sin),
      y: Math.round(middle.y + place.y + x * sin + y * cos),
    };
  });
};

const isInside = (point: Point, corners: readonly Point[]): boolean => {
  let inside = false;
  let b = corners.at(-1)!;
  for (const a of corners) {
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < (b.x - a.x) * ((point.y - a.y) / (b.y - a.y)) + a.x
    ) {
      inside = !inside;
    }
    b = a;
  }
  return inside;
};

/** Whether a shape with these corners touches a Grid square: one of the
 *  four points is inside. */
const touches = (corners: readonly Point[], square: number): boolean =>
  pointsOf(square).some((point) => isInside(point, corners));

export type Box = { left: number; top: number; right: number; bottom: number };

/** The smallest box around some corners. */
export const boxAround = (corners: readonly Point[]): Box => {
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
};

/** The Grid squares in use that a Grid shape touches at a place. */
export const touchedSquares = (shape: number, place: GridShape): number[] => {
  const corners = cornersAt(shape, place);
  const { left, top, right, bottom } = boxAround(corners);
  // Only the squares near its outline: a search asks for many places.
  const from = (edge: number, first: number): number =>
    Math.max(0, Math.floor((edge - first - SPREAD) / PITCH));
  const to = (edge: number, first: number, count: number): number =>
    Math.min(count - 1, Math.floor((edge - first) / PITCH));
  const [firstColumn, firstRow] = [from(left, FIRST.x), from(top, FIRST.y)];
  const lastColumn = to(right, FIRST.x, COLUMNS);
  const lastRow = to(bottom, FIRST.y, ROWS);
  const touched: number[] = [];
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const square = row * COLUMNS + column;
      if (SQUARES.has(square) && touches(corners, square)) {
        touched.push(square);
      }
    }
  }
  return touched;
};

/** Where the game lets a Grid shape be dragged: the picture as it lies
 *  unturned stays inside these, in the coordinates of its place. */
export const SHAPE_LIMITS = { left: 10, top: 20, right: 616, bottom: 375 };

/** The points at which a press takes a Grid shape: inside it and outside every
 *  higher number, since the game selects the highest where shapes lie on top of
 *  each other. */
function* pressPoints(
  shapes: readonly GridShape[],
  shape: number
): Generator<Point> {
  const place = shapes[shape];
  if (!place) {
    return;
  }
  const own = cornersAt(shape, place);
  const above = shapes
    .map((other, i) => (i > shape ? cornersAt(i, other) : []))
    .slice(shape + 1);
  const { left, top, right, bottom } = boxAround(own);
  // A press needs a spot, not a pixel: every fourth one is looked at.
  for (let y = top + 2; y < bottom; y += 4) {
    for (let x = left + 2; x < right; x += 4) {
      const point = { x, y };
      if (
        isInside(point, own) &&
        !above.some((corners) => isInside(point, corners))
      ) {
        yield point;
      }
    }
  }
}

/** The Grid shape a press at a point takes; null when none lies there. */
export const shapeAt = (
  shapes: readonly GridShape[],
  point: Point
): number | null => {
  const shape = shapes.findLastIndex((place, i) =>
    isInside(point, cornersAt(i, place))
  );
  return shape < 0 ? null : shape;
};

/** Whether the player can press a Grid shape where it lies. */
export const canPress = (
  shapes: readonly GridShape[],
  shape: number
): boolean => !pressPoints(shapes, shape).next().done;

/** Where to press a Grid shape, in the coordinates of its place: of the points
 *  that take it, the one farthest from every one that does not. Null when no
 *  point does. */
export const pressPoint = (
  shapes: readonly GridShape[],
  shape: number
): Point | null => {
  const points = [...pressPoints(shapes, shape)];
  const taken = new Set(points.map(({ x, y }) => `${x},${y}`));
  /** How many steps around a point take the shape too. */
  const roomAt = ({ x, y }: Point): number => {
    for (let by = 4; ; by += 4) {
      for (const dx of [-by, 0, by]) {
        for (const dy of [-by, 0, by]) {
          if (!taken.has(`${x + dx},${y + dy}`)) {
            return by;
          }
        }
      }
    }
  };
  let best: { point: Point; room: number } | null = null;
  for (const point of points) {
    const room = roomAt(point);
    if (best === null || room > best.room) {
      best = { point, room };
    }
  }
  return best?.point ?? null;
};

/** The Research grid as the game has it in memory. */
export type ShapeGrid = {
  readonly squares: readonly GridSquare[];
  /** Where the owned Grid shapes lie, by number. The Save has 20 places
   *  whatever the player owns: leave the rest out. */
  readonly shapes: readonly GridShape[];
  /** Squares a Grid shape left that the game offers to every shape once
   *  more. The Save does not have them. Left out: none. */
  readonly offeredAgain?: ReadonlySet<number>;
};

/** The press on a Grid shape, or its drag, and the passes the game makes
 *  over the squares with the shape there. */
export type ShapeStep = {
  shape: number;
  /** Left out: the shape is pressed where it lies. */
  to?: Point;
  passes: number;
};

/**
 * One pass of the game over the squares, with `selected` the Grid shape
 * pressed last. It looks only at open squares that have no shape or the
 * selected one. The selected shape takes what it touches. A square it left
 * is offered to every shape: in this pass by the bottom right point, in the
 * next one that looks at it by all four, where the last point touched
 * decides. The highest number wins a point.
 */
const playPass = (grid: ShapeGrid, selected: number): ShapeGrid => {
  const corners = grid.shapes.map((place, shape) => cornersAt(shape, place));
  const highestAt = (point: Point): number =>
    corners.findLastIndex((outline) => isInside(point, outline));
  const offeredAgain = new Set(grid.offeredAgain);

  /** The new owner; also keeps `offeredAgain` up to date. */
  const settleOwner = (index: number, owner: number | null): number | null => {
    const points = pointsOf(index);
    if (offeredAgain.delete(index)) {
      return points.map(highestAt).findLast((shape) => shape >= 0) ?? owner;
    }
    if (touches(corners[selected] ?? [], index)) {
      return selected;
    }
    if (owner === null) {
      return null;
    }
    offeredAgain.add(index);
    const next = highestAt(points.at(-1)!);
    return next >= 0 ? next : null;
  };

  const squares = grid.squares.map((square, index) =>
    (square.shape === null || square.shape === selected) &&
    isSquareOpen(grid.squares, index)
      ? { ...square, shape: settleOwner(index, square.shape) }
      : square
  );
  return { ...grid, squares, offeredAgain };
};

/** The grid after some presses and drags of Grid shapes, one after the
 *  other: which shape owns each square then. */
export const playSteps = (
  start: ShapeGrid,
  steps: readonly ShapeStep[]
): ShapeGrid => {
  let grid = start;
  for (const { shape, to, passes } of steps) {
    if (to) {
      const shapes = grid.shapes.map((place, i) =>
        i === shape ? { ...place, x: to.x, y: to.y } : place
      );
      grid = { ...grid, shapes };
    }
    for (let pass = 0; pass < passes; pass++) {
      grid = playPass(grid, shape);
    }
  }
  return grid;
};
