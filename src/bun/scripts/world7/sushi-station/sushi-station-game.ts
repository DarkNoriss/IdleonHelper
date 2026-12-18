// Sushi Station steps on the Game, shared by the sushi scripts.

import type {
  Classification,
  Game,
  HsvMatcher,
  LookOptions,
  Point,
  Rect,
} from "../../../game/game";
import { UPGRADER_UI_MATCHER } from "../../_shared/upgrader/index";
import {
  GRID_SLOT,
  GRID_SLOT_RED,
  GRID_SLOT_YELLOW,
  pointToCellIndex,
  SUSHI_HSV_LOWER,
  SUSHI_HSV_UPPER,
  SUSHI_TAB,
  SUSHI_TEMPLATES,
  SUSHI_TIERS_OFF,
  SUSHI_TIERS_ON,
} from "./sushi-station-constants";

const SUSHI_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { ...SUSHI_HSV_LOWER },
  upper: { ...SUSHI_HSV_UPPER },
};

type Log = (msg: string) => void;

/** Clicks the sushi tab if it shows as inactive (one look, no wait). */
export const activateSushiTab = async (game: Game, log: Log): Promise<void> => {
  const tab = await game.look({
    image: SUSHI_TAB,
    matcher: UPGRADER_UI_MATCHER,
  });
  if (tab[0] !== undefined) {
    log("sushi tab inactive, clicking to activate");
    await game.click(tab[0].point);
  }
};

/** Turns the tier labels on if they are off; false if they would not turn on. */
export const ensureTiersVisible = async (
  game: Game,
  log: Log
): Promise<boolean> => {
  const visibility = await game.look({
    tiersOn: { image: SUSHI_TIERS_ON },
    tiersOff: { image: SUSHI_TIERS_OFF },
  });

  const tiersOff = visibility.tiersOff[0];
  if (tiersOff === undefined) {
    return true;
  }

  log("tiers off, clicking to enable");
  await game.click(tiersOff.point);
  const confirm = await game.look({ image: SUSHI_TIERS_ON });
  if (confirm.length === 0) {
    log("failed to enable tiers");
    return false;
  }
  log("tiers enabled");
  return true;
};

/**
 * Reads what sits in each region through the sushi colour filter: one
 * Classification per region, in order, so a region's index is its cell.
 */
export const readSushiCells = (
  game: Game,
  regions: Rect[],
  templates: string[] = SUSHI_TEMPLATES,
  options?: LookOptions
): Promise<Classification[]> =>
  game.classify({ regions, templates, matcher: SUSHI_MATCHER }, options);

export type Calibration = {
  availableCells: Set<number>;
  /** The board as read during calibration, one Classification per cell. */
  cells: Classification[];
  /** Raw Sightings per slot colour, and occupied cells, for the log. */
  counts: { normal: number; red: number; yellow: number; occupied: number };
};

/**
 * The board's unlocked cells: every cell an empty slot (any colour) is seen
 * on, plus every cell a sushi already sits on.
 */
export const calibrateAvailableCells = async (
  game: Game,
  regions: Rect[]
): Promise<Calibration> => {
  const slots = await game.look({
    normal: { image: GRID_SLOT },
    red: { image: GRID_SLOT_RED },
    yellow: { image: GRID_SLOT_YELLOW },
  });
  const cells = await readSushiCells(game, regions);

  const availableCells = new Set<number>();
  const addPoint = (point: Point): void => {
    const cell = pointToCellIndex(point);
    if (cell !== null) {
      availableCells.add(cell);
    }
  };
  for (const sighting of [...slots.normal, ...slots.red, ...slots.yellow]) {
    addPoint(sighting.point);
  }
  let occupied = 0;
  cells.forEach((cell, index) => {
    if (cell.match !== null) {
      availableCells.add(index);
      occupied++;
    }
  });

  return {
    availableCells,
    cells,
    counts: {
      normal: slots.normal.length,
      red: slots.red.length,
      yellow: slots.yellow.length,
      occupied,
    },
  };
};
