/**
 * Holding a Cycle's Bursts for a full Board (#252, #261): the Combo record's
 * worth in the objective, the full-Board Burst the Cook Script forecasts, and the hold,
 * one decision with two reasons: the Fill hold with Heat of the East Wind
 * (ADR 0015), the Record hold without it (ADR 0013).
 *
 * @see docs/game-data/sushi-station.md (Combo)
 */
import { type Board, type SushiContext, sushiAt, tierLimit } from "./board";
import { BONUS_HORIZON_HOURS } from "./knowledge";
import {
  cookedFull,
  emptySlots,
  type ObjectiveTerm,
  type SushiPriority,
} from "./optimizer";
import {
  type Budget,
  comboObjective,
  DEFAULT_TIMING,
  liftProgress,
  type Objective,
  type PlanStep,
  msSinceMergeAfter,
  plan,
} from "./planner";
import { comboMulti, drag } from "./rules";
import { plural } from "./words";

/** Where the Save keeps the best Combo, the record (`Sushi[4][8]`). */
export const COMBO_RECORD_STAT = 8;

/** What beating `best` with `combo` is worth: `ln(ComboMulti(combo) / ComboMulti(best))`, 0 when it does not beat it. */
export const comboGain = (best: number, combo: number): number =>
  combo <= best ? 0 : Math.log(comboMulti(combo) / comboMulti(best));

/**
 * The Combo record in Priority Auto's objective: a plan whose Combo, with the
 * `comboSoFar` its Burst already made, beats the best Combo adds the gain at
 * `Progress per hour x Bonus horizon`.
 */
export const comboRecordTerm = (
  best: number,
  progressPerHour: number,
  comboSoFar = 0,
  horizonHours: number = BONUS_HORIZON_HOURS
): ObjectiveTerm => {
  const base = Math.max(best, comboSoFar);
  const scale = progressPerHour * horizonHours;
  return (node) => comboGain(base, comboSoFar + node.comboScore) * scale;
};

/**
 * How a Burst is played: `free` when nothing holds it, `held` under the Fill
 * hold, `record` as the Record hold's one Burst for the Combo record.
 */
export type BurstMode = "free" | "held" | "record";

/**
 * The Priority whose objective plans a Burst without the Wind: the record
 * Burst is played Combo first, with the Combo record Priority's objective
 * (the Combo score, then Priority Auto's objective as the tie-break), a free
 * Burst with the player's Priority. With the Wind no objective picks a Merge
 * (ADR 0121).
 */
export const burstPriority = (
  priority: SushiPriority,
  mode: BurstMode
): SushiPriority => (mode === "free" ? priority : "combo-record");

/** Plans in one Burst at most; a guard (a full Board holds 120 sushi). */
export const MAX_BURST_PLANS = 30;

export type BurstForecast = {
  readonly steps: readonly PlanStep[];
  readonly comboScore: number;
  readonly merges: number;
  /** The Board the Burst leaves. */
  readonly board: Board;
  /**
   * Where each plan ends: the steps played by then, one entry per plan, in
   * order (ADR 0048 weighs a stop at each).
   */
  readonly planEnds: readonly number[];
};

/**
 * One whole Burst as the Cook Script plays it: plans chained the way the Script
 * re-plans inside a Burst (each with the time since its last Merge, its
 * chain wait included), until a plan makes no Merge or the Burst ends. Plan
 * time is not counted, as live.
 */
export const planBurst = (
  board: Board,
  context: SushiContext,
  objective: (board: Board) => Objective,
  budget: Budget
): BurstForecast => {
  const timing = budget.timing ?? DEFAULT_TIMING;
  const steps: PlanStep[] = [];
  const planEnds: number[] = [];
  let at = board;
  let ctx = context;
  let combo = 0;
  let merges = 0;
  let since: number | undefined;
  for (let n = 0; n < MAX_BURST_PLANS; n++) {
    const result = plan(at, ctx, objective(at), {
      ...budget,
      ...(since === undefined ? {} : { msSinceLastMerge: since }),
    });
    if (result.kind !== "plan") {
      break;
    }
    const made = result.steps.filter((s) => s.kind === "merge").length;
    if (made === 0) {
      break;
    }
    steps.push(...result.steps);
    planEnds.push(steps.length);
    combo += result.comboScore;
    merges += made;
    const last = result.steps.at(-1)!;
    at = last.prediction;
    ctx = last.context;
    // The plan has a Merge, so the time after it is a number: the last
    // Merge's chain wait and the steps after it (#205).
    since = context.comboMeterOwned
      ? (msSinceMergeAfter(timing, result.steps) ?? 0)
      : undefined;
  }
  return { steps, comboScore: combo, merges, board: at, planEnds };
};

/** Merges in one plan of a Burst with the Wind: the stop is weighed (ADR
 *  0048), and the Board planned on again, after each. */
export const WIND_PLAN_MERGES = 8;

/**
 * The next Merge of a Burst with Heat of the East Wind (ADR 0121): the
 * highest Tier with a pair the Wind can start a chain from, so the staircase
 * is climbed from where it is and worked down. The target is the second sushi
 * of that Tier along the Wind's path and the source the first, so no Merge
 * leaves a Path hole for its own chain. Null when no such pair is left.
 */
const highestMerge = (board: Board, context: SushiContext): PlanStep | null => {
  const limit = Math.min(tierLimit(context), context.topTier - 1);
  /** The first Slot of each Tier, and the highest Tier with a second. */
  const firsts = new Map<number, number>();
  let pair: { tier: number; from: number; to: number } | null = null;
  for (let at = 0; at < board.positions.length; at++) {
    const tier = sushiAt(board, at);
    if (typeof tier !== "number" || tier > limit) {
      continue;
    }
    const from = firsts.get(tier);
    if (from === undefined) {
      firsts.set(tier, at);
    } else if (pair === null || tier > pair.tier) {
      pair = { tier, from, to: at };
    }
  }
  if (pair === null) {
    return null;
  }
  const { from, to } = pair;
  const outcome = drag(board, context, from, to);
  return outcome.kind !== "merge"
    ? null
    : {
        kind: "merge",
        from,
        to,
        lifts: outcome.lifts,
        comboScore: outcome.comboScore,
        creations: outcome.creations,
        prediction: outcome.board,
        context: outcome.context,
        gapMs: null,
      };
};

/**
 * A Burst with Heat of the East Wind (ADR 0121): always the highest pair, for
 * as long as the Board holds fodder, the sushi at or under the Cook band. Every
 * Merge spends a sweep of the Wind, so without fodder the pairs left are kept.
 * Only a full Board gets one Merge with no fodder: no Cook has a Slot before
 * it. Fodder is counted, not checked for a chain's reach. No search, so a whole
 * Burst takes about a millisecond. `merges` cuts it short.
 */
export const highestFirstBurst = (
  board: Board,
  context: SushiContext,
  band: CookBand,
  merges = Infinity
): BurstForecast => {
  const steps: PlanStep[] = [];
  const planEnds: number[] = [];
  let at = board;
  let ctx = context;
  while (
    steps.length < merges &&
    (cookBandLeft(at, band) > 0 || emptySlots(at) === 0)
  ) {
    const step = highestMerge(at, ctx);
    if (step === null) {
      break;
    }
    steps.push(step);
    at = step.prediction;
    ctx = step.context;
    if (steps.length % WIND_PLAN_MERGES === 0) {
      planEnds.push(steps.length);
    }
  }
  if (steps.length % WIND_PLAN_MERGES !== 0) {
    planEnds.push(steps.length);
  }
  return {
    steps,
    comboScore: steps.reduce((sum, s) => sum + s.comboScore, 0),
    merges: steps.length,
    board: at,
    planEnds,
  };
};

/** The Board with its sushi going down by Tier along the Wind's path, the
 *  empty Slots last, as Cook sorts it before a Burst (ADR 0119). */
const sortedDown = (board: Board): Board => {
  const tiers = board.positions
    .flatMap((p) =>
      p.kind === "slot" && typeof p.sushi === "number" ? [p.sushi] : []
    )
    .sort((a, b) => b - a);
  let next = 0;
  return {
    ...board,
    positions: board.positions.map((p) =>
      p.kind === "slot" && p.sushi !== "unreadable"
        ? { ...p, sushi: tiers[next++] ?? null }
        : p
    ),
  };
};

/**
 * The least share of the full Board's Burst a Burst must be worth, in lift
 * Progress, to start with Slots still empty (ADR 0121).
 */
export const BURST_START_SHARE = 0.75;

/** Whether a Burst with the Wind starts on a Board now (ADR 0121). */
export type BurstStart = {
  readonly starts: boolean;
  readonly empty: number;
  /** The lift Progress of a Burst on the Board now, and on it cooked full,
   *  each sorted; null where they are not weighed: on a full Board, and
   *  where no more Cook can be paid. */
  readonly worth: { readonly now: number; readonly full: number } | null;
};

/**
 * Whether a round that has Cooked what it can starts its Burst (ADR 0121): on
 * a full Board always, as only a Merge frees a Slot; with Slots empty when a
 * Burst now is worth `BURST_START_SHARE` of one on the full Board. Else the
 * pairs wait for more Cooks. A Board where even the full one lifts nothing has
 * nothing to wait for, and neither has one where no more Cook can ever be paid
 * (`canCook` false: a Cook costs more than the fuel cap holds).
 */
export const burstStart = (
  board: Board,
  context: SushiContext,
  band: CookBand,
  canCook = true
): BurstStart => {
  const empty = emptySlots(board);
  if (empty === 0) {
    return { starts: true, empty, worth: null };
  }
  const burstOn = (from: Board) =>
    highestFirstBurst(sortedDown(from), context, band);
  const burst = burstOn(board);
  if (!canCook) {
    return { starts: burst.merges > 0, empty, worth: null };
  }
  const now = liftProgress(burst.steps);
  const full = liftProgress(burstOn(cookedFull(board, band.tier)).steps);
  return {
    starts: burst.merges > 0 && now >= BURST_START_SHARE * full,
    empty,
    worth: { now, full },
  };
};

/** Why no Burst comes on a Board no more Cook can be paid for. */
export const NO_COOK_TEXT =
  "no fodder is left, and no Cook of this Cook tier can ever be paid";

/** Why a Burst does not start yet, in a player's words. */
export const burstWaitText = ({ empty, worth }: BurstStart): string =>
  worth === null
    ? NO_COOK_TEXT
    : `the Board has ${plural(empty, "empty Slot")}, and a Burst on it now is worth ${
        worth.full === 0 ? 0 : Math.floor((worth.now / worth.full) * 100)
      } % of one on the full Board, under ${BURST_START_SHARE * 100} %`;

/**
 * The budget of the full-Board Burst forecast: narrower than a live plan's
 * so the Advisor stays quick; a narrower beam finds no more Combo, so it
 * only ever under-promises a record.
 */
export const HOLD_BUDGET: Budget = { depth: 8, width: 16 };

export type HoldInputs = {
  /** The Board now (after the Slot layout and Fires). */
  readonly board: Board;
  readonly context: SushiContext;
  readonly band: CookBand;
  /** The best Combo: the Save's `Sushi[4][8]` with the Cook Script's overlay. */
  readonly record: number;
  readonly priority: SushiPriority;
  readonly budget?: Budget;
};

/**
 * Why Cook holds its Bursts while it Cooks the Board full: `fill` with Heat
 * of the East Wind owned (ADR 0015, every Cycle), `record` without it when a
 * full-Board Burst is planned to beat the best Combo (ADR 0013).
 */
export type HoldKind = "fill" | "record";

/** "Fill hold" or "Record hold": the name in every log line and view. */
export const holdName = (kind: HoldKind): string =>
  kind === "fill" ? "Fill hold" : "Record hold";

export type Hold = {
  readonly kind: HoldKind;
  /** Cook Cooks and holds its Bursts until the Board is full or the fuel is
   *  used up. */
  readonly holding: boolean;
  /** Slots holding a sushi, of the Slots owned, on the Board given. */
  readonly filled: number;
  readonly owned: number;
  /**
   * The Combo of the Burst forecast on the Board cooked full; null for a
   * Fill hold without Combo Meter (no Combo counts).
   */
  readonly plannedCombo: number | null;
  readonly record: number;
  /**
   * "Fill hold: N of M Slots", "Record hold: N of M Slots, planned X vs best
   * Y", "Burst on the full Board", "Burst for a Combo record" or "Burst every
   * Cycle".
   */
  readonly decision: string;
  readonly reason: string;
  /** The forecast Burst on the Board cooked full, Combo first; null when not forecast. */
  readonly forecast: BurstForecast | null;
};

/**
 * Whether a Cycle's Bursts are held (ADR 0035): every Burst played or
 * forecast under the Fill hold, the Arrangement's included. A Record hold's
 * Burst is not: without the Wind, fuel can still be the Bottleneck.
 */
export const isHeld = (hold: Pick<Hold, "kind"> | null): boolean =>
  hold?.kind === "fill";

/**
 * Whether every Burst of the Cook Script's is under the Fill hold with no Cook rate
 * budget (#267, ADR 0052): the Cycle stays in the station for fuel, holds one
 * Burst, and fuel stays the Bottleneck. Known before the hold is forecast.
 */
export const fillHoldOnly = (auto: {
  readonly windOwned: boolean;
  readonly comboMeterOwned: boolean;
  readonly priority: SushiPriority;
  readonly cookRateBudget: number | null;
}): boolean =>
  auto.windOwned &&
  auto.cookRateBudget === null &&
  auto.priority !== "push-tier" &&
  // The Combo record Priority without Combo Meter is refused: no Burst.
  !(auto.priority === "combo-record" && !auto.comboMeterOwned);

/** The Board with every empty Slot holding a Cook of `tier` (it lives with the Cook tier pick, ADR 0040). */
export { cookedFull };

/**
 * The Cook band: the Tiers a Cook comes out at, from the Cook tier (`tier`) to
 * the highest its Cook bonus makes (`top`).
 */
export type CookBand = { readonly tier: number; readonly top: number };

/** The Cook band of a Cook tier; `bonusTiers` is the station's `cookBonusTiers`. */
export const cookBandOf = (tier: number, bonusTiers: number): CookBand => ({
  tier,
  top: tier + bonusTiers,
});

/**
 * Sushi at or under the Cook band, the fodder of the Wind chains (ADR 0121): on the Board a Burst
 * leaves, the Cook-band sushi it left unlifted (map #323).
 */
export const cookBandLeft = (
  board: Board,
  band: Pick<CookBand, "top">
): number =>
  board.positions.filter(
    (p) =>
      p.kind === "slot" && typeof p.sushi === "number" && p.sushi <= band.top
  ).length;

/** Why the Fill hold holds, in a player's words. */
export const FILL_HOLD_REASON =
  "with Heat of the East Wind owned, a Burst on a full Board has no empty Slot to cut a Wind chain, so the chains reach the high Tiers: the Board is Cooked as full as the fuel allows before the Burst";

/**
 * The hold of a Cycle's Bursts: one decision, two reasons.
 *
 * - **Fill hold** (ADR 0015): with Heat of the East Wind owned, the Cycle
 *   always Cooks and holds its Bursts while a Slot is empty, then plays its
 *   Bursts on the full Board. With Combo Meter the full-Board Burst, sorted
 *   and the highest pair first (ADR 0121), is still forecast, for its planned Combo against the record (information only).
 * - **Record hold** (ADR 0013): without the Wind and with Combo Meter, the Cook Script
 *   forecasts a Burst on the Board with every empty Slot cooked full at the
 *   Cook tier. When it beats the record (or the Priority is Combo record,
 *   which always holds), the Cycle holds and plays one Burst for the record
 *   once the Board is full; else the Cook Script Bursts every Cycle.
 *
 * Null under Push tier (with the Wind it still waits for the start of
 * `burstStart`, but plays whole Bursts) and, without the Wind, without Combo
 * Meter.
 */
export const burstHold = (inputs: HoldInputs): Hold | null => {
  const { board, context, band, record, priority } = inputs;
  const cookTier = band.tier;
  if (priority === "push-tier") {
    return null;
  }
  const fill = context.windOwned;
  if (!fill && !context.comboMeterOwned) {
    return null;
  }
  const owned = board.positions.filter((p) => p.kind === "slot").length;
  const filled = owned - emptySlots(board);
  const full = cookedFull(board, cookTier);
  const forecast = !context.comboMeterOwned
    ? null
    : fill
      ? highestFirstBurst(sortedDown(full), context, band)
      : planBurst(
          full,
          context,
          () => comboObjective(),
          inputs.budget ?? HOLD_BUDGET
        );
  const planned = forecast?.comboScore ?? null;
  const versus =
    planned === null ? "" : `, planned ${planned} vs best ${record}`;
  if (fill) {
    return {
      kind: "fill",
      holding: true,
      filled,
      owned,
      plannedCombo: planned,
      record,
      forecast,
      decision:
        filled < owned
          ? `Fill hold: ${filled} of ${owned} Slots${versus}`
          : "Burst on the full Board",
      reason: FILL_HOLD_REASON,
    };
  }
  const combo = planned ?? 0;
  const beats = combo > record;
  const holding = beats || priority === "combo-record";
  const why = beats
    ? `the Board cooked full with Tier ${cookTier} plans a Burst of Combo ${combo}, past the best ${record}: one Burst on the full Board for the record`
    : `the Priority Combo record always holds for a full Board, though the forecast Burst (Combo ${combo}) does not beat the best ${record}`;
  return {
    kind: "record",
    holding,
    filled,
    owned,
    plannedCombo: combo,
    record,
    forecast,
    decision: !holding
      ? "Burst every Cycle"
      : filled < owned
        ? `Record hold: ${filled} of ${owned} Slots${versus}`
        : "Burst for a Combo record",
    reason: holding
      ? why
      : `no full Board beats the record: the Board cooked full with Tier ${cookTier} plans a Burst of Combo ${combo}, not past the best ${record}`,
  };
};
