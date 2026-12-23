import { allGridFactor, gridBonus } from "@/shared/research/rules";
import { ALL_GRID_SQUARE } from "@/shared/research/tables";
import type { CompanionRawData, IdleonRawData } from "@/types/raw-json";
import type { GridSquare } from "@/types/research";
import { companionBonus } from "./companions";
import { readArray, readNumber, readRecord } from "./save-values";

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
  const square173 = readGridSquares(root)?.[ALL_GRID_SQUARE]?.level ?? 0;
  const kingDoot = companionBonus(root, companion, 0).bonus;
  const clouds = readRecord(root.WeeklyBoss);
  const cloud = (idx: number): number => (clouds?.[`d_${idx}`] === -1 ? 1 : 0);
  return allGridFactor(
    square173,
    kingDoot,
    companionBonus(root, companion, 55).bonus +
      cloud(71) +
      cloud(72) +
      cloud(76) +
      extraAdditive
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
  return square ? gridBonus(square, baseBonus, Math.max(1, allMulti)) : 0;
}
