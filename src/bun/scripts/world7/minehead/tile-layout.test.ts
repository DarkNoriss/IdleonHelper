// Where the tiles lie, against the areas measured in the game's code for every
// grid (`docs/research/minehead-screens.md` on `research/minehead-screens`).

import { describe, expect, test } from "bun:test";
import { GRIDS } from "@/shared/minehead/tables";
import { tileRects } from "./tile-layout";

/** Columns, rows, then the first and last pixel of all tiles together. */
const AREAS = [
  [3, 3, 396, 564, 213, 385],
  [4, 3, 367, 593, 213, 385],
  [5, 3, 338, 622, 213, 385],
  [6, 3, 309, 651, 213, 385],
  [4, 4, 367, 593, 183, 415],
  [5, 4, 338, 622, 183, 415],
  [6, 4, 309, 651, 183, 415],
  [7, 4, 280, 680, 183, 415],
  [6, 5, 309, 651, 153, 445],
  [7, 5, 280, 680, 153, 445],
  [8, 5, 251, 709, 153, 445],
  [9, 5, 222, 738, 153, 445],
  [10, 5, 193, 767, 153, 445],
  [9, 6, 222, 738, 123, 475],
  [10, 6, 193, 767, 123, 475],
  [11, 6, 164, 796, 123, 475],
  [12, 6, 135, 825, 123, 475],
] as const;

describe("where the tiles lie", () => {
  test.each(AREAS)(
    "%d x %d: x %d to %d, y %d to %d",
    (columns, rows, left, right, top, bottom) => {
      const tiles = tileRects({ columns, rows });
      expect(tiles).toHaveLength(columns * rows);
      expect(tiles[0]).toEqual({ x: left, y: top, width: 52, height: 52 });
      expect(tiles.at(-1)).toEqual({
        x: right - 52,
        y: bottom - 52,
        width: 52,
        height: 52,
      });
    }
  );

  test("every grid of the game is among them", () => {
    const known = AREAS.map(([columns, rows]) => `${columns}x${rows}`);
    expect(
      GRIDS.map(({ columns, rows }) => `${columns}x${rows}`).sort()
    ).toEqual(known.sort());
  });

  test("row by row, as the rules module has them", () => {
    const tiles = tileRects({ columns: 7, rows: 4 });
    expect(tiles[6]).toMatchObject({ x: 628, y: 183 });
    expect(tiles[7]).toMatchObject({ x: 280, y: 243 });
  });
});
