import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import type { GridSquare } from "@/types/research";
import { companionBonus } from "./companions";
import { readArray, readNumber, readRecord } from "./save-values";

// What each Grid shape adds to the squares it owns, in percent, by shape
// number.
const SHAPE_BONUS_PCT = [25, 15, 50, 20, 20, 35, 25, 30, 35, 60] as const;

/** Every Grid square's level and owning Grid shape (`Research[0]`, `[1]`);
 *  null when the Save has no readable Research grid. */
export function readGridSquares(root: IdleonRawData): GridSquare[] | null {
  const research = readArray(root.Research);
  const levels = readArray(research?.[0]);
  const shapes = readArray(research?.[1]);
  if (levels === null || shapes === null) {
    return null;
  }
  return levels.map((level, i) => {
    const shape = readNumber(shapes[i]) ?? -1;
    return { level: readNumber(level) ?? 0, shape: shape >= 0 ? shape : null };
  });
}

/**
 * The factor on every Research grid bonus (the game's `Grid_Bonus_Allmulti`):
 *   `1 + (companion 55 + 5*min(1, level of square 173 * King Doot)
 *        + cloud71 + cloud72 + cloud76 + extraAdditive) / 100`
 *
 * - `cloud<N>` is 1 iff equinox challenge `WeeklyBoss.d_<N>` is fully
 *   completed (value === -1).
 * - `extraAdditive` is the Sushi Station's bonus 53: 1 when `uniqueSushi > 53`.
 */
export function computeGridAllMulti(
  root: IdleonRawData,
  companion: CompanionRawData | null,
  extraAdditive = 0
): number {
  const square173 = readGridSquares(root)?.[173]?.level ?? 0;
  const kingDoot = companionBonus(root, companion, 0).bonus;
  const clouds = readRecord(root.WeeklyBoss);
  const cloud = (idx: number): number => (clouds?.[`d_${idx}`] === -1 ? 1 : 0);
  return (
    1 +
    (companionBonus(root, companion, 55).bonus +
      5 * Math.min(1, square173 * kingDoot) +
      cloud(71) +
      cloud(72) +
      cloud(76) +
      extraAdditive) /
      100
  );
}

/** A Grid square's bonus: `baseBonus * level * (1 + shape percent / 100) *
 *  allMulti`, for squares whose bonus has no rule of its own. 0 at level 0. */
export function readGridBonus(
  root: IdleonRawData,
  gridIdx: number,
  baseBonus: number,
  allMulti: number
): number {
  const square = readGridSquares(root)?.[gridIdx];
  if (!square || square.level <= 0) {
    return 0;
  }
  const shapePct =
    square.shape === null ? 0 : (SHAPE_BONUS_PCT[square.shape] ?? 0);
  return (
    baseBonus * square.level * (1 + shapePct / 100) * Math.max(1, allMulti)
  );
}
