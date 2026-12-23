import { describe, expect, it } from "bun:test";
import {
  boxAround,
  canPress,
  cornersAt,
  playSteps,
  pressPoint,
  type ShapeGrid,
  touchedSquares,
} from "./shapes";
import { KNOWN, rate, RESEARCH, withSquares } from "./testing/known-account";

const BLUE_CIRCLE = 1;
const GREEN_MICROSQUARE = 2;
const CYAN_HEXAGON = 3;
const GOLDEN_RECTANGLE = 4;
const MAROON_TRIANGLE = 6;

describe("The Grid squares a Grid shape touches", () => {
  // The Golden Rectangle's outline is 111 wide and 80 high. A square's four
  // points are 21 apart, the first at (18, 27) in square 0.
  it("are the squares in use with one of their four points inside it", () => {
    // From (300, 90) to (411, 170): only the right points of column 9, the
    // left ones of column 13 and the lower ones of row 2 are inside.
    expect(
      touchedSquares(GOLDEN_RECTANGLE, { x: 300, y: 90, angle: 0 })
    ).toEqual([49, 50, 51, 52, 69, 70, 71, 72, 89, 90, 91, 92, 93]);
  });

  it("follow the angle it is turned to", () => {
    // Upright about the middle of its picture, (355.5, 131.5): from
    // (317, 76) to (397, 187).
    expect(
      touchedSquares(GOLDEN_RECTANGLE, { x: 300, y: 90, angle: 90 })
    ).toEqual([31, 50, 51, 52, 70, 71, 72, 90, 91, 92, 110, 111, 112]);
  });

  it("turn clockwise", () => {
    // Its corners are then at (325, 71), (383, 181) and (320, 212).
    expect(
      touchedSquares(MAROON_TRIANGLE, { x: 280, y: 110, angle: 90 })
    ).toEqual([50, 70, 71, 90, 91, 110, 111, 112]);
  });
});

/** The known Save's grid with the four Grid shapes it owns. */
const KNOWN_GRID: ShapeGrid = {
  squares: KNOWN.squares,
  shapes: RESEARCH.shapes.slice(0, 4),
};

const rateOf = ({ squares }: ShapeGrid): number =>
  Math.round(rate({ ...KNOWN, squares }));

describe("Moving a Grid shape", () => {
  it("gives the rates seen on screen (#365)", () => {
    const { x, y } = KNOWN_GRID.shapes[CYAN_HEXAGON]!;
    const away = playSteps(KNOWN_GRID, [
      { shape: CYAN_HEXAGON, to: { x: 500, y: 300 }, passes: 1 },
    ]);
    expect(rateOf(away)).toBe(12_109_129);

    const pressed = playSteps(away, [{ shape: CYAN_HEXAGON, passes: 1 }]);
    expect(rateOf(pressed)).toBe(12_721_648);

    const back = playSteps(pressed, [
      { shape: CYAN_HEXAGON, to: { x, y }, passes: 1 },
    ]);
    expect(rateOf(back)).toBe(13_095_199);
  });
});

/** The owner of each open square that has one. */
const ownersOf = ({ squares }: ShapeGrid): Record<number, number> =>
  Object.fromEntries(
    squares.flatMap(({ shape }, i) => (shape === null ? [] : [[i, shape]]))
  );

const withoutOwners = (grid: ShapeGrid): ShapeGrid => ({
  ...grid,
  squares: grid.squares.map((square) => ({ ...square, shape: null })),
});

const press = (shape: number, passes = 1) => ({ shape, passes });

describe("The owners in the known Save", () => {
  it("come out of a press on each Grid shape where the Save has it", () => {
    // The first shape pressed keeps a shared square: the diamond before the
    // hexagon (71), and the hexagon before the circle (70 and 89).
    const owners = ownersOf(
      playSteps(withoutOwners(KNOWN_GRID), [
        press(0),
        press(CYAN_HEXAGON),
        press(BLUE_CIRCLE),
        press(GREEN_MICROSQUARE),
      ])
    );
    expect(owners).toEqual(ownersOf(KNOWN_GRID));
  });

  it("stay when every shape is pressed where it lies", () => {
    const pressed = playSteps(
      KNOWN_GRID,
      KNOWN_GRID.shapes.map((_, shape) => press(shape, 3))
    );
    expect(ownersOf(pressed)).toEqual(ownersOf(KNOWN_GRID));
  });
});

describe("A bought square, and those it opens", () => {
  it("have no owner until the Grid shape on them is pressed", () => {
    // The circle lies on 69, 88 and 89; none is open before 89 is bought.
    const closed = withoutOwners({
      ...KNOWN_GRID,
      squares: KNOWN.squares.map((square) => ({ ...square, level: 0 })),
    });
    const before = playSteps(closed, [press(BLUE_CIRCLE)]);
    expect(ownersOf(before)).toEqual({});

    const bought: ShapeGrid = {
      ...before,
      squares: withSquares(
        { ...KNOWN, squares: before.squares },
        {
          89: { level: 1 },
        }
      ).squares,
    };
    const otherPressed = playSteps(bought, [press(GREEN_MICROSQUARE, 3)]);
    expect(ownersOf(otherPressed)).toEqual({});
    expect(ownersOf(playSteps(otherPressed, [press(BLUE_CIRCLE)]))).toEqual({
      69: BLUE_CIRCLE,
      88: BLUE_CIRCLE,
      89: BLUE_CIRCLE,
    });
  });
});

describe("A shared square", () => {
  const SQUARE = 109;
  const AWAY = { x: 500, y: 300 };
  /** Places by the points of square 109 they cover: (288, 177), (309, 177),
   *  (288, 198) and (309, 198). */
  const ON = {
    green: { x: 285, y: 173 },
    hexagon: { x: 265, y: 155 },
    hexagonBottomLeft: { x: 238, y: 187 },
    hexagonBottomRight: { x: 290, y: 187 },
    rectangle: { x: 240, y: 150 },
    rectangleTopLeft: { x: 185, y: 110 },
  };

  /** Five shapes, away unless placed, and square 109 with an owner. */
  const grid = (
    places: Record<number, { x: number; y: number }>,
    shape: number | null
  ): ShapeGrid => ({
    squares: Array.from({ length: 240 }, (_, i) => ({
      level: 0,
      shape: i === SQUARE ? shape : null,
    })),
    shapes: Array.from({ length: 5 }, (_, i) => ({
      ...(places[i] ?? AWAY),
      angle: 0,
    })),
  });

  const owner = ({ squares }: ShapeGrid): number | null =>
    squares[SQUARE]!.shape;

  /** The microsquare owns the square and is dragged away from it. */
  const greenLeaves = (
    places: Record<number, { x: number; y: number }>
  ): ShapeGrid =>
    playSteps(
      grid({ [GREEN_MICROSQUARE]: ON.green, ...places }, GREEN_MICROSQUARE),
      [{ shape: GREEN_MICROSQUARE, to: AWAY, passes: 1 }]
    );

  it("goes to the pressed shape while it is free, and stays with it", () => {
    const both = grid(
      {
        [CYAN_HEXAGON]: ON.hexagon,
        [GOLDEN_RECTANGLE]: ON.rectangle,
      },
      null
    );
    expect(owner(playSteps(both, [press(GREEN_MICROSQUARE)]))).toBeNull();
    const taken = playSteps(both, [press(CYAN_HEXAGON)]);
    expect(owner(taken)).toBe(CYAN_HEXAGON);
    expect(owner(playSteps(taken, [press(GOLDEN_RECTANGLE, 3)]))).toBe(
      CYAN_HEXAGON
    );
  });

  it("goes in the pass its shape leaves to the highest number on its bottom right point", () => {
    expect(
      owner(
        greenLeaves({
          [CYAN_HEXAGON]: ON.hexagon,
          [GOLDEN_RECTANGLE]: ON.rectangle,
        })
      )
    ).toBe(GOLDEN_RECTANGLE);
    expect(
      owner(
        greenLeaves({
          [CYAN_HEXAGON]: ON.hexagonBottomRight,
          [GOLDEN_RECTANGLE]: ON.rectangleTopLeft,
        })
      )
    ).toBe(CYAN_HEXAGON);
  });

  it("goes in the next pass to a shape on any of its points", () => {
    const left = greenLeaves({ [GOLDEN_RECTANGLE]: ON.rectangleTopLeft });
    expect(owner(left)).toBeNull();
    expect(owner(playSteps(left, [press(GREEN_MICROSQUARE)]))).toBe(
      GOLDEN_RECTANGLE
    );
  });

  it("goes in the next pass by the last point touched, before the number", () => {
    const left = greenLeaves({
      [CYAN_HEXAGON]: ON.hexagonBottomLeft,
      [GOLDEN_RECTANGLE]: ON.rectangleTopLeft,
    });
    expect(owner(left)).toBeNull();
    expect(owner(playSteps(left, [press(GREEN_MICROSQUARE)]))).toBe(
      CYAN_HEXAGON
    );
  });

  it("goes in the next pass to the highest number on that point", () => {
    // Blue circle and rectangle both have the top left point only.
    const left = greenLeaves({
      [BLUE_CIRCLE]: { x: 240, y: 130 },
      [GOLDEN_RECTANGLE]: ON.rectangleTopLeft,
    });
    expect(owner(left)).toBeNull();
    expect(owner(playSteps(left, [press(BLUE_CIRCLE)]))).toBe(GOLDEN_RECTANGLE);
  });

  it("is free again after the next pass, for the pressed shape only", () => {
    const left = playSteps(greenLeaves({}), [press(GREEN_MICROSQUARE)]);
    const moved = playSteps(left, [
      { shape: GOLDEN_RECTANGLE, to: ON.rectangle, passes: 0 },
    ]);
    expect(owner(playSteps(moved, [press(GREEN_MICROSQUARE, 3)]))).toBeNull();
    expect(owner(playSteps(moved, [press(GOLDEN_RECTANGLE)]))).toBe(
      GOLDEN_RECTANGLE
    );
  });

  it("is offered to all once more when the shape it was handed to is pressed", () => {
    const handed = greenLeaves({ [CYAN_HEXAGON]: ON.hexagon });
    expect(owner(handed)).toBe(CYAN_HEXAGON);
    const covered = playSteps(handed, [
      { shape: GOLDEN_RECTANGLE, to: ON.rectangle, passes: 3 },
    ]);
    expect(owner(covered)).toBe(CYAN_HEXAGON);
    const pressed = playSteps(covered, [press(CYAN_HEXAGON)]);
    expect(owner(pressed)).toBe(GOLDEN_RECTANGLE);
  });
});

describe("Where to press a Grid shape", () => {
  const at = (x: number, y: number) => ({ x, y, angle: 0 });
  // The circle's picture is 59 by 59, the microsquare's 33 by 33.
  const DIAMOND_AWAY = at(500, 300);

  it("is well inside it when nothing lies on it", () => {
    const { x, y } = pressPoint([DIAMOND_AWAY, at(100, 100)], BLUE_CIRCLE)!;
    expect(Math.hypot(x - 129, y - 129)).toBeLessThan(6);
  });

  it("is outside every higher number that lies on it", () => {
    const shapes = [DIAMOND_AWAY, at(100, 100), at(113, 113)];
    const { x, y } = pressPoint(shapes, BLUE_CIRCLE)!;
    const { left, right, top, bottom } = boxAround(
      cornersAt(GREEN_MICROSQUARE, shapes[2]!)
    );
    expect(x < left || x > right || y < top || y > bottom).toBe(true);
    // The higher one is pressed as if it lay alone.
    expect(pressPoint(shapes, GREEN_MICROSQUARE)).toEqual(
      pressPoint([DIAMOND_AWAY, at(500, 200), at(113, 113)], GREEN_MICROSQUARE)
    );
  });

  it("is nowhere for one wholly under a higher number", () => {
    const shapes = [at(120, 104), at(40, 200), at(40, 300), at(98, 100)];
    expect(pressPoint(shapes, 0)).toBeNull();
    expect(canPress(shapes, 0)).toBe(false);
  });
});
