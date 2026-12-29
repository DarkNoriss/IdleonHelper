/**
 * Holding a Cycle's Bursts for a full Board (#252, #261): the Combo record's
 * worth in the objective, the full-Board Burst the Cook Script forecasts, and the hold,
 * one decision with two reasons: the Fill hold with Heat of the East Wind
 * (ADR 0015), the Record hold without it (ADR 0013).
 *
 * @see docs/game-data/sushi-station.md (Combo)
 */
import type { Board, SushiContext } from "./board";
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
  type Objective,
  type PlanStep,
  msSinceMergeAfter,
  plan,
} from "./planner";
import { comboMulti } from "./rules";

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
 * The Priority whose objective plans a Burst (ADR 0039): a held Burst and
 * the record Burst are played Combo first, with the Combo record Priority's
 * objective (the Combo score, then Priority Auto's objective as the
 * tie-break); a free Burst with the player's Priority.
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
  readonly cookTier: number;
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

/** The highest Tier of the Cook band: the Tier the Cook bonus makes. */
export const cookBandTop = (cookTier: number): number => cookTier + 1;

/**
 * Sushi at or under the Cook band (the Cook tier and the Tier its Cook bonus
 * makes): on the Board a Burst leaves, the Cook-band sushi it left unlifted
 * (map #323).
 */
export const cookBandLeft = (board: Board, cookTier: number): number =>
  board.positions.filter(
    (p) =>
      p.kind === "slot" &&
      typeof p.sushi === "number" &&
      p.sushi <= cookBandTop(cookTier)
  ).length;

/** Why the Fill hold holds, in a player's words. */
export const FILL_HOLD_REASON =
  "with Heat of the East Wind owned, a Burst on a full Board has no empty Slot to cut a Wind chain, so the chains reach the high Tiers: the Board is Cooked as full as the fuel allows before the Burst";

/**
 * The hold of a Cycle's Bursts: one decision, two reasons.
 *
 * - **Fill hold** (ADR 0015): with Heat of the East Wind owned, the Cycle
 *   always Cooks and holds its Bursts while a Slot is empty, then plays its
 *   Bursts on the full Board. With Combo Meter the full-Board Burst is still
 *   forecast, for its planned Combo against the record (information only).
 * - **Record hold** (ADR 0013): without the Wind and with Combo Meter, the Cook Script
 *   forecasts a Burst on the Board with every empty Slot cooked full at the
 *   Cook tier. When it beats the record (or the Priority is Combo record,
 *   which always holds), the Cycle holds and plays one Burst for the record
 *   once the Board is full; else the Cook Script Bursts every Cycle.
 *
 * Null under Push tier (the highest Tier first: holding would delay new
 * Tiers) and, without the Wind, without Combo Meter.
 */
export const burstHold = (inputs: HoldInputs): Hold | null => {
  const { board, context, cookTier, record, priority } = inputs;
  if (priority === "push-tier") {
    return null;
  }
  const fill = context.windOwned;
  if (!fill && !context.comboMeterOwned) {
    return null;
  }
  const owned = board.positions.filter((p) => p.kind === "slot").length;
  const filled = owned - emptySlots(board);
  const forecast = context.comboMeterOwned
    ? planBurst(
        cookedFull(board, cookTier),
        context,
        () => comboObjective(),
        inputs.budget ?? HOLD_BUDGET
      )
    : null;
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
