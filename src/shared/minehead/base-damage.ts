import type { MineheadSave } from "@/types/minehead";
import { upgradeQuantity } from "./rules";
import { UPGRADE } from "./tables";

/**
 * Base damage added up from the Save. Only for a Minehead game that is taken
 * over with nothing remembered of it: until its first Hit shows the true one
 * (ADR 0075). Everywhere else base damage is measured (ADR 0074).
 *
 * @param square167 - The bonus of that Grid square, in percent.
 * @returns null when a part of it is unknown.
 * @see docs/game-data/minehead.md#formulas
 */
export const baseDamageFromSave = (
  save: MineheadSave,
  square167: number | null
): number | null => {
  const { summereadingLevel, damageArtifact, jellyBosses } = save;
  const { legendTalent40 } = save.depthChargeCuts;
  const flat = sumOf(save, ["baseDamage1", "baseDamage2", "baseDamage3"]);
  const mega = sumOf(save, ["megaDamage1", "megaDamage2", "megaDamage3"]);
  if (
    flat === null ||
    mega === null ||
    square167 === null ||
    summereadingLevel === null ||
    damageArtifact === null ||
    legendTalent40 === null ||
    jellyBosses === null
  ) {
    return null;
  }
  const coral = 5 * Math.max(0, summereadingLevel - 200);
  return (
    (1 + flat + coral) *
    (1 + mega / 100) *
    (1 + square167 / 100) *
    (1 + 0.5 * damageArtifact) *
    (1 + 0.5 * legendTalent40) *
    (jellyBosses > 9 ? 1.3 : 1)
  );
};

const sumOf = (
  save: MineheadSave,
  upgrades: readonly (keyof typeof UPGRADE)[]
): number | null =>
  upgrades.reduce<number | null>((sum, name) => {
    const quantity = upgradeQuantity(UPGRADE[name], save);
    return sum === null || quantity === null ? null : sum + quantity;
  }, 0);
