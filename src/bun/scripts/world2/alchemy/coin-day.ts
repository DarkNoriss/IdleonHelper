// The coins of the day on disk (#645): without them each start of the app would
// allow another share. It is written before a purchase is clicked, so a Run
// that is stopped, or an app that ends right after, has counted it.

import { readFileSync } from "node:fs";
import { isLaterDay } from "../../../../shared/alchemy/due";
import { clockOf, secondsToResetOf } from "../../../save/game-clock";
import type { SaveSnapshot } from "../../../save/save-holder";
import { replaceFile } from "../../../utils/replace-file";

export type CoinDay = {
  /** The daily reset that ends it, by the game's clock in ms. */
  reset: number;
  /** What the character being played held at the first look of that day. */
  atFirstLook: number;
  spent: number;
};

export type CoinDayStore = {
  /** null when none was kept yet. Throws when it cannot be read. */
  read: () => CoinDay | null;
  /** On disk when it returns. Throws when it cannot be written. */
  write: (day: CoinDay) => void;
};

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const dayIn = (kept: unknown): CoinDay | null => {
  if (typeof kept !== "object" || kept === null) {
    return null;
  }
  const { reset, atFirstLook, spent } = kept as Record<string, unknown>;
  return isAmount(reset) && isAmount(atFirstLook) && isAmount(spent)
    ? { reset, atFirstLook, spent }
    : null;
};

export const createCoinDayStore = (file: () => string): CoinDayStore => ({
  read: () => {
    let text: string;
    try {
      text = readFileSync(file(), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
    const day = dayIn(JSON.parse(text));
    if (day === null) {
      throw new Error("it holds something else");
    }
    return day;
  },
  write: (day) => replaceFile(file(), JSON.stringify(day)),
});

/** The daily reset after a Save, by the game's clock in ms; null when it does
 *  not say. */
export const resetOf = (latest: Pick<SaveSnapshot, "save">): number | null => {
  const [clock, toReset] = [clockOf(latest), secondsToResetOf(latest)];
  return clock === null || toReset === null ? null : (clock + toReset) * 1000;
};

/** The day that a Save belongs to. The reset it gives can differ by some
 *  seconds from Save to Save, and one from before the reset that is kept still
 *  counts for that. */
export const coinDayOf = (
  kept: CoinDay | null,
  { reset, coins }: { reset: number; coins: number }
): CoinDay =>
  kept === null || isLaterDay(reset, kept.reset)
    ? { reset, atFirstLook: coins, spent: 0 }
    : kept;
