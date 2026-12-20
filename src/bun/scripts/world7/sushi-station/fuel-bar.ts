// The fuel bar's Cook tier, read from the screen (#244 pass 4). The bar's
// sushi carries a Tier label in the Board's font, so the Board's label rule
// reads it. Counting the clicks alone drifted live: a lost click left the bar
// a Tier or two off, and the next Cycle counted from a trailing Save, so the
// Cooks fell to Tier 3 within a few Cycles.

import type {
  Game,
  Point,
  ReadSlotsRequest,
  SlotRead,
} from "../../../game/game";
import { SLOT_REGION, SLOT_SAMPLE, TIER_LABEL } from "./board-reader";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";

/** The sushi on the fuel bar: a click steps the Cook tier +1, wrapping from the max to 1 (#207, #209). */
export const COOK_TIER_SUSHI: Point = { x: 778, y: 210 };

/**
 * Where the fuel bar's Tier label reads with the Board's label rule (#244
 * pass 4: Tiers 1, 2, 9, 19, 35, 36 and 37 read exactly here, and not one
 * pixel off).
 */
export const FUEL_BAR_LABEL: Point = { x: 777, y: 204 };

/** One readSlots on the fuel bar's Tier label. */
export const FUEL_BAR_REQUEST: ReadSlotsRequest = {
  positions: [FUEL_BAR_LABEL],
  label: TIER_LABEL,
  sample: SLOT_SAMPLE,
  region: SLOT_REGION,
};

/** How long the read after the bar's clicks waits for its label to change. */
export const FUEL_BAR_SETTLE_MS = 1000;

/** Rounds of clicks toward the wanted Tier, each from the Tier read: a guard. */
export const FUEL_BAR_ATTEMPTS = 3;

/**
 * How many clicks on the fuel bar's sushi take the Cook tier from `from` to
 * `to`: each steps +1 and the max wraps to 1.
 */
export const cookTierClicks = (
  from: number,
  to: number,
  max: number
): number => (max <= 0 ? 0 : (((to - from) % max) + max) % max);

const tierOf = (read: SlotRead | undefined): number | null =>
  read?.value ?? null;

/** The Cook tier the fuel bar shows now, or null when its label does not read. */
export const readFuelBar = async (game: Pick<Game, "readSlots">) =>
  tierOf((await game.readSlots(FUEL_BAR_REQUEST)).slots[0]);

export type FuelBarSet = {
  /** The Tier the bar shows at the end; null when its label does not read. */
  shown: number | null;
  /** The clicks sent, one entry per round. */
  rounds: number[];
};

/**
 * Clicks the fuel bar from `from` (the Tier it shows) to `to`, reads it after
 * each round, and clicks again from the Tier read while it is off, at most
 * `FUEL_BAR_ATTEMPTS` rounds. A bar whose label does not read ends it.
 */
export const setFuelBar = async (
  game: Pick<Game, "readSlots" | "click">,
  from: number,
  to: number,
  max: number
): Promise<FuelBarSet> => {
  const rounds: number[] = [];
  let shown: number | null = from;
  while (shown !== null && shown !== to && rounds.length < FUEL_BAR_ATTEMPTS) {
    const clicks = cookTierClicks(shown, to, max);
    if (clicks === 0) {
      break;
    }
    const was: number = shown;
    await game.click(COOK_TIER_SUSHI, {
      ...SUSHI_CLICK_OPTIONS,
      times: clicks,
    });
    rounds.push(clicks);
    const first = await game.readSlots(FUEL_BAR_REQUEST);
    shown = tierOf(first.slots[0]);
    // The label may still show the Tier before the clicks: wait for it.
    if (shown === was) {
      const later = await game.readSlots({
        ...FUEL_BAR_REQUEST,
        until: {
          previous: first.slots,
          watch: [0],
          timeoutMs: FUEL_BAR_SETTLE_MS,
        },
      });
      shown = tierOf(later.slots[0]);
    }
  }
  return { shown, rounds };
};
