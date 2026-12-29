/**
 * The Sushi Station optimizer's model (ADR 0010, #216, #237): the Cook tier,
 * the Bottleneck, Progress per hour with fuel valued at the Cook tier, the
 * Parked layout by `Plate x Fire`, the Fire rule and the planner objectives
 * for each Priority. Pure; the Scripts, the Advisor and the Cook Script share it.
 *
 * ADR 0013: `objectiveFor` takes extra `ObjectiveTerm`s in Progress units
 * (Knowledge from `./knowledge`, the Combo record), and the Fire rule puts
 * Lithium outside the green set when fuel is not the Bottleneck.
 *
 * ADR 0022: with Potassium Firelighter owned the Fire rule sets purple Fires
 * where their Sparks over the Bonus horizon beat the column's other Fire.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  currencyPerTier,
  fireplaceEffectBase,
  fuelCapacity,
  fuelCostPerTier,
  fuelGenPerHr,
  knowledgeBonusTotals,
  SUSHI_UPGRADE,
  upgradeOwned,
  slotEffectBase,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import type { SushiPriority } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { type Board, COLUMNS, highestOn } from "./board";
import {
  type Objective,
  type PlanNode,
  type PlanStep,
  sushiProgress,
} from "./planner";
import { plural } from "./words";

/** Fire types as the Save codes them (`Sushi[3]`). */
export const FIRE = {
  none: -1,
  charcoal: 0,
  barium: 1,
  copper: 2,
  lithium: 3,
  potassium: 4,
} as const;

const FIRE_NAMES: Readonly<Record<number, string>> = {
  [FIRE.none]: "none",
  [FIRE.charcoal]: "orange",
  [FIRE.barium]: "green",
  [FIRE.copper]: "blue",
  [FIRE.lithium]: "pink",
  [FIRE.potassium]: "purple",
};

/** A Fire type by its colour on screen (Charcoal is orange, Barium green). */
export const fireName = (type: number): string =>
  FIRE_NAMES[type] ?? `type ${type}`;

/** Plates as the Save codes them (`Sushi[1]`). */
export const PLATE = { regular: 0, hot: 1, cold: 2, milktoast: 3 } as const;

/** The Firelighter upgrade id (`Sushi[2]`) that lets a Fire take each type. */
const FIRELIGHTER: Readonly<Record<number, number>> = {
  [FIRE.barium]: SUSHI_UPGRADE.bariumFirelighter,
  [FIRE.copper]: SUSHI_UPGRADE.copperFirelighter,
  [FIRE.lithium]: SUSHI_UPGRADE.lithiumFirelighter,
  [FIRE.potassium]: SUSHI_UPGRADE.potassiumFirelighter,
};

/** `ln(after / before)`: a gain in the objective's units; 0 unless both are positive. */
export const lnRatio = (after: number, before: number): number =>
  after > 0 && before > 0 ? Math.log(after / before) : 0;

/**
 * What scales every Fire's effect: Knowledge category 9 and the sparks. The
 * formulas module keeps the game's own name (`fireplaceEffectBase`); the
 * Sushi code speaks of Fires.
 */
export const fireEffectBaseOf = (
  knowledgeTotals: readonly number[],
  sparks: number
): number => fireplaceEffectBase(knowledgeTotals, sparks);

/** Hours a permanent bonus is counted for against Progress (ADR 0013). */
export const BONUS_HORIZON_HOURS = 24;

/**
 * Sparks one purple (Potassium) Fire adds over the Bonus horizon (ADR 0022):
 * the game adds the seconds elapsed to `Sushi[4][2]` per purple column.
 */
export const sparksOverHorizon = (
  horizonHours: number = BONUS_HORIZON_HOURS
): number => 3600 * horizonHours;

/**
 * The Fire effect base at `sparks` when it is `base` at `from` Sparks: only
 * the Spark multi `(1 + sparkMulti/100)` changes, Knowledge[9] stays.
 */
export const fireEffectBaseAtSparks = (
  base: number,
  from: number,
  sparks: number
): number =>
  (base * fireplaceEffectBase([], sparks)) / fireplaceEffectBase([], from);

/** What the optimizer needs from the Save, in its own units. */
export type StationModel = {
  /** The highest Cook tier the upgrades allow (1-based). */
  readonly maxCookTier: number;
  readonly fuelCap: number;
  /** Fuel per hour with no Charcoal in any column. */
  readonly fuelGenBase: number;
  /** Scales the Hot Plate's effect (`1 + Knowledge[8]/100`). */
  readonly slotEffectBase: number;
  /** Scales every Fire's effect, Charcoal and Barium included. */
  readonly fireEffectBase: number;
  /** The Fire types a Fire click can cycle through, in Save code order. */
  readonly firesOwned: readonly number[];
  /** Seared Knowledge: Creations earn Knowledge EXP (unset: not owned). */
  readonly searedKnowledgeOwned?: boolean;
  /** Heat of the East Wind: the Cook tier goes lower (ADR 0015; unset: not owned). */
  readonly windOwned?: boolean;
  /**
   * The limited mode's Cook rate budget in Cooks an hour (#267): the
   * player's setting, not the Save's. Null or unset: no budget, the default.
   */
  readonly cookRateBudget?: number | null;
  /** The Save's Sparks (`Sushi[4][2]`; unset: 0): where purple Fires add to (ADR 0022). */
  readonly sparks?: number;
  /**
   * The Knowledge rate with no Lithium Fire (ln units an hour, ADR 0013,
   * 0022): Creations in a Lithium column earn `1 + fireEffectBase` times it.
   * The Fire rule weighs a pink column against purple by it. Unset: Knowledge
   * is not weighed, so the Fire rule never turns a pink column purple.
   */
  readonly knowledgeRate?: number;
};

/** The model from the parsed Save (`parseSushiStation`). */
export const stationModelFromSave = (
  station: SushiStationData
): StationModel => {
  const levels = station.upgradeLevels;
  const doubled = station.doubledUpgrades;
  const knowledge = knowledgeBonusTotals(station.rawSushiData);
  return {
    maxCookTier:
      Math.round(
        upgradeQTY(SUSHI_UPGRADE.superiorSushiSkillz, levels, doubled)
      ) + 1,
    fuelCap: fuelCapacity(levels, doubled, knowledge, station.hasBundleV),
    fuelGenBase: fuelGenPerHr(
      levels,
      doubled,
      station.rawSushiData,
      knowledge,
      0,
      station.hasBundleV
    ),
    slotEffectBase: slotEffectBase(knowledge),
    fireEffectBase: fireEffectBaseOf(knowledge, station.sparks),
    firesOwned: [
      FIRE.charcoal,
      ...[FIRE.barium, FIRE.copper, FIRE.lithium, FIRE.potassium].filter(
        (type) => upgradeOwned(levels, FIRELIGHTER[type]!)
      ),
    ],
    searedKnowledgeOwned: upgradeOwned(levels, SUSHI_UPGRADE.searedKnowledge),
    windOwned: upgradeOwned(levels, SUSHI_UPGRADE.heatOfTheEastWind),
    sparks: station.sparks,
    ...(station.cookRateBudget == null
      ? {}
      : { cookRateBudget: station.cookRateBudget }),
  };
};

/**
 * The Cook tier the fuel bar shows (1-based) from the Save's `Sushi[4][4]`:
 * one more. A Cook writes index `Sushi[4][4] - 1` and the "i" lift raises it
 * one Tier (#222); live (#244) the Save held 13, the bar showed 14 at a cost
 * of 25,646 and a Cook made a Tier 14.
 */
export const cookTierOnBar = (stat: number | undefined): number =>
  Math.max(1, Math.round(Number(stat ?? 0) || 0) + 1);

/** Fuel per Cook of 1-based Tier `tier` (`10*1.83^t - t^2`, 0-based `t`). */
export const fuelCost = (tier: number): number => fuelCostPerTier(tier - 1);

/**
 * The highest affordable Tier `c*` (ADR 0010): the highest at or below the
 * max Cook tier whose cost is at most the fuel cap. Below that cost the Cook Script
 * waits for fuel. The Cook bonus is the same at every Tier, so it does not
 * enter the pick.
 */
export const highestAffordableTier = (
  model: Pick<StationModel, "maxCookTier" | "fuelCap">
): number => {
  for (let tier = Math.max(1, model.maxCookTier); tier > 1; tier--) {
    if (fuelCost(tier) <= model.fuelCap) {
      return tier;
    }
  }
  return 1;
};

/**
 * The Cook rate budget of the limited mode (ADR 0015, #267): the most Cooks
 * per hour a lower Cook tier may take at the fuel generation now, for a PC
 * the player also uses. The default is no budget (`GAME_WINDOW_COOKS_PER_HOUR`
 * and `MAX_COOK_OFFSET` set the depth).
 */
export const COOK_RATE_BUDGET = 120;

/**
 * Seconds of the Game window one Cook takes in a fill (ADR 0040): under the
 * Fill hold the drags wait for the Burst, so the fill is Cooks back to back.
 * A Cook took 1.76 s in ADR 0035's fit of 64 held Cycles and 1.4 s in the
 * fastest fill of the #244 soak 6; 2 s keeps a margin for Cook misses (#293)
 * and a busy machine. It was 3 s, "a Cook and its drags" (#267), before.
 */
export const GAME_WINDOW_SECONDS_PER_COOK = 2;

/** The Cooks an hour the Game window can carry in a fill: 1,800 at 2 s a Cook. */
export const GAME_WINDOW_COOKS_PER_HOUR = 3600 / GAME_WINDOW_SECONDS_PER_COOK;

/**
 * Seconds a Cook the Cook tier's fuel must pay for in a fill, with no Cook
 * rate budget (ADR 0050): the pick is the highest Tier whose fuel comes this
 * often or faster. Live a Cook the fuel holds for takes 0.08 s and the rest
 * come at the fuel's pace (#361); on the bench a Tier up ties at
 * 1.0-1.3 s and loses from 1.6 s. Only the pick uses it:
 * `GAME_WINDOW_SECONDS_PER_COOK` still sets the Cooks an hour the pick
 * reports.
 */
export const COOK_TIER_SECONDS_PER_COOK = 1.25;

/** The Cooks an hour the Cook tier's fuel must pay for: 2,880 at 1.25 s a Cook. */
export const COOK_TIER_COOKS_PER_HOUR = 3600 / COOK_TIER_SECONDS_PER_COOK;

/**
 * The deepest offset below `c*` with no Cook rate budget: the deepest the
 * study of #260 measured (`c* - 6`), where Progress per unit of fuel was
 * still rising. Deeper is untested.
 */
export const MAX_COOK_OFFSET = 6;

/** The next Cycle comes at most this long after one ends (ADR 0012). */
export const NEXT_CYCLE_MAX_MINUTES = 60;
/** ... and never sooner than this. */
export const NEXT_CYCLE_MIN_MINUTES = 1;
/**
 * While a Fill hold waits for the Board to fill (ADR 0015), the next Cycle
 * comes when the fuel covers every empty Slot or reaches this share of the
 * cap, whichever is first: a Cook every half minute would otherwise wake a
 * Cycle a minute.
 */
export const HOLD_WAKE_CAP_SHARE = 0.9;
/**
 * How long a held Cycle itself takes on the Game window (#244 pass 2: 4-7 s
 * for a Cook, the park and the shop): the time between two held Cycles is
 * the sleep plus this.
 */
export const HELD_CYCLE_SECONDS = 5;

/**
 * Held Cycles an hour (ADR 0015, #262): the Fill hold wakes when the fuel
 * reaches `HOLD_WAKE_CAP_SHARE` of the cap, never sooner than
 * `NEXT_CYCLE_MIN_MINUTES` nor later than `NEXT_CYCLE_MAX_MINUTES`, and the
 * Cycle takes `HELD_CYCLE_SECONDS`. 0 when nothing generates fuel.
 */
export const heldCyclesPerHour = (fuelGen: number, fuelCap: number): number => {
  if (!(fuelGen > 0)) {
    return 0;
  }
  const sleepMinutes = Math.max(
    NEXT_CYCLE_MIN_MINUTES,
    Math.min(
      NEXT_CYCLE_MAX_MINUTES,
      ((HOLD_WAKE_CAP_SHARE * fuelCap) / fuelGen) * 60
    )
  );
  return 60 / (sleepMinutes + HELD_CYCLE_SECONDS / 60);
};

/**
 * Cooks an hour at a Tier under the Fill hold (ADR 0015, #262): what the
 * fuel generation pays for, but at most what the cap holds each Cycle times
 * the Cycles an hour. Fuel past that goes over the cap and makes no Cook
 * (#244 pass 2: the cap held 1.5 Cooks of `c*` and refilled inside the
 * 1-minute floor, so a Cycle cooked one sushi and 75% of the fuel was lost).
 */
export const heldCooksPerHour = (
  tier: number,
  fuelGen: number,
  fuelCap: number
): number => {
  const cost = fuelCost(tier);
  return Math.min(
    fuelGen / cost,
    Math.floor(fuelCap / cost) * heldCyclesPerHour(fuelGen, fuelCap)
  );
};

/** With Heat of the East Wind owned: the fuel generation the Cook tier is paced by. */
export type WindPace = {
  /**
   * Fuel per hour the pick is paced by: with no budget the fill's
   * (`fillFuelGen`, ADR 0040), with a budget the Board's now.
   */
  readonly fuelGen: number;
  /**
   * The limited mode's Cook rate budget, Cooks per hour at most (#267);
   * null or absent: no budget, the default.
   */
  readonly budget?: number | null;
};

/** The Board with every empty Slot holding a Cook of `tier`. */
export const cookedFull = (board: Board, tier: number): Board => ({
  ...board,
  positions: board.positions.map((p) =>
    p.kind === "slot" && p.sushi === null ? { ...p, sushi: tier } : p
  ),
});

/**
 * The generation a fuel-paced fill makes on average (ADR 0040): the log mean
 * of `g0`, the Board as read, and `g1`, the same Board cooked full,
 * `(g1 - g0) / ln(g1 / g0)`. A fill that waits on fuel takes `cost / g` a
 * Cook, so its time is the cost over the harmonic mean of the generation,
 * and that is the log mean when each Cook adds the same Charcoal. `g0` when
 * the two are equal (a full Board) or either is not positive.
 */
export const fillFuelGen = (g0: number, g1: number): number => {
  if (!(g0 > 0) || !(g1 > 0) || Math.abs(g1 - g0) <= g0 * 1e-12) {
    return g0;
  }
  return (g1 - g0) / Math.log(g1 / g0);
};

/**
 * The Wind pace of a model on a Board: null without the Wind. With no Cook
 * rate budget the Cook Script is always under the Fill hold, so the pace is the fill's
 * (ADR 0040): the Board as read and the same Board cooked full at the Tier on
 * the fuel bar, or without one at the pick from the Board's own generation.
 * The limited mode is paced by the Board as read (ADR 0015).
 */
export const windPaceOf = (
  model: Pick<
    StationModel,
    | "windOwned"
    | "fuelGenBase"
    | "fireEffectBase"
    | "cookRateBudget"
    | "maxCookTier"
    | "fuelCap"
  >,
  board: Board,
  onBar: number | null = null
): WindPace | null => {
  if (model.windOwned !== true) {
    return null;
  }
  const g0 = fuelGen(model, board);
  const budget = model.cookRateBudget ?? null;
  if (budget !== null) {
    return { fuelGen: g0, budget };
  }
  const tier =
    onBar !== null && onBar >= 1
      ? onBar
      : cookTierPick(model, { fuelGen: g0, budget: null }).tier;
  return {
    fuelGen: fillFuelGen(g0, fuelGen(model, cookedFull(board, tier))),
    budget: null,
  };
};

export type CookTierPick = {
  /** The Cook tier the Cook Script cooks: `c* - k`. */
  readonly tier: number;
  /** `c*`, the highest affordable Tier (ADR 0010). */
  readonly highest: number;
  /** `k`, how many Tiers below `c*`; 0 without the Wind. */
  readonly offset: number;
  /**
   * Cooks per hour at `tier`: the fuel generation's, at most what the cap
   * holds a Cycle times the held Cycles an hour (`heldCooksPerHour`); null
   * without the Wind.
   */
  readonly cooksPerHour: number | null;
  /** The cap, not the fuel generation, sets `cooksPerHour`: some fuel goes over the cap. */
  readonly capBound?: boolean;
  /** The Cook rate budget; null without the Wind or with no budget (#267). */
  readonly budget: number | null;
  /** With the Wind and no budget: the fuel per hour the pick was paced by, the fill's (ADR 0040). */
  readonly fuelGen?: number;
  /**
   * The Tier is the fuel bar's, kept above the pick (#298, ADR 0045, 0050):
   * its fuel still comes within `COOK_TIER_KEEP_MARGIN` of the pick's pace.
   */
  readonly kept?: true;
  /** With `kept`: the Tier the pick would have set. */
  readonly picked?: number;
};

/**
 * How much slower than the pick's pace (`COOK_TIER_SECONDS_PER_COOK`) the
 * fuel of a higher Cook tier on the fuel bar may come before the pick takes
 * the bar down (#298, ADR 0045, 0050): the pick goes up a Tier only when that
 * Tier's fuel pays for a Cook every 1.25 s, and down only when the bar's fuel
 * comes slower than one every 1.375 s. Between the two the bar stays, so the
 * Charcoal's swing between Cycles does not flip it. Not wider: on ADR 0050's
 * bench Tier 34 already loses 18 % at 1.64 s; at 1.1x the bar keeps 34 down
 * to 3.33e9 fuel a second, soaks 9 and 10's fuel.
 */
export const COOK_TIER_KEEP_MARGIN = 1.1;

/**
 * The Cook tier (ADR 0010, 0015). Without the Wind: `c*`. With the Wind:
 * `c* - k`, `k` the largest offset whose Cooks per hour (`heldCooksPerHour`:
 * the fuel generation over the cost of `c* - k`, at most the Cooks the cap
 * holds a Cycle times the held Cycles an hour, #262) stay within the Cook
 * rate budget; 0 when `c*` alone is over it (or nothing generates fuel);
 * never below Tier 1.
 *
 * With no budget (the default, #267) the Cook Script is always under the Fill hold, and
 * the Cycle's time, not its fuel, is what is short: the fuel stops at the cap
 * while the Burst plays (ADR 0045). So the pick is the highest Tier, at most
 * `MAX_COOK_OFFSET` below `c*`, whose Cooks per hour at the fill's fuel
 * generation (ADR 0040) reach `COOK_TIER_COOKS_PER_HOUR`, a Cook every 1.25 s
 * in a fill (ADR 0050). A Tier lower makes about the same Cooks in the same
 * time, each worth less; a Tier higher makes the fill wait on fuel.
 * `c* - MAX_COOK_OFFSET` when no Tier keeps the pace. A higher Tier on the
 * fuel bar stays while its fuel comes within `COOK_TIER_KEEP_MARGIN` of the
 * pace. The Cooks an hour reported stay the Game window's
 * (`GAME_WINDOW_COOKS_PER_HOUR`) at most.
 */
export const cookTierPick = (
  model: Pick<StationModel, "maxCookTier" | "fuelCap">,
  wind: WindPace | null = null,
  onBar: number | null = null
): CookTierPick => {
  const highest = highestAffordableTier(model);
  if (wind === null) {
    return {
      tier: highest,
      highest,
      offset: 0,
      cooksPerHour: null,
      budget: null,
    };
  }
  if (wind.budget == null) {
    const generated = (tier: number): number => wind.fuelGen / fuelCost(tier);
    let tier = highest;
    if (wind.fuelGen > 0) {
      // Down from c* while the fuel falls short of the pick's pace.
      while (
        tier > 1 &&
        highest - tier < MAX_COOK_OFFSET &&
        generated(tier) < COOK_TIER_COOKS_PER_HOUR
      ) {
        tier--;
      }
    }
    // A higher Tier on the bar stays while its fuel nearly keeps the pick's
    // pace (#298, ADR 0045, 0050); a lower one follows the pick up.
    if (
      onBar !== null &&
      onBar > tier &&
      onBar <= highest &&
      generated(onBar) >= COOK_TIER_COOKS_PER_HOUR / COOK_TIER_KEEP_MARGIN
    ) {
      return {
        tier: onBar,
        highest,
        offset: highest - onBar,
        cooksPerHour: Math.min(generated(onBar), GAME_WINDOW_COOKS_PER_HOUR),
        budget: null,
        capBound: generated(onBar) > GAME_WINDOW_COOKS_PER_HOUR,
        fuelGen: wind.fuelGen,
        kept: true,
        picked: tier,
      };
    }
    const made = generated(tier);
    return {
      tier,
      highest,
      offset: highest - tier,
      cooksPerHour: Math.min(made, GAME_WINDOW_COOKS_PER_HOUR),
      budget: null,
      capBound: made > GAME_WINDOW_COOKS_PER_HOUR,
      fuelGen: wind.fuelGen,
    };
  }
  const budget = wind.budget;
  const rate = (tier: number): number =>
    heldCooksPerHour(tier, wind.fuelGen, model.fuelCap);
  let tier = highest;
  if (wind.fuelGen > 0) {
    while (tier > 1 && rate(tier - 1) <= budget) {
      tier--;
    }
  }
  const cooksPerHour = rate(tier);
  return {
    tier,
    highest,
    offset: highest - tier,
    cooksPerHour,
    budget,
    capBound: cooksPerHour < wind.fuelGen / fuelCost(tier),
  };
};

/** The Cook tier (see `cookTierPick`). */
export const pickCookTier = (
  model: Pick<StationModel, "maxCookTier" | "fuelCap">,
  wind: WindPace | null = null
): number => cookTierPick(model, wind).tier;

/** The Cook tier the Cook Script picks for a model on a Board: the Wind's pace when owned. */
export const autoCookTier = (
  model: StationModel,
  board: Board,
  onBar: number | null = null
): CookTierPick => cookTierPick(model, windPaceOf(model, board, onBar), onBar);

/**
 * Cooks an hour at the Cook tier the Cook Script picks on a Board: the pick's (cap-aware)
 * with the Wind, else the fuel generation over the cost of `c*` (without the
 * Wind a Cycle wakes for the next Cook's fuel, so none goes over the cap).
 */
export const cooksPerHourOf = (
  model: StationModel,
  board: Board,
  pick: CookTierPick = autoCookTier(model, board)
): number => pick.cooksPerHour ?? fuelGen(model, board) / fuelCost(pick.tier);

/**
 * Progress per hour from Cooks (ADR 0015, #263): the Cooks an hour the Cook Script
 * really makes at the Tier it really cooks (`cooksPerHourOf`), each worth
 * `2^c`. Whatever sets that Tier (the max Cook tier, the cap or the Cook
 * rate budget) and whatever bounds the Cooks (the fuel generation or the
 * cap a Cycle), this follows it: fuel that goes over the cap is worth
 * nothing, and a higher `c*` is worth something only when the Tier cooked
 * changes. The upgrade optimizer scores Progress with it.
 *
 * With no budget the pick below `c*` is the highest Tier whose fuel pays for
 * a Cook every 1.25 s (ADR 0045, 0050), so its fuel comes faster than the
 * window's 2 s a Cook counts it. That fuel counts at the pick's Tier,
 * uncapped: one Tier up would cook it at 1/1.83 the Cooks, each worth 2x
 * (within 9 %), and ADR 0045's bench scores the two Tiers alike. So the Fire
 * rule and the shop keep pricing Charcoal and fuel by the Progress a unit of
 * fuel makes, as under ADR 0040; capped, every orange Fire under a paced pick
 * would be worth no Progress.
 */
export const cookProgressPerHour = (
  model: StationModel,
  board: Board
): number => {
  const pick = autoCookTier(model, board);
  const cooks =
    pick.budget === null &&
    pick.cooksPerHour !== null &&
    pick.offset > 0 &&
    pick.fuelGen !== undefined
      ? pick.fuelGen / fuelCost(pick.tier)
      : cooksPerHourOf(model, board, pick);
  return cooks * sushiProgress(pick.tier);
};

/** "Cook tier 32 (c* - 4): 106 Cooks an hour within the budget of 120", or "Cook tier 36". */
export const cookTierText = (pick: CookTierPick): string =>
  pick.cooksPerHour === null
    ? `Cook tier ${pick.tier}`
    : `Cook tier ${pick.tier} (${pick.offset === 0 ? "c*" : `c* - ${pick.offset}`}): ${Math.round(pick.cooksPerHour)} Cooks an hour${
        pick.budget === null
          ? ", no Cook rate budget"
          : ` ${pick.cooksPerHour <= pick.budget ? "within" : "over"} the budget of ${pick.budget}`
      }`;

/** "4.2 s" or "1 min 5 s": seconds between two fuel refills of a Cook. */
const everySeconds = (cooksPerHour: number): string => {
  const s = 3600 / cooksPerHour;
  return s < 60
    ? `${s.toFixed(1)} s`
    : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
};

/** Why the Cook tier is as deep as it is with no Cook rate budget (#267, ADR 0040). */
const unbudgetedReason = (
  pick: CookTierPick,
  gen: number,
  cap: string,
  wind: string,
  maxCookTier: number
): string => {
  // The pick's pace (ADR 0050), not the window's Cooks an hour.
  const pace = `a Cook every ${COOK_TIER_SECONDS_PER_COOK} s in a fill`;
  // The pick is paced by the fill's generation, not the Board's now (ADR 0040).
  const atFill = `at the fill's fuel generation, ${amount(gen / 3600)} fuel a second, `;
  const every = (tier: number): string => everySeconds(gen / fuelCost(tier));
  if (pick.kept === true && pick.picked !== undefined) {
    // The fuel bar only counts up and wraps at the max Cook tier.
    const back = maxCookTier - (pick.tier - pick.picked);
    return `${cap}; ${wind}, so the Cook tier is ${plural(pick.offset, "Tier")} lower; the fuel bar shows Tier ${pick.tier} and it stays: ${atFill}its fuel comes every ${every(pick.tier)}, within ${COOK_TIER_KEEP_MARGIN}x of ${pace}, so the pick of Tier ${pick.picked} does not clearly beat it, and the way down would be ${plural(back, "click")} on the fuel bar`;
  }
  const paced = gen / fuelCost(pick.tier) >= COOK_TIER_COOKS_PER_HOUR;
  if (pick.offset === 0 && paced) {
    return `${cap}; ${wind}, but ${atFill}Tier ${pick.highest}'s fuel alone comes every ${every(pick.highest)}, as fast as ${pace}, so no lower: a lower Tier would make the same Cooks, each worth less, and the fuel past what the Game window cooks waits at the cap`;
  }
  const higher = pick.tier + 1;
  const why = !paced
    ? `no deeper than the ${MAX_COOK_OFFSET} Tiers the study measured: ${atFill}Tier ${pick.tier}'s fuel comes every ${every(pick.tier)}, slower than ${pace}`
    : `as high as the fuel pays for ${pace}: ${atFill}Tier ${pick.tier}'s fuel comes every ${every(pick.tier)}, within ${pace}; Tier ${higher}'s every ${every(higher)}, so its fill would wait on fuel`;
  return pick.offset === 0
    ? `${cap}; ${wind}, but ${why}`
    : `${cap}; ${wind}, so the Cook tier is ${plural(pick.offset, "Tier")} lower, ${why}`;
};

/**
 * Why the Cook tier is what it is, in a player's words: the cap, and with
 * the Wind the Cook rate budget.
 */
export const cookTierReason = (
  pick: CookTierPick,
  model: Pick<StationModel, "maxCookTier" | "fuelCap">
): string => {
  const cap = `Tier ${pick.highest} is the highest at or below the max Cook tier (Tier ${model.maxCookTier}) whose cost, ${amount(fuelCost(pick.highest))} fuel, fits under the cap of ${amount(model.fuelCap)}`;
  if (pick.cooksPerHour === null) {
    return cap;
  }
  const wind =
    "with Heat of the East Wind a cheaper Cook fills the Board for less fuel and gets lifted by the Wind chains of the full-Board Burst";
  if (pick.budget === null) {
    return unbudgetedReason(
      pick,
      pick.fuelGen ?? 0,
      cap,
      wind,
      model.maxCookTier
    );
  }
  const held =
    pick.capBound === true
      ? `; the cap holds ${plural(Math.floor(model.fuelCap / fuelCost(pick.tier)), "Cook")} of Tier ${pick.tier} a Cycle and the fuel comes faster than held Cycles cook it, so the Cooks an hour are what the cap holds a Cycle and the fuel past it is lost`
      : "";
  return pick.offset === 0
    ? `${cap}; ${wind}, but Tier ${pick.highest} alone makes ${Math.round(pick.cooksPerHour)} Cooks an hour, over the Cook rate budget of ${pick.budget}, so no lower${held}`
    : `${cap}; ${wind}, so the Cook tier is ${plural(pick.offset, "Tier")} lower, as low as stays within the Cook rate budget of ${pick.budget} Cooks an hour (${Math.round(pick.cooksPerHour)} at Tier ${pick.tier})${held}`;
};

/**
 * The Tier a Cook of `cookTier` makes on average with a `bonusPct` % chance
 * of one Tier more (`c + p`). For forecasts only: a Cook's Tier is read.
 */
export const expectedCookTier = (cookTier: number, bonusPct: number): number =>
  cookTier + Math.min(1, Math.max(0, bonusPct / 100));

/** How many Slots of the Board are empty. */
export const emptySlots = (board: Board): number =>
  board.positions.filter((p) => p.kind === "slot" && p.sushi === null).length;

const isCharcoal = (board: Board, at: number): boolean =>
  board.fires[at % COLUMNS] === FIRE.charcoal;

/**
 * The Charcoal sum of the Board: +1 % fuel generation per 1-based Tier of
 * every sushi above a Charcoal (orange) Fire, times the Fire effect base.
 */
export const charcoalSum = (board: Board, fireEffectBase: number): number => {
  let tiers = 0;
  board.positions.forEach((p, at) => {
    if (p.kind === "slot" && typeof p.sushi === "number") {
      if (isCharcoal(board, at)) {
        tiers += p.sushi;
      }
    }
  });
  return tiers * fireEffectBase;
};

/** Fuel per hour with the Charcoal of this Board. */
export const fuelGen = (
  model: Pick<StationModel, "fuelGenBase" | "fireEffectBase">,
  board: Board
): number =>
  model.fuelGenBase * (1 + charcoalSum(board, model.fireEffectBase) / 100);

/** Progress one unit of fuel is worth: what a Cook of `cookTier` turns it into. */
export const fuelWorth = (cookTier: number): number =>
  sushiProgress(cookTier) / fuelCost(cookTier);

/** Progress per hour from fuel generation alone. */
export const progressPerHour = (
  model: Pick<StationModel, "fuelGenBase" | "fireEffectBase">,
  board: Board,
  cookTier: number
): number => fuelGen(model, board) * fuelWorth(cookTier);

/**
 * What the next Cook waits on. `fuel`: less fuel than the Cook costs (ETA
 * until it does); `slots`: the fuel covers the Cook but no Slot is empty
 * (urgency: hours until fuel reaches the cap and generation is wasted);
 * `none`: the next Cook can happen now. With no empty Slot and too little
 * fuel, fuel is the Bottleneck: Merges free Slots, only time makes fuel.
 * This goes past the glossary's "an empty Slot, but less fuel" on purpose:
 * the call was put to the spec's owner in #237 (spec #227) and rubber-stamped.
 * Under the Fill hold with no Cook rate budget (`fillHold`) Slots are never
 * the Bottleneck (ADR 0052): the next Burst frees a full Board's Slots at
 * once, and the fill after it waits on fuel.
 */
export type Bottleneck =
  | { readonly kind: "fuel"; readonly etaHours: number }
  | { readonly kind: "slots"; readonly urgencyHours: number }
  | { readonly kind: "none" };

export type FuelState = {
  readonly fuel: number;
  /** Fuel per Cook at the Cook tier on the fuel bar. */
  readonly cost: number;
  /** Fuel per hour. */
  readonly gen: number;
  readonly cap: number;
  /** Empty Slots after the planned Merges. */
  readonly emptySlots: number;
  /** The Cook Script is under the Fill hold with no Cook rate budget (`fillHoldOnly`; unset: not). */
  readonly fillHold?: boolean;
};

export const bottleneck = (state: FuelState): Bottleneck => {
  if (state.fuel < state.cost) {
    return {
      kind: "fuel",
      etaHours:
        state.gen > 0 ? (state.cost - state.fuel) / state.gen : Infinity,
    };
  }
  if (state.emptySlots === 0) {
    if (state.fillHold === true) {
      return { kind: "fuel", etaHours: 0 };
    }
    return {
      kind: "slots",
      urgencyHours:
        state.gen > 0
          ? Math.max(0, state.cap - state.fuel) / state.gen
          : Infinity,
    };
  }
  return { kind: "none" };
};

const hours = (h: number): string =>
  !Number.isFinite(h)
    ? "never"
    : h < 1
      ? `${Math.round(h * 60)} min`
      : `${h.toFixed(1)} h`;

const amount = (n: number): string =>
  n >= 1e6 ? n.toExponential(2) : `${Math.round(n)}`;

/** The Bottleneck in the words of the Cook Script's log. */
export const describeBottleneck = (b: Bottleneck, state: FuelState): string =>
  b.kind === "fuel" && state.fuel >= state.cost
    ? "fuel is the Bottleneck: the Board is full, the Fill hold's next Burst frees its Slots and the fill after it waits on fuel"
    : b.kind === "fuel"
      ? `fuel is the Bottleneck: ${amount(state.fuel)} of ${amount(state.cost)} for the next Cook, ${hours(b.etaHours)} at ${amount(state.gen)}/h`
      : b.kind === "slots"
        ? `Slots are the Bottleneck: no empty Slot, fuel reaches the cap in ${hours(b.urgencyHours)}`
        : `nothing holds the next Cook: an empty Slot and ${amount(state.fuel)} fuel of ${amount(state.cost)}`;

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

/** Hours an orange-column Merge's lost fuel generation is counted for: up to the next Cycle (60 min at most). */
export const FUEL_LOSS_HORIZON_HOURS = 1;

/** A part of the Auto objective in Progress units (#249 adds Knowledge and the Combo record). */
export type ObjectiveTerm = (node: PlanNode) => number;

export type { SushiPriority };

export type ObjectiveInputs = {
  /** The Board the plan starts from. */
  readonly board: Board;
  readonly model: Pick<StationModel, "fuelGenBase" | "fireEffectBase">;
  readonly cookTier: number;
  readonly fuel: number;
  /**
   * The Burst is held: played under the Fill hold, or forecast for it (the
   * Arrangement's forecasts, the Advisor's held Burst). No Merge is charged
   * for the Charcoal it frees (ADR 0035): the fuel cap holds about 5 Cooks
   * and the next Cycle Cooks the freed Slots full. Wins over
   * `fuelLossHorizonHours`.
   */
  readonly held?: boolean;
  /** The charge's hours when not held; `FUEL_LOSS_HORIZON_HOURS` by default. */
  readonly fuelLossHorizonHours?: number;
};

const tierAt = (board: Board, at: number): number => {
  const p = board.positions[at];
  return p?.kind === "slot" && typeof p.sushi === "number" ? p.sushi : 0;
};

/**
 * The Charcoal (in Tiers) one step changes. A Merge: its source leaves an
 * orange column, its target and its Wind lifts rise one Tier in one. A Move
 * or a Swap: the sushi trade columns.
 */
const charcoalTierDelta = (
  step: PlanStep,
  fires: readonly number[]
): number => {
  const orange = (at: number): boolean => fires[at % COLUMNS] === FIRE.charcoal;
  const atTo = tierAt(step.prediction, step.to);
  const atFrom = tierAt(step.prediction, step.from);
  let delta = 0;
  if (step.kind === "merge") {
    if (orange(step.from)) {
      delta -= atTo - 1;
    }
    if (orange(step.to)) {
      delta += 1;
    }
    for (const lift of step.lifts) {
      if (orange(lift.position)) {
        delta += lift.to - lift.from;
      }
    }
    return delta;
  }
  // `atTo` came from `from`, `atFrom` (0 for a Move) from `to`.
  if (orange(step.from)) {
    delta += atFrom - atTo;
  }
  if (orange(step.to)) {
    delta += atTo - atFrom;
  }
  return delta;
};

/**
 * Progress of a plan under Priority Auto (ADR 0010): the Wind lifts, each
 * freed Slot the fuel can fill with a Cook (`2^c`), and the fuel generation
 * the plan's Charcoal loses, valued at `2^c / cost(c)` over
 * `FUEL_LOSS_HORIZON_HOURS`, but not in a held Burst (ADR 0035). A gain in
 * Charcoal counts nothing: the park puts the leftover sushi in the orange
 * columns anyway, and counting it would buy Moves into them. Extra terms are
 * added as they are.
 */
export const autoProgress = (
  inputs: ObjectiveInputs,
  extra: readonly ObjectiveTerm[] = []
): ObjectiveTerm => {
  const { board, model, cookTier, fuel } = inputs;
  const horizon =
    inputs.held === true
      ? 0
      : (inputs.fuelLossHorizonHours ?? FUEL_LOSS_HORIZON_HOURS);
  const cooks = Math.floor(fuel / fuelCost(cookTier));
  const slotsWanted = Math.max(0, cooks - emptySlots(board));
  const cookProgress = sushiProgress(cookTier);
  const fuelPerCharcoalTier = (model.fuelGenBase * model.fireEffectBase) / 100;
  const worth = fuelWorth(cookTier);
  return (node) => {
    let charcoalTiers = 0;
    // A held Burst charges no Charcoal (ADR 0035), so there is none to count.
    if (horizon !== 0) {
      for (const step of node.steps) {
        charcoalTiers += charcoalTierDelta(step, board.fires);
      }
    }
    let total =
      node.progressGained +
      Math.min(node.merges, slotsWanted) * cookProgress +
      Math.min(0, charcoalTiers) * fuelPerCharcoalTier * worth * horizon;
    for (const term of extra) {
      total += term(node);
    }
    return total;
  };
};

/**
 * The planner objective for a Priority: the Cook Script ranks Progress alone; Push tier
 * the highest Tier first, then Progress; Combo record the Combo score first,
 * then Progress.
 */
export const objectiveFor = (
  priority: SushiPriority,
  inputs: ObjectiveInputs,
  extra: readonly ObjectiveTerm[] = []
): Objective => {
  const progress = autoProgress(inputs, extra);
  switch (priority) {
    case "auto":
      return { name: "auto", score: (node) => [progress(node)] };
    case "push-tier":
      return {
        name: "push-tier",
        score: (node) => [highestOn(node.board), progress(node)],
      };
    case "combo-record":
      return {
        name: "combo-record",
        score: (node) => [node.comboScore, progress(node)],
      };
  }
};

// ---------------------------------------------------------------------------
// Parked layout and Fires
// ---------------------------------------------------------------------------

/** The bucks multiplier of a Slot: Hot Plate and Barium (green) Fire; every other Plate and Fire counts x1. */
export const slotMultiplier = (
  plate: number,
  fire: number,
  model: Pick<StationModel, "slotEffectBase" | "fireEffectBase">
): number =>
  (plate === PLATE.hot ? 1 + 0.5 * model.slotEffectBase : 1) *
  (fire === FIRE.barium ? 1 + 1.5 * model.fireEffectBase : 1);

export type ParkedLayout = {
  /** The readable Slots best first: the i-th gets the i-th sushi by bucks. */
  readonly order: readonly number[];
  /** The Board parked. */
  readonly board: Board;
};

/**
 * The Parked layout (ADR 0010): sushi sorted by bucks (by Tier) pair with
 * Slots sorted by `m = Plate x Fire`; among equal `m` the orange (Charcoal)
 * columns come first, so leftover sushi fill them and the empty Slots fall
 * outside them; then row-major. Unreadable Slots stay as they are.
 */
export const parkedLayout = (
  board: Board,
  model: Pick<StationModel, "slotEffectBase" | "fireEffectBase">
): ParkedLayout => {
  const slots: { at: number; m: number; orange: boolean }[] = [];
  const tiers: number[] = [];
  board.positions.forEach((p, at) => {
    if (p.kind !== "slot" || p.sushi === "unreadable") {
      return;
    }
    const fire = board.fires[at % COLUMNS] ?? FIRE.none;
    slots.push({
      at,
      m: slotMultiplier(p.plate, fire, model),
      orange: fire === FIRE.charcoal,
    });
    if (p.sushi !== null) {
      tiers.push(p.sushi);
    }
  });
  slots.sort(
    (a, b) => b.m - a.m || Number(b.orange) - Number(a.orange) || a.at - b.at
  );
  tiers.sort((a, b) => b - a);
  const order = slots.map((s) => s.at);
  const parked = new Map(order.map((at, i) => [at, tiers[i] ?? null]));
  return {
    order,
    board: {
      fires: board.fires,
      positions: board.positions.map((p, at) =>
        p.kind === "slot" && parked.has(at)
          ? { ...p, sushi: parked.get(at)! }
          : p
      ),
    },
  };
};

/** Bucks of one sushi per hour before the currency multi: `perTier(t) x Plate x Fire`. */
const sushiBucks = (
  tier: number,
  plate: number,
  fire: number,
  model: Pick<StationModel, "slotEffectBase" | "fireEffectBase">
): number => currencyPerTier(tier - 1) * slotMultiplier(plate, fire, model);

/** The share of sushi bucks the green columns hold (ADR 0010: 99 %). */
export const GREEN_BUCKS_SHARE = 0.99;

export type GreenColumns = {
  readonly columns: readonly number[];
  /** The share of the parked Board's sushi bucks they hold. */
  readonly share: number;
};

/**
 * The fewest columns that, green and with the Board parked on them, hold
 * `share` of the sushi bucks. Columns are tried best first: most Hot Plates,
 * then most readable Slots, then leftmost; only lit columns (a Fire) count.
 */
export const greenColumns = (
  board: Board,
  model: Pick<StationModel, "slotEffectBase" | "fireEffectBase">,
  share: number = GREEN_BUCKS_SHARE
): GreenColumns => {
  const stats = Array.from({ length: COLUMNS }, (_, column) => ({
    column,
    hot: 0,
    slots: 0,
  }));
  board.positions.forEach((p, at) => {
    if (p.kind === "slot" && p.sushi !== "unreadable") {
      const s = stats[at % COLUMNS]!;
      s.slots++;
      if (p.plate === PLATE.hot) {
        s.hot++;
      }
    }
  });
  const ranked = stats
    .filter((s) => (board.fires[s.column] ?? FIRE.none) !== FIRE.none)
    .filter((s) => s.slots > 0)
    .sort((a, b) => b.hot - a.hot || b.slots - a.slots || a.column - b.column)
    .map((s) => s.column);
  if (
    !board.positions.some(
      (p) => p.kind === "slot" && typeof p.sushi === "number"
    )
  ) {
    return { columns: [], share: 1 };
  }
  let last: GreenColumns = { columns: [], share: 0 };
  for (let k = 1; k <= ranked.length; k++) {
    const green = new Set(ranked.slice(0, k));
    const fires = board.fires.map((f, column) =>
      green.has(column) ? FIRE.barium : f === FIRE.barium ? FIRE.charcoal : f
    );
    const parked = parkedLayout({ ...board, fires }, model).board;
    let inGreen = 0;
    let total = 0;
    parked.positions.forEach((p, at) => {
      if (p.kind !== "slot" || typeof p.sushi !== "number") {
        return;
      }
      const bucks = sushiBucks(p.sushi, p.plate, fires[at % COLUMNS]!, model);
      total += bucks;
      if (green.has(at % COLUMNS)) {
        inGreen += bucks;
      }
    });
    last = {
      columns: [...green].sort((a, b) => a - b),
      share: inGreen / total,
    };
    if (last.share >= share) {
      return last;
    }
  }
  return last;
};

/** Chooses the Fire for a column outside the green set. */
export type OtherFire = (b: Bottleneck, model: StationModel) => number;

/**
 * ADR 0010 and 0013: orange while fuel is the Bottleneck (or nothing holds
 * the next Cook, so fuel is next); otherwise Lithium (pink) once Lithium
 * Firelighter and Seared Knowledge are owned, so Creations there earn more
 * Knowledge; else green.
 */
export const defaultOtherFire: OtherFire = (b, model) =>
  b.kind !== "slots"
    ? FIRE.charcoal
    : model.searedKnowledgeOwned === true &&
        model.firesOwned.includes(FIRE.lithium)
      ? FIRE.lithium
      : FIRE.barium;

export type FirePlan = {
  /** One Fire per column; unlit columns stay `-1`. */
  readonly fires: readonly number[];
  readonly green: GreenColumns;
};

/**
 * The Fire rule ("Let the script set Fires"): green under the fewest columns
 * holding 99 % of the sushi bucks, `otherFire` elsewhere, then purple where
 * its Sparks pay more (ADR 0022, `purpleFires`). Without Barium Firelighter
 * no Fire can be green, so the Fires stay as they are; a type not owned is
 * never chosen.
 */
export const fireRule = (
  board: Board,
  model: StationModel,
  b: Bottleneck,
  otherFire: OtherFire = defaultOtherFire,
  share: number = GREEN_BUCKS_SHARE
): FirePlan => {
  const green = greenColumns(board, model, share);
  if (!model.firesOwned.includes(FIRE.barium)) {
    return { fires: board.fires, green };
  }
  const inGreen = new Set(green.columns);
  const other = otherFire(b, model);
  const fires = board.fires.map((f, column) => {
    if (f === FIRE.none) {
      return f;
    }
    const want = inGreen.has(column) ? FIRE.barium : other;
    return model.firesOwned.includes(want) ? want : f;
  });
  const purpleNow = board.fires.flatMap((f, column) =>
    f === FIRE.potassium && !inGreen.has(column) ? [column] : []
  );
  return {
    fires: purpleFires(board, model, fires, inGreen, purpleNow),
    green,
  };
};

/**
 * How much more than its Sparks a purple Fire's column must earn back before
 * the Fire rule takes the purple away (#244 live pass 9): decided from
 * scratch each Cycle, a column near the line flipped between orange and
 * purple every Cycle, each flip up to 4 clicks. A purple Fire stays until
 * the Fire it would get back clearly adds more.
 */
export const PURPLE_KEEP_MARGIN = 0.25;

/** What a Board's Fires earn at a Fire effect base, for the purple step. */
type FireEarnings = {
  readonly bucks: number;
  readonly progress: number;
  /** The Knowledge rate (0 without `model.knowledgeRate`). */
  readonly knowledge: number;
};

const fireEarnings = (
  board: Board,
  model: StationModel,
  fires: readonly number[],
  fireEffectBase: number
): FireEarnings => {
  const at: StationModel = { ...model, fireEffectBase };
  const parked = parkedLayout({ ...board, fires: [...fires] }, at).board;
  let bucks = 0;
  let slots = 0;
  let pink = 0;
  parked.positions.forEach((p, i) => {
    if (p.kind !== "slot") {
      return;
    }
    const fire = fires[i % COLUMNS] ?? FIRE.none;
    slots++;
    if (fire === FIRE.lithium) {
      pink++;
    }
    if (typeof p.sushi === "number") {
      bucks += sushiBucks(p.sushi, p.plate, fire, at);
    }
  });
  const share = slots > 0 ? pink / slots : 0;
  return {
    bucks,
    progress: cookProgressPerHour(at, parked),
    knowledge: (model.knowledgeRate ?? 0) * (1 + share * fireEffectBase),
  };
};

/** `a` over `b` in ln units: Δln bucks + Δln Progress + Bonus horizon x Δ Knowledge. */
const earningsGain = (a: FireEarnings, b: FireEarnings): number =>
  lnRatio(a.bucks, b.bucks) +
  lnRatio(a.progress, b.progress) +
  BONUS_HORIZON_HOURS * (a.knowledge - b.knowledge);

const withFire = (
  fires: readonly number[],
  column: number,
  fire: number
): number[] => fires.map((f, c) => (c === column ? fire : f));

/**
 * The purple step of the Fire rule (ADR 0022). With Potassium Firelighter
 * owned, the lit columns outside the green set go purple, the one whose
 * Fire adds least first, while the k-th purple Fire's Sparks over the Bonus
 * horizon (each a Spark a second) are worth more than that column's Fire
 * adds now: Sparks raise every Fire's effect for good, the log makes each
 * purple Fire worth less than the one before. A pink column is weighed only
 * with `model.knowledgeRate`; a green column never goes purple. The
 * columns in `purpleNow` (purple on screen) start purple and go back only
 * past `PURPLE_KEEP_MARGIN`.
 */
const purpleFires = (
  board: Board,
  model: StationModel,
  fires: readonly number[],
  inGreen: ReadonlySet<number>,
  purpleNow: readonly number[] = []
): readonly number[] => {
  if (!model.firesOwned.includes(FIRE.potassium)) {
    return fires;
  }
  const sparks = model.sparks ?? 0;
  const step = sparksOverHorizon();
  const baseAt = (k: number): number =>
    fireEffectBaseAtSparks(model.fireEffectBase, sparks, sparks + k * step);
  const canGoPurple = (fire: number, column: number): boolean =>
    fire !== FIRE.none &&
    fire !== FIRE.potassium &&
    !inGreen.has(column) &&
    (fire !== FIRE.lithium || model.knowledgeRate !== undefined);
  // The purple Fires on screen stay purple to start with (hysteresis).
  let kept = purpleNow.filter((column) =>
    canGoPurple(fires[column] ?? FIRE.none, column)
  );
  let out = fires.map((f, column) =>
    kept.includes(column) ? FIRE.potassium : f
  );
  let k = out.filter((f) => f === FIRE.potassium).length;
  // A kept purple goes back, the one whose Fire adds most first, only when
  // that Fire clearly adds more than the purple's Sparks are worth.
  while (kept.length > 0) {
    const now = fireEarnings(board, model, out, model.fireEffectBase);
    const [dearest] = kept
      .map((column) => {
        const back = withFire(out, column, fires[column]!);
        return {
          column,
          back,
          adds: earningsGain(
            fireEarnings(board, model, back, model.fireEffectBase),
            now
          ),
        };
      })
      .sort((a, b) => b.adds - a.adds || a.column - b.column);
    const { column, back, adds } = dearest!;
    const sparksWorth = earningsGain(
      fireEarnings(board, model, out, baseAt(k)),
      fireEarnings(board, model, out, baseAt(k - 1))
    );
    if (!(adds > sparksWorth * (1 + PURPLE_KEEP_MARGIN))) {
      break;
    }
    out = back;
    k--;
    kept = kept.filter((c) => c !== column);
  }
  let open = out.flatMap((fire, column) =>
    canGoPurple(fire, column) ? [column] : []
  );
  // Each round re-ranks on the Fires so far: once a column is purple, its
  // sushi park in the columns left, so what their Fires add changes.
  while (open.length > 0) {
    const now = fireEarnings(board, model, out, model.fireEffectBase);
    const [cheapest] = open
      .map((column) => {
        const next = withFire(out, column, FIRE.potassium);
        return {
          column,
          next,
          adds: earningsGain(
            now,
            fireEarnings(board, model, next, model.fireEffectBase)
          ),
        };
      })
      .sort((a, b) => a.adds - b.adds || a.column - b.column);
    const { column, next, adds } = cheapest!;
    const sparksGain = earningsGain(
      fireEarnings(board, model, next, baseAt(k + 1)),
      fireEarnings(board, model, next, baseAt(k))
    );
    if (!(sparksGain > adds)) {
      break;
    }
    out = next;
    k++;
    open = open.filter((c) => c !== column);
  }
  return out;
};

/**
 * Clicks that turn a Fire from `from` to `to`: a click cycles to the next
 * owned type in Save code order (#207: green, blue, pink, orange, green).
 * Null when either type is not owned.
 */
export const fireClicks = (
  from: number,
  to: number,
  owned: readonly number[]
): number | null => {
  const cycle = [...owned].sort((a, b) => a - b);
  const i = cycle.indexOf(from);
  const j = cycle.indexOf(to);
  if (i < 0 || j < 0) {
    return null;
  }
  return (j - i + cycle.length) % cycle.length;
};

/** The Fire after one click on a Fire of `from`. */
export const nextFire = (from: number, owned: readonly number[]): number => {
  const cycle = [...owned].sort((a, b) => a - b);
  const i = cycle.indexOf(from);
  return cycle[(i + 1) % cycle.length] ?? from;
};
