import type { ExternalSources } from "@/parsers/sushi-station-formulas";

/**
 * The Sushi Station read from the Save by `parseSushiStation`.
 * @see docs/game-data/sushi-station.md
 */
export type SushiStationData = {
  /** Length = SUSHI_UPG.length (46). Indexed by upgrade id. */
  upgradeLevels: number[];
  /**
   * The upgrade ids that hold a Doubler (`Spelunk[52]`): `upgradeQTY` counts
   * them twice. Any id can be here, not only those that take a Doubler.
   */
  doubledUpgrades: readonly number[];
  /**
   * Doublers owned, placed or not: the Menagerie boost, bundle `ban_l` and
   * companion 149. See `doublerCounts` in `@/shared/sushi/doublers`.
   */
  doublersOwned: number;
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
  /**
   * Not from the Save: the player's Cook rate budget in Cooks an hour,
   * laid on by Auto and the Advisor in the limited mode (#267) so every
   * forecast built from the station counts the same Cook tier. Null or
   * absent: no budget, the default.
   */
  cookRateBudget?: number | null;
};
