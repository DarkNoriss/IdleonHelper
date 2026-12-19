// Sushi Station steps on the Game, shared by the sushi scripts.

import type { Game, LookOptions } from "../../../game/game";
import { UPGRADER_UI_MATCHER } from "../../_shared/upgrader/index";
import { boardRequest, type SlotState, slotState } from "./board-reader";
import {
  SUSHI_TAB,
  SUSHI_TIERS_OFF,
  SUSHI_TIERS_ON,
} from "./sushi-station-constants";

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
 * Reads the Board from its Tier labels (ADR 0008): one Slot state per
 * position, row-major, so a position's index is its cell.
 */
export const readSushiCells = async (
  game: Game,
  options?: LookOptions
): Promise<SlotState[]> =>
  (await game.readSlots(boardRequest(), options)).slots.map(slotState);

export type Calibration = {
  availableCells: Set<number>;
  /** The board as read during calibration, one Slot state per cell. */
  cells: SlotState[];
  /** Owned Slots and occupied ones, for the log. */
  counts: { slots: number; occupied: number };
};

/** The board's owned Slots (every position that is not locked), from one read. */
export const calibrateAvailableCells = async (
  game: Game
): Promise<Calibration> => {
  const cells = await readSushiCells(game);
  const availableCells = new Set<number>();
  let occupied = 0;
  cells.forEach((cell, index) => {
    if (cell.kind !== "locked") {
      availableCells.add(index);
    }
    if (cell.kind === "tier" || cell.kind === "unreadable") {
      occupied++;
    }
  });
  return {
    availableCells,
    cells,
    counts: { slots: availableCells.size, occupied },
  };
};
