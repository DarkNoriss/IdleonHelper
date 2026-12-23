/**
 * Where a held Burst's second staircase starts (ADR 0060, #397). A plan is
 * 8 Merges deep, so the planner starts a staircase where the next 8 Merges
 * score most: often so near the end of the Board that the chain runs out of
 * sushi and the Cook-band sushi before it are out of the Wind's reach. Two
 * other starts are therefore forecast to the Burst's end, and the start
 * whose whole Burst gains the most Progress is played.
 *
 * Whole-Burst forecasts take hundreds of ms: they run in the planning worker
 * (ADR 0014). `replaySteps` is a few drags on the simulator and may run on
 * the thread.
 */
import { type Board, type SushiContext, sushiAt, tierLimit } from "./board";
import { type BurstForecast, cookBandTop, planBurst } from "./hold";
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
export type StaircaseStart = {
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
export const replaySteps = (
  board: Board,
  context: SushiContext,
  drags: readonly Pick<PlanStep, "kind" | "from" | "to">[]
): PlanStep[] | null => {
  const steps: PlanStep[] = [];
  let at = board;
  let ctx = context;
  for (const sent of drags) {
    const step = stepOf(at, ctx, sent);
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
 * The first staircase's target (the first Merge's) and the index of the
 * Merge that starts the second: the first onto a sushi of the Cook band other
 * than that target. Null without a second one.
 */
const secondStart = (
  steps: readonly PlanStep[],
  bandTop: number
): { readonly first: number; readonly at: number } | null => {
  const opening = steps.findIndex((s) => s.kind === "merge");
  const first = steps[opening]?.to;
  if (first === undefined) {
    return null;
  }
  const at = steps.findIndex((s, i) => {
    if (i <= opening || s.kind !== "merge" || s.to === first) {
      return false;
    }
    const tier = sushiAt(steps[i - 1]!.prediction, s.to);
    return typeof tier === "number" && tier <= bandTop;
  });
  return at < 0 ? null : { first, at };
};

/** The first position from `from` on that pairs with the Cook-band sushi right before it. */
const pairFrom = (
  board: Board,
  from: number,
  bandTop: number
): number | null => {
  for (let at = Math.max(1, from); at < board.positions.length; at++) {
    const tier = sushiAt(board, at);
    if (
      typeof tier === "number" &&
      tier <= bandTop &&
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
 * so no Merge leaves a Path hole for its own Wind chain.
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
export const pickStaircaseStart = (
  forecast: BurstForecast,
  cookTier: number,
  objective: (board: Board) => Objective,
  budget: Budget
): {
  readonly forecast: BurstForecast;
  readonly staircase: StaircaseStart;
} | null => {
  const bandTop = cookBandTop(cookTier);
  const second = secondStart(forecast.steps, bandTop);
  if (second === null) {
    return null;
  }
  const { first, at } = second;
  const before = forecast.steps.slice(0, at);
  const { prediction: board, context } = before.at(-1)!;
  const planned = forecast.steps[at]!.to;
  const lastSushi = board.positions.findLastIndex(
    (p) => p.kind === "slot" && typeof p.sushi === "number"
  );
  const starts = new Set([
    pairFrom(board, first + 1, bandTop),
    pairFrom(board, lastSushi - context.windCap, bandTop),
  ]);
  const plannedProgress = liftProgress(forecast.steps);
  let best: { forecast: BurstForecast; staircase: StaircaseStart } | null =
    null;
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
    if (progress > (best?.staircase.progress ?? plannedProgress)) {
      best = {
        forecast: whole,
        staircase: { planned, start, progress, plannedProgress },
      };
    }
  }
  return best;
};
