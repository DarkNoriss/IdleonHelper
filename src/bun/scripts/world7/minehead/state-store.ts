import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { MineheadState, UnfinishedMineheadGame } from "@/types/scripts";
import type { StateStore } from "./minehead-memory";

const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" ? value : null;

const unfinishedIn = (kept: unknown): UnfinishedMineheadGame | null => {
  if (typeof kept !== "object" || kept === null) {
    return null;
  }
  const { hp, lives, turn, seenAt } = kept as Record<string, unknown>;
  return {
    hp: numberOrNull(hp),
    lives: numberOrNull(lives),
    turn: numberOrNull(turn),
    seenAt: numberOrNull(seenAt) ?? 0,
  };
};

/** @param file - Without one nothing is kept yet. One that does not read
 *   counts as "buys nothing", since a buy cannot be undone. */
export const createStateStore = (
  file: () => string,
  warn: (msg: string) => void
): StateStore => ({
  read: (): MineheadState => {
    try {
      const kept = JSON.parse(readFileSync(file(), "utf8")) as Partial<
        Record<keyof MineheadState, unknown>
      >;
      return {
        unfinished: unfinishedIn(kept.unfinished),
        buyingStoppedAt: numberOrNull(kept.buyingStoppedAt),
      };
    } catch (error) {
      const isMissing = (error as NodeJS.ErrnoException).code === "ENOENT";
      if (!isMissing) {
        warn(`what was kept of Minehead does not read: ${errorMessage(error)}`);
      }
      return { unfinished: null, buyingStoppedAt: isMissing ? null : 0 };
    }
  },
  write: (state) => {
    try {
      mkdirSync(dirname(file()), { recursive: true });
      writeFileSync(file(), JSON.stringify(state));
    } catch (error) {
      warn(`the state of Minehead was not kept: ${errorMessage(error)}`);
    }
  },
});
