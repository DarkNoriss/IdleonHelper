/**
 * The Combo record in Auto (ADR 0013, #247, #252): the record's worth in the
 * objective, the full-Board Burst Auto forecasts, and the Record hold.
 *
 * @see docs/game-data/sushi-station.md (Combo)
 */
import type { Board, SushiContext } from "./board";
import { BONUS_HORIZON_HOURS } from "./knowledge";
import {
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
  plan,
  stepMs,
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

/** Plans in one Burst at most; a guard (a full Board holds 120 sushi). */
export const MAX_BURST_PLANS = 30;

export type BurstForecast = {
  readonly steps: readonly PlanStep[];
  readonly comboScore: number;
  readonly merges: number;
  /** The Board the Burst leaves. */
  readonly board: Board;
};

/**
 * One whole Burst as Auto plays it: plans chained the way the Script
 * re-plans inside a Burst (each with the time since its last Merge), until a
 * plan makes no Merge or the Burst ends. Plan time is not counted, as live.
 */
export const planBurst = (
  board: Board,
  context: SushiContext,
  objective: (board: Board) => Objective,
  budget: Budget
): BurstForecast => {
  const timing = budget.timing ?? DEFAULT_TIMING;
  const steps: PlanStep[] = [];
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
    combo += result.comboScore;
    merges += made;
    const last = result.steps.at(-1)!;
    at = last.prediction;
    ctx = last.context;
    let after = 0;
    for (const s of result.steps) {
      after = s.kind === "merge" ? 0 : after + stepMs(timing, s);
    }
    since = context.comboMeterOwned ? after : undefined;
  }
  return { steps, comboScore: combo, merges, board: at };
};

/**
 * The budget of the full-Board Burst forecast: narrower than a live plan's
 * so the Advisor stays quick; a narrower beam finds no more Combo, so it
 * only ever under-promises a record.
 */
export const HOLD_BUDGET: Budget = { depth: 8, width: 16 };

export type RecordHoldInputs = {
  /** The Board now (after the Slot layout and Fires). */
  readonly board: Board;
  readonly context: SushiContext;
  readonly cookTier: number;
  /** The best Combo: the Save's `Sushi[4][8]` with Auto's overlay. */
  readonly record: number;
  readonly priority: SushiPriority;
  readonly budget?: Budget;
};

export type RecordHold = {
  /** Auto Cooks and holds its Bursts until the Board is full. */
  readonly holding: boolean;
  /** Slots holding a sushi, of the Slots owned, on the Board given. */
  readonly filled: number;
  readonly owned: number;
  /** The Combo of the Burst forecast on the Board cooked full. */
  readonly plannedCombo: number;
  readonly record: number;
  /** "Hold for a Combo record: ...", "Burst for a Combo record" or "Burst every Cycle". */
  readonly decision: string;
  readonly reason: string;
  /** The forecast Burst on the Board cooked full. */
  readonly forecast: BurstForecast;
};

/** The Board with every empty Slot holding a Cook of `tier`. */
export const cookedFull = (board: Board, tier: number): Board => ({
  ...board,
  positions: board.positions.map((p) =>
    p.kind === "slot" && p.sushi === null ? { ...p, sushi: tier } : p
  ),
});

/**
 * The Record hold (ADR 0013): with Combo Meter owned, Auto forecasts a Burst
 * on the Board with every empty Slot cooked full at the Cook tier. When it
 * beats the record (or the Priority is Combo record, which always holds),
 * the Cycle Cooks and holds its Bursts while a Slot is empty and plays one
 * Burst for the record once the Board is full; else Auto Bursts every Cycle.
 * Null without Combo Meter and under Push tier (the highest Tier first:
 * holding would delay new Tiers).
 */
export const recordHold = (inputs: RecordHoldInputs): RecordHold | null => {
  const { board, context, cookTier, record, priority } = inputs;
  if (!context.comboMeterOwned || priority === "push-tier") {
    return null;
  }
  const owned = board.positions.filter((p) => p.kind === "slot").length;
  const filled = owned - emptySlots(board);
  const forecast = planBurst(
    cookedFull(board, cookTier),
    context,
    () => comboObjective(),
    inputs.budget ?? HOLD_BUDGET
  );
  const planned = forecast.comboScore;
  const beats = planned > record;
  const holding = beats || priority === "combo-record";
  const versus = `planned ${planned} vs best ${record}`;
  const why = beats
    ? `the Board cooked full with Tier ${cookTier} plans a Burst of Combo ${planned}, past the best ${record}: one Burst on the full Board for the record`
    : `the Priority Combo record always holds for a full Board, though the forecast Burst (Combo ${planned}) does not beat the best ${record}`;
  return {
    holding,
    filled,
    owned,
    plannedCombo: planned,
    record,
    forecast,
    decision: !holding
      ? "Burst every Cycle"
      : filled < owned
        ? `Hold for a Combo record: ${filled} of ${owned} Slots, ${versus}`
        : "Burst for a Combo record",
    reason: holding
      ? why
      : `no full Board beats the record: the Board cooked full with Tier ${cookTier} plans a Burst of Combo ${planned}, not past the best ${record}`,
  };
};
