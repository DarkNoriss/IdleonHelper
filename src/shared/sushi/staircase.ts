/**
 * Where a held Burst's second staircase starts (ADR 0060, #397). A plan is
 * 8 Merges deep, so the planner starts a staircase where the next 8 Merges
 * score most: often so near the end of the Board that the chain runs out of
 * sushi and the Cook-band sushi before it are out of the Wind's reach. Two
 * other starts are therefore forecast to the Burst's end, and the start
 * whose whole Burst gains the most Progress is played.
 *
 * Whole-Burst forecasts take hundreds of ms: they run in the planning worker
 * (ADR 0014). `replayLine` is a few drags on the simulator and may run on
 * the thread.
 */
import { type Board, type SushiContext, sushiAt, tierLimit } from "./board";
import { type BurstForecast, planBurst } from "./hold";
import {
  type Budget,
  DEFAULT_TIMING,
  liftProgress,
  msSinceMergeAfter,
  type Objective,
  type Plan,
  type PlanStep,
} from "./planner";
import { drag } from "./rules";

/** A second staircase that starts somewhere else than the planner put it. */
export type StaircaseMove = {
  /** The planner's own start: the target of the staircase's first Merge. */
  readonly planned: number;
  /** The start picked. */
  readonly start: number;
  /** The whole Burst's lift Progress from the start picked, and from the planner's. */
  readonly progress: number;
  readonly plannedProgress: number;
};

/** The step a drag makes when it still is of `kind`; null when it is not. */
const stepOf = (
  board: Board,
  context: SushiContext,
  { kind, from, to }: Pick<PlanStep, "kind" | "from" | "to">
): PlanStep | null => {
  const outcome = drag(board, context, from, to);
  return outcome.kind !== kind
    ? null
    : {
        kind,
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
 * The same drags from `board`, predicted again: the Board as read may differ
 * from the one they were forecast on (a cut chain, a drag not taken). Null
 * when one of them is no longer the Merge, Move or Swap it was.
 */
export const replayLine = (
  board: Board,
  context: SushiContext,
  line: readonly Pick<PlanStep, "kind" | "from" | "to">[]
): PlanStep[] | null => {
  const steps: PlanStep[] = [];
  let at = board;
  let ctx = context;
  for (const drawn of line) {
    const step = stepOf(at, ctx, drawn);
    if (step === null) {
      return null;
    }
    steps.push(step);
    at = step.prediction;
    ctx = step.context;
  }
  return steps;
};

/** A forecast Burst's steps, one list per plan. */
export const plansOf = (
  forecast: Pick<BurstForecast, "steps" | "planEnds">
): (readonly PlanStep[])[] =>
  forecast.planEnds.map((end, i) =>
    forecast.steps.slice(forecast.planEnds[i - 1] ?? 0, end)
  );

/** Forecast steps as the plan a Burst carries out; no search scored them. */
export const planOfSteps = (steps: readonly PlanStep[]): Plan => ({
  kind: "plan",
  steps,
  score: [],
  progressGained: liftProgress(steps),
  comboScore: steps.reduce((sum, s) => sum + s.comboScore, 0),
});

/**
 * The index of the Merge that starts the Burst's second staircase: the first
 * onto a Cook-band sushi other than the first staircase's target; -1 if none.
 */
const secondStart = (steps: readonly PlanStep[], cookBand: number): number => {
  const first = steps[0]?.to;
  return steps.findIndex((s, i) => {
    if (i === 0 || s.kind !== "merge" || s.to === first) {
      return false;
    }
    const tier = sushiAt(steps[i - 1]!.prediction, s.to);
    return typeof tier === "number" && tier <= cookBand;
  });
};

/** The first position from `from` on that pairs with the Cook-band sushi right before it. */
const pairFrom = (
  board: Board,
  from: number,
  cookBand: number
): number | null => {
  for (let at = Math.max(1, from); at < board.positions.length; at++) {
    const tier = sushiAt(board, at);
    if (
      typeof tier === "number" &&
      tier <= cookBand &&
      sushiAt(board, at - 1) === tier
    ) {
      return at;
    }
  }
  return null;
};

/**
 * The staircase climbed from `start`: the sushi right before it Merged onto
 * it, then the nearest equal sushi before it, for as long as there is one and
 * the Merge still starts a Wind chain. Every source lies before the target,
 * so no Merge puts a hole in its own chain's path.
 */
const climb = (
  board: Board,
  context: SushiContext,
  start: number
): PlanStep[] => {
  const steps: PlanStep[] = [];
  let at = board;
  let ctx = context;
  for (;;) {
    const tier = sushiAt(at, start);
    if (typeof tier !== "number" || tier > tierLimit(ctx)) {
      return steps;
    }
    let from = start - 1;
    while (from >= 0 && sushiAt(at, from) !== tier) {
      from--;
    }
    const step =
      from < 0 ? null : stepOf(at, ctx, { kind: "merge", from, to: start });
    if (step === null) {
      return steps;
    }
    steps.push(step);
    at = step.prediction;
    ctx = step.context;
  }
};

/** `head`, then the planner to the Burst's end; the head is split into plans of `budget.depth`. */
const playedOn = (
  head: readonly PlanStep[],
  objective: (board: Board) => Objective,
  budget: Budget
): BurstForecast => {
  const last = head.at(-1)!;
  const rest = planBurst(last.prediction, last.context, objective, {
    ...budget,
    ...(last.context.comboMeterOwned
      ? {
          msSinceLastMerge:
            msSinceMergeAfter(budget.timing ?? DEFAULT_TIMING, head) ?? 0,
        }
      : {}),
  });
  const steps = [...head, ...rest.steps];
  const planEnds: number[] = [];
  for (let end = budget.depth; end < head.length; end += budget.depth) {
    planEnds.push(end);
  }
  return {
    steps,
    comboScore: steps.reduce((sum, s) => sum + s.comboScore, 0),
    merges: steps.filter((s) => s.kind === "merge").length,
    board: rest.board,
    planEnds: [
      ...planEnds,
      head.length,
      ...rest.planEnds.map((end) => end + head.length),
    ],
  };
};

/**
 * The forecast Burst with its second staircase where the whole Burst gains
 * the most lift Progress (ADR 0060). Tried against the planner's own start:
 * the first Cook-band pair after the first staircase, and the start whose
 * longest chain (the Wind cap) ends at the Board's last sushi. The Combo is
 * not weighed. Null when the planner's start stands: it wins a tie, and a
 * Burst with no second staircase has nothing to move.
 */
export const moveStaircase = (
  forecast: BurstForecast,
  cookTier: number,
  objective: (board: Board) => Objective,
  budget: Budget
): {
  readonly forecast: BurstForecast;
  readonly move: StaircaseMove;
} | null => {
  const cookBand = cookTier + 1;
  const at = secondStart(forecast.steps, cookBand);
  if (at < 0) {
    return null;
  }
  const before = forecast.steps.slice(0, at);
  const { prediction: board, context } = before.at(-1)!;
  const planned = forecast.steps[at]!.to;
  const lastSushi = board.positions.findLastIndex(
    (p) => p.kind === "slot" && typeof p.sushi === "number"
  );
  const starts = new Set([
    pairFrom(board, before[0]!.to + 1, cookBand),
    pairFrom(board, lastSushi - context.windCap, cookBand),
  ]);
  const plannedProgress = liftProgress(forecast.steps);
  let best: { forecast: BurstForecast; move: StaircaseMove } | null = null;
  for (const start of starts) {
    if (start === null || start === planned) {
      continue;
    }
    const climbed = climb(board, context, start);
    if (climbed.length === 0) {
      continue;
    }
    const whole = playedOn([...before, ...climbed], objective, budget);
    const progress = liftProgress(whole.steps);
    if (progress > (best?.move.progress ?? plannedProgress)) {
      best = {
        forecast: whole,
        move: { planned, start, progress, plannedProgress },
      };
    }
  }
  return best;
};
