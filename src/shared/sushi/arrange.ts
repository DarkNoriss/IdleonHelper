/**
 * The Arrangement (#272, ADR 0018): where the sushi sit for the length of one
 * Burst: as they are, descending along the Wind chain's path, or sawtooth.
 * The Cook Script always takes "descending" (ADR 0119); without that, the
 * layout whose forecast Burst is best is picked.
 *
 * The Wind's path is the owned Slots row-major: a chain wraps from column 14
 * into the next row's column 0.
 */
import { type Board, slotName, type SushiContext } from "./board";
import { type BurstForecast, planBurst } from "./hold";
import {
  boardProgress,
  type Budget,
  type Objective,
  type PlanStep,
} from "./planner";
import { planPark, type SortStep } from "./sort";
import { pickStaircaseStart, type StaircaseStart } from "./staircase";
import { plural } from "./words";

/** The Arrangements that can be forecast, "as it is" first. */
export type ArrangementKind = "as it is" | "descending" | "sawtooth";

export const ARRANGEMENT_KINDS: readonly ArrangementKind[] = [
  "as it is",
  "descending",
  "sawtooth",
];

/** One staircase over the whole Board: every sushi descending by Tier. */
export const descending = (tiers: readonly number[]): number[] =>
  [...tiers].sort((a, b) => b - a);

/**
 * Strictly descending runs, each taking one sushi of every Tier left,
 * highest run first: many short staircases instead of one long one.
 */
export const sawtooth = (tiers: readonly number[]): number[] => {
  const left = new Map<number, number>();
  for (const t of tiers) {
    left.set(t, (left.get(t) ?? 0) + 1);
  }
  const keys = [...left.keys()].sort((a, b) => b - a);
  const out: number[] = [];
  while (out.length < tiers.length) {
    for (const k of keys) {
      const n = left.get(k)!;
      if (n > 0) {
        out.push(k);
        left.set(k, n - 1);
      }
    }
  }
  return out;
};

/** Owned Slots holding a readable sushi, in the Wind's order. */
const filledSlots = (board: Board): number[] =>
  board.positions.flatMap((p, at) =>
    p.kind === "slot" && typeof p.sushi === "number" ? [at] : []
  );

/**
 * The Slot order of an Arrangement, for the park sort: its i-th Slot wants
 * the i-th highest Tier. Unreadable Slots and locked positions are never in
 * it. None for "as it is", which moves nothing. "descending" also takes the
 * empty Slots, last: the sushi close up, so no gap cuts a Wind chain.
 */
export const arrangementOrder = (
  board: Board,
  kind: ArrangementKind
): number[] => {
  if (kind === "as it is") {
    return [];
  }
  if (kind === "descending") {
    return board.positions.flatMap((p, at) =>
      p.kind === "slot" && p.sushi !== "unreadable" ? [at] : []
    );
  }
  const slots = filledSlots(board);
  const tiers = slots.map((at) => {
    const p = board.positions[at];
    return p?.kind === "slot" && typeof p.sushi === "number" ? p.sushi : 0;
  });
  const want = sawtooth(tiers);
  return slots
    .map((at, i) => ({ at, tier: want[i]!, i }))
    .sort((x, y) => y.tier - x.tier || x.i - y.i)
    .map((x) => x.at);
};

/**
 * The Swaps that put the Board into an Arrangement, through the park sort
 * over its `arrangementOrder`: Unreadable Slots and locked positions are left
 * alone; on a full Board every drag is a Swap, and the sort never Merges.
 */
export const arrangementSteps = (
  board: Board,
  context: SushiContext,
  kind: ArrangementKind
): SortStep[] => planPark(board, context, arrangementOrder(board, kind));

/** One candidate: its Swaps and its whole Burst forecast. */
export type Arrangement = {
  readonly kind: ArrangementKind;
  readonly steps: readonly SortStep[];
  /**
   * Its Slot order (`arrangementOrder`): the redo plans the sort towards it
   * from the Board as read when a Swap was not taken (ADR 0021).
   */
  readonly order: readonly number[];
  readonly forecast: BurstForecast;
  /** The forecast Burst as the objective scores it, higher first. */
  readonly score: readonly number[];
  /** Progress the forecast Burst gains (its Wind lifts). */
  readonly progressGained: number;
};

export type ArrangementPick = {
  readonly picked: Arrangement;
  readonly asItIs: Arrangement;
  /** Every candidate forecast, in `ARRANGEMENT_KINDS` order. */
  readonly candidates: readonly Arrangement[];
  /**
   * Set by `withStaircase` when the picked forecast's second staircase
   * starts elsewhere than the planner put it: `picked.forecast` is then that
   * Burst, and the Script plays its steps (ADR 0060).
   */
  readonly staircase?: StaircaseStart;
};

/** Lexicographic, higher first: > 0 when `a` beats `b`. */
const compareScores = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) {
      return d;
    }
  }
  return 0;
};

/**
 * The Arrangement whose whole Burst forecasts best (ADR 0018): each
 * candidate is reached with Swaps, its Burst forecast with `planBurst` and
 * `objective` (the one the Burst will be played with), and the whole Burst
 * scored by the objective on the Board as it is, one yardstick for all. The
 * best score wins; a tie goes to the fewest drags, so "as it is" wins a tie.
 * With `only`, that one is taken whatever the forecasts say, and "as it is" is
 * forecast beside it to tell what it adds.
 */
export const pickArrangement = (
  board: Board,
  context: SushiContext,
  objective: (board: Board) => Objective,
  budget: Budget,
  only?: "descending"
): ArrangementPick => {
  const yardstick = objective(board);
  const kinds: readonly ArrangementKind[] =
    only === undefined ? ARRANGEMENT_KINDS : ["as it is", only];
  const candidates = kinds.map((kind): Arrangement => {
    const order = arrangementOrder(board, kind);
    const steps = planPark(board, context, order);
    const start = steps.at(-1)?.prediction ?? board;
    const forecast = planBurst(start, context, objective, budget);
    const burst: readonly PlanStep[] = forecast.steps;
    const progressGained = boardProgress(forecast.board) - boardProgress(start);
    const score = yardstick.score({
      board: forecast.board,
      context: burst.at(-1)?.context ?? context,
      steps: burst,
      progressGained,
      comboScore: forecast.comboScore,
      merges: forecast.merges,
    });
    return { kind, steps, order, forecast, score, progressGained };
  });
  const picked =
    only === undefined
      ? candidates.reduce((best, c) => {
          const d = compareScores(c.score, best.score);
          return d > 0 || (d === 0 && c.steps.length < best.steps.length)
            ? c
            : best;
        })
      : candidates.at(-1)!;
  return { picked, asItIs: candidates[0]!, candidates };
};

/**
 * The pick with its forecast Burst's second staircase where the whole Burst
 * gains the most Progress (ADR 0060); the pick as it is when the planner's
 * start stands.
 */
export const withStaircase = (
  pick: ArrangementPick,
  cookTier: number,
  objective: (board: Board) => Objective,
  budget: Budget
): ArrangementPick => {
  const moved = pickStaircaseStart(
    pick.picked.forecast,
    cookTier,
    objective,
    budget
  );
  return moved === null
    ? pick
    : {
        ...pick,
        picked: {
          ...pick.picked,
          forecast: moved.forecast,
          progressGained: moved.staircase.progress,
        },
        staircase: moved.staircase,
      };
};

const amount = (n: number): string =>
  Math.abs(n) >= 1e6 ? n.toExponential(2) : `${Math.round(n)}`;

/** One candidate's forecast Burst, in words. */
const forecastText = (a: Arrangement, combo: boolean): string =>
  `+${amount(a.progressGained)} Progress, ${plural(a.forecast.merges, "Merge")}${combo ? `, Combo ${a.forecast.comboScore}` : ""}`;

/**
 * The Arrangement picked, its forecast Burst against "as it is", and its
 * Swaps: the Script's log line, the Advisor's step and the Cook summary say it.
 */
export const arrangementText = (
  pick: ArrangementPick,
  combo: boolean
): string => {
  const { picked, asItIs } = pick;
  return picked.kind === "as it is"
    ? `as it is: forecast Burst ${forecastText(picked, combo)}; no Arrangement forecasts better`
    : `${picked.kind}: forecast Burst ${forecastText(picked, combo)}, against ${forecastText(asItIs, combo)} as it is; ${plural(picked.steps.length, picked.steps.some((s) => s.kind === "move") ? "Move/Swap" : "Swap")}`;
};

/** A moved second staircase in words, for the Cook Script's log (ADR 0060). */
export const staircaseText = (staircase: StaircaseStart): string =>
  `the second staircase starts at ${slotName(staircase.start)}, not ${slotName(staircase.planned)}: +${amount(staircase.progress)} Progress over the whole Burst, against +${amount(staircase.plannedProgress)}`;
