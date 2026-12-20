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
    await game.click(COOK_TIER_SUSHI, {
      ...SUSHI_CLICK_OPTIONS,
      times: clicks,
    });
    rounds.push(clicks);
    shown = await settledTier(game, to, clicks);
  }
  return { shown, rounds };
};

/**
 * The bar's Tier once the round's clicks have landed. The game works
 * through a round's clicks after `click` returns, so a read right after can
 * trail by a few Tiers (#244 pass 5: 34 clicks read as 3 short, and the 3
 * made up wrapped the bar to Tier 1). `to` ends it at once: a round of fewer
 * clicks than the max passes `to` only on its last click. Otherwise the label
 * is read until it stops moving for `FUEL_BAR_SETTLE_MS`.
 */
const settledTier = async (
  game: Pick<Game, "readSlots">,
  to: number,
  clicks: number
): Promise<number | null> => {
  let read = await game.readSlots(FUEL_BAR_REQUEST);
  // One wait a Tier the label may still move through, and one to settle.
  for (let waits = 0; waits <= clicks; waits++) {
    const shown = tierOf(read.slots[0]);
    if (shown === to || read.timedOut) {
      return shown;
    }
    read = await game.readSlots({
      ...FUEL_BAR_REQUEST,
      until: {
        previous: read.slots,
        watch: [0],
        timeoutMs: FUEL_BAR_SETTLE_MS,
      },
    });
  }
  return tierOf(read.slots[0]);
};
