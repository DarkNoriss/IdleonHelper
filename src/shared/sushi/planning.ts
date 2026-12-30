/**
 * The Sushi Station's heavy planning as plain-data requests (ADR 0014, #258):
 * the planner's beam search, the hold's full-Board Burst forecast and the Cook Script's
 * next steps each take hundreds of ms on a full Board, so the Bun main
 * process asks a worker (`planning-thread.ts`) and the same request can be
 * answered in place. An objective is a function and does not cross to a
 * worker, so a request names it as data (`ObjectiveSpec`) and both sides
 * build it with `objectiveOf`.
 */
import type { SushiPriority } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { type ArrangementPick, pickArrangement } from "./arrange";
import type { Board, SushiContext } from "./board";
import {
  type BurstStop,
  burstStop,
  type PlanEnd,
  planEndsOf,
} from "./burst-stop";
import {
  burstHold,
  type BurstStart,
  burstStart,
  comboRecordTerm,
  type CookBand,
  type Hold,
  type HoldInputs,
  highestFirstBurst,
} from "./hold";
import { knowledgeTerm } from "./knowledge";
import { type CycleHistory, knowledgeRateFromSave } from "./knowledge-rate";
import { type SushiLook, type SushiLookRequest, sushiLook } from "./look";
import { type NextSteps, type NextStepsInput, nextSteps } from "./next-steps";
import { objectiveFor, progressPerHour, type StationModel } from "./optimizer";
import {
  type BurstEnded,
  type Budget,
  burstEndedAt,
  DEFAULT_TIMING,
  liftProgress,
  type Objective,
  type Plan,
  plan,
  progressObjective,
} from "./planner";

/** The objective of most Merges. */
export const mergeObjective: Objective = {
  name: "merge",
  score: (node) => [node.merges],
};

/** A planner objective as data. */
export type ObjectiveSpec =
  /** Most Merges. */
  | { readonly kind: "merges" }
  /** Progress, each freed Slot worth `slotWorth`. */
  | { readonly kind: "progress"; readonly slotWorth: number }
  /**
   * The Cook Script (ADR 0010, 0013): the Priority's objective with the Knowledge term
   * and, with Combo Meter, the Combo record term.
   */
  | {
      readonly kind: "priority";
      readonly priority: SushiPriority;
      readonly board: Board;
      readonly model: StationModel;
      readonly cookTier: number;
      readonly fuel: number;
      /**
       * Played or forecast under the Fill hold: no Merge is charged for the
       * Charcoal it frees (ADR 0035).
       */
      readonly held: boolean;
      /** The station at the Cook Script's levels and its Cycle history: the Knowledge model. */
      readonly knowledge: {
        readonly station: SushiStationData;
        readonly cycles: CycleHistory;
      };
      /** With Combo Meter: the best Combo and what the running Burst made. */
      readonly comboRecord: {
        readonly best: number;
        readonly comboSoFar: number;
      } | null;
    };

/**
 * The objective of a spec on any Board: a Priority objective is built on the
 * Board it plans on (the spec's own when none is given), as the Cook Script re-plans;
 * its Knowledge rate, which no Board changes, is computed once.
 */
export const objectiveOnBoard = (
  spec: ObjectiveSpec
): ((board?: Board) => Objective) => {
  switch (spec.kind) {
    case "merges":
      return () => mergeObjective;
    case "progress": {
      const objective = progressObjective({ slotWorth: spec.slotWorth });
      return () => objective;
    }
    case "priority": {
      const { model, cookTier, fuel, held } = spec;
      const { knowledge } = knowledgeRateFromSave(
        spec.knowledge.station,
        spec.knowledge.cycles
      );
      return (board = spec.board) => {
        const pph = progressPerHour(model, board, cookTier);
        return objectiveFor(
          spec.priority,
          { board, model, cookTier, fuel, held },
          [
            knowledgeTerm(knowledge, pph),
            ...(spec.comboRecord === null
              ? []
              : [
                  comboRecordTerm(
                    spec.comboRecord.best,
                    pph,
                    spec.comboRecord.comboSoFar
                  ),
                ]),
          ]
        );
      };
    }
  }
};

export const objectiveOf = (spec: ObjectiveSpec): Objective =>
  objectiveOnBoard(spec)();

/** The next Merges of a Burst with the Wind (ADR 0121), at most `merges`. */
export type HighestFirstRequest = {
  readonly kind: "highest-first";
  readonly board: Board;
  readonly context: SushiContext;
  readonly band: CookBand;
  readonly merges: number;
  /** As `Budget.msSinceLastMerge`: set inside a Burst. */
  readonly msSinceLastMerge?: number;
};

/** Whether a Burst with the Wind starts on the Board now (ADR 0121). */
export type BurstStartRequest = {
  readonly kind: "burst-start";
  readonly board: Board;
  readonly context: SushiContext;
  readonly band: CookBand;
  /** False when no more Cook can ever be paid. */
  readonly canCook: boolean;
};

export type PlanRequest = {
  readonly kind: "plan";
  readonly board: Board;
  readonly context: SushiContext;
  readonly objective: ObjectiveSpec;
  readonly budget: Budget;
};

/** The Fill hold or the Record hold (#252, #261): its forecast plans a whole Burst. */
export type HoldRequest = {
  readonly kind: "hold";
  readonly inputs: HoldInputs;
};

/**
 * The Fill hold's Arrangement (#272, ADR 0018): each candidate's whole Burst
 * forecast with the objective the Burst will be played with. A Priority
 * objective is rebuilt on each Board the forecast plans on, as the Cook Script re-plans.
 */
export type ArrangeRequest = {
  readonly kind: "arrange";
  readonly board: Board;
  readonly context: SushiContext;
  readonly objective: ObjectiveSpec;
  readonly budget: Budget;
  /** The one Arrangement to take, whatever the forecasts say (ADR 0119). */
  readonly only?: "descending";
  /** Set with the Wind: every forecast merges the highest pair first (ADR
   *  0121). Absent, the planner's own. */
  readonly highestFirst?: CookBand;
};

export type NextStepsRequest = {
  readonly kind: "next-steps";
  readonly input: NextStepsInput;
};

/**
 * Where a held Burst stops (ADR 0048): the plan ends of its forecast, as
 * the Arrangement's pick forecast it, or the Board to forecast it on.
 */
export type BurstStopRequest = {
  readonly kind: "burst-stop";
  readonly band: CookBand;
  readonly burst:
    | { readonly kind: "ends"; readonly ends: readonly PlanEnd[] }
    | {
        readonly kind: "forecast";
        readonly board: Board;
        readonly context: SushiContext;
      };
};

export type PlanningRequest =
  | PlanRequest
  | HighestFirstRequest
  | BurstStartRequest
  | HoldRequest
  | ArrangeRequest
  | NextStepsRequest
  | BurstStopRequest
  | SushiLookRequest;

export type PlanningAnswer<R extends PlanningRequest> = R extends
  | PlanRequest
  | HighestFirstRequest
  ? Plan | BurstEnded
  : R extends HoldRequest
    ? Hold | null
    : R extends ArrangeRequest
      ? ArrangementPick
      : R extends BurstStartRequest
        ? BurstStart
        : R extends BurstStopRequest
          ? BurstStop | null
          : R extends SushiLookRequest
            ? SushiLook
            : NextSteps;

const burstStopOf = (r: BurstStopRequest): BurstStop | null => {
  const ends =
    r.burst.kind === "ends"
      ? r.burst.ends
      : planEndsOf(
          highestFirstBurst(r.burst.board, r.burst.context, r.band),
          r.burst.context
        );
  return burstStop({ ends, band: r.band });
};

const highestFirstOf = (r: HighestFirstRequest): Plan | BurstEnded => {
  const ended = r.context.comboMeterOwned
    ? burstEndedAt(r.msSinceLastMerge ?? null, DEFAULT_TIMING)
    : null;
  if (ended !== null) {
    return ended;
  }
  const { steps, comboScore } = highestFirstBurst(
    r.board,
    r.context,
    r.band,
    r.merges
  );
  return {
    kind: "plan",
    steps,
    score: [],
    progressGained: liftProgress(steps),
    comboScore,
  };
};

/** Answers a request in place: what the worker runs. */
export const answerPlanning = <R extends PlanningRequest>(
  request: R
): PlanningAnswer<R> => {
  const r: PlanningRequest = request;
  switch (r.kind) {
    case "plan":
      return plan(
        r.board,
        r.context,
        objectiveOf(r.objective),
        r.budget
      ) as PlanningAnswer<R>;
    case "highest-first":
      return highestFirstOf(r) as PlanningAnswer<R>;
    case "burst-start":
      return burstStart(
        r.board,
        r.context,
        r.band,
        r.canCook
      ) as PlanningAnswer<R>;
    case "hold":
      return burstHold(r.inputs) as PlanningAnswer<R>;
    case "arrange": {
      return pickArrangement(
        r.board,
        r.context,
        objectiveOnBoard(r.objective),
        r.budget,
        r.only,
        r.highestFirst
      ) as PlanningAnswer<R>;
    }
    case "next-steps":
      return nextSteps(r.input) as PlanningAnswer<R>;
    case "burst-stop":
      return burstStopOf(r) as PlanningAnswer<R>;
    case "look":
      return sushiLook(r) as PlanningAnswer<R>;
  }
};
