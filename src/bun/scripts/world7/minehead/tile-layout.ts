import type { GridSize } from "@/shared/minehead/tables";
import type { Rect } from "../../../game/game";

const TILE = 52;
const COLUMN_STEP = 58;
const ROW_STEP = 60;

/**
 * Where each tile of a grid takes a click and is drawn, row by row (ADR 0075).
 * The formula is the game's own code for all 17 grids. Only 7x4 was seen live
 * (#539): there every tile lay where it says.
 */
export const tileRects = ({ columns, rows }: GridSize): Rect[] =>
  Array.from({ length: columns * rows }, (_, i) => ({
    x: 483 - 29 * columns + COLUMN_STEP * (i % columns),
    y: 303 - 30 * rows + ROW_STEP * Math.floor(i / columns),
    width: TILE,
    height: TILE,
  }));
