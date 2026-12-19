import type { ExternalSources } from "@/parsers/sushi-station-formulas";

// Re-export the optimizer-core types so existing imports keep working.
export type {
  OptimizerGroupMode,
  OptimizerRow,
  OptimizerStep,
} from "@/parsers/optimizer-core";

/**
 * The Sushi Station read from the Save by `parseSushiStation`.
 * @see docs/game-data/sushi-station.md
 */
export type SushiStationData = {
  /** Length = SUSHI_UPG.length (46). Indexed by upgrade id. */
  upgradeLevels: number[];
  /** Current spendable currency. */
  bucks: number;
  /**
   * Research skill level per character (`Lv0_<char>[20]`), by character
   * index. The shop is gated by the active character's level, which the Save
   * does not name: see `researchGateFromSave` in `@/shared/sushi/upgrades`.
   */
  researchByCharacter: number[];
  /** Knowledge category 6 % discount input to `upgCost`. */
  knowledgeCat6Total: number;
  /** Rest-of-Game bonus 26 % discount input to `upgCost`. */
  rogBonus26: number;
  /**
   * Raw per-slot sushi state from the save. Shape is whatever the metric
   * formulas need; ported as-is from the research-optimizer's `sd` parameter.
   * Concrete fields enumerated in port-source.md during Task 1.
   */
  rawSushiData: unknown;
  /** Bundle V ownership — input to fuel formulas. */
  hasBundleV: boolean;
  /** Sparks count — input to fireplace effect base. */
  sparks: number;
  /** Current fuel from Sushi[4][0]. Display-only; not used by optimizer. */
  fuelCurrent: number;
  /** External multiplier inputs to bucks-per-hr metric. Most fields default
   *  to 0 in v1 (per port-source.md open issue #2). */
  externalSources: ExternalSources;
};

export type OptimizerCategory = "all" | "bucks" | "fuelRate" | "fuelCap";

export const OPTIMIZER_MAX_STEPS_OPTIONS = [10, 25, 50, 100, 300] as const;
// Toolbar accepts both presets and arbitrary user-typed positive integers
// via its "custom" option, so this is `number` rather than the preset union.
export type OptimizerMaxSteps = number;

export type ComputePathInput = {
  data: SushiStationData;
  category: OptimizerCategory;
  maxSteps: OptimizerMaxSteps;
  onlyAffordable: boolean;
};
