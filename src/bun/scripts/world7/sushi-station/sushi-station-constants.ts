import {
  getClickOptionsFromPreset,
  getDragOptionsFromPreset,
} from "../../../game/game-defaults";

export const SUSHI_GRID = {
  ROWS: 8,
  COLUMNS: 15,
  FIRST_POSITION: { x: 49, y: 85 },
  X_STEP: 47,
  Y_STEP: 47,
} as const;

export const SUSHI_DRAG_OPTIONS = getDragOptionsFromPreset("3x", true);
export const SUSHI_CLICK_OPTIONS = getClickOptionsFromPreset("3x");

export const SUSHI_PATH = "ui/map/world-7/sushi-station";

export const SUSHI_TIERS_ON = `${SUSHI_PATH}/sushi_tiers`;
export const SUSHI_TIERS_OFF = `${SUSHI_PATH}/sushi_tiers_off`;
export const SUSHI_TAB = `${SUSHI_PATH}/sushi_sushi`;
export const SUSHI_UPGRADE_TAB = `${SUSHI_PATH}/sushi_upgrade`;
