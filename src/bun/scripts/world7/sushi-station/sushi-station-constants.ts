import {
  getClickOptionsFromPreset,
  getDragOptionsFromPreset,
} from "../../../game/game-defaults";
import type { SlotState } from "./board-reader";

export const SUSHI_GRID = {
  ROWS: 8,
  COLUMNS: 15,
  FIRST_POSITION: { x: 49, y: 85 },
  X_STEP: 47,
  Y_STEP: 47,
} as const;

export const SUSHI_DRAG_OPTIONS = getDragOptionsFromPreset("3x", true);
export const SUSHI_CLICK_OPTIONS = getClickOptionsFromPreset("3x");

const SUSHI_PATH = "ui/map/world-7/sushi-station";

export const SUSHI_TIERS_ON = `${SUSHI_PATH}/sushi_tiers`;
export const SUSHI_TIERS_OFF = `${SUSHI_PATH}/sushi_tiers_off`;
export const SUSHI_COOK = `${SUSHI_PATH}/sushi_cook`;
export const SUSHI_TAB = `${SUSHI_PATH}/sushi_sushi`;
export const SUSHI_UPGRADE_TAB = `${SUSHI_PATH}/sushi_upgrade`;

// Snake-forward, top-left first. priorityCells[0] = first available cell
// scanning rows top-to-bottom, columns left-to-right. The sort assigns the
// highest-tier sushi to priorityCells[0], so the board ends up
// descending from top-left — the layout Wind of the East needs to chain.
export const getPriorityCells = (
  availableCells: ReadonlySet<number>
): number[] => {
  const result: number[] = [];
  for (let row = 0; row < SUSHI_GRID.ROWS; row++) {
    for (let col = 0; col < SUSHI_GRID.COLUMNS; col++) {
      const cell = row * SUSHI_GRID.COLUMNS + col;
      if (availableCells.has(cell)) {
        result.push(cell);
      }
    }
  }
  return result;
};

/** Empty owned Slots: owned cells with no sushi on them. */
export const countEmptyCells = (
  cells: readonly SlotState[],
  availableCells: ReadonlySet<number>
): number => {
  let empty = 0;
  for (const cell of availableCells) {
    if (cells[cell]?.kind === "empty") {
      empty++;
    }
  }
  return empty;
};
