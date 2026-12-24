import type { ShakerUses } from "@/shared/daily-allowance";
import { SHAKER_KINDS, SHAKER_STAT } from "@/shared/sushi/shakers";
import { openSave, readArray, readNumber } from "./save-values";
import { SUSHI_UPGRADE } from "./sushi-station-formulas";

/**
 * The uses left on each Shaker the account has bought, in the game's order,
 * read from `Sushi` alone. Empty when none is bought; null when the Save has
 * no Sushi Station or a number of it cannot be read.
 *
 * @see docs/game-data/sushi-station.md (Shakers)
 */
export const parseShakerUses = (save: unknown): ShakerUses[] | null => {
  const sushi = readArray(openSave(save)?.root.Sushi);
  const levels = readArray(sushi?.[2]);
  const stats = readArray(sushi?.[4]);
  if (!levels || !stats) {
    return null;
  }
  const owned: ShakerUses[] = [];
  for (const kind of SHAKER_KINDS) {
    const level = readNumber(levels[SUSHI_UPGRADE[kind]]);
    const uses = readNumber(stats[SHAKER_STAT[kind]]);
    if (level === null) {
      return null;
    }
    if (level < 1) {
      continue;
    }
    if (uses === null) {
      return null;
    }
    owned.push({ kind, uses: Math.max(0, Math.floor(uses)) });
  }
  return owned;
};
