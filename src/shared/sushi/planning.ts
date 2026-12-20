/**
 * The Sushi Station's heavy planning as plain-data requests (ADR 0014, #258):
 * the planner's beam search, the hold's full-Board Burst forecast and Auto's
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
import { burstHold, comboRecordTerm, type Hold, type HoldInputs } from "./hold";
import { knowledgeTerm } from "./knowledge";
import { type CycleHistory, knowledgeRateFromSave } from "./knowledge-rate";
import { type NextSteps, type NextStepsInput, nextSteps } from "./next-steps";
import { objectiveFor, progressPerHour, type StationModel } from "./optimizer";
import {
  type BurstEnded,
  type Budget,
  type Objective,
  type Plan,
  plan,
  progressObjective,
} from "./planner";

/** The `merge` mode's objective: most Merges. */
export const mergeObjective: Objective = {
  name: "merge",
  score: (node) => [node.merges],
};

/** A planner objective as data. */
export type ObjectiveSpec =
  /** The `merge` mode: most Merges. */
  | { readonly kind: "merges" }
  /** The `wind` mode: Progress, each freed Slot worth `slotWorth`. */
  | { readonly kind: "progress"; readonly slotWorth: number }
  /**
   * Auto (ADR 0010, 0013): the Priority's objective with the Knowledge term
   * and, with Combo Meter, the Combo record term.
   */
  | {
      readonly kind: "priority";
      readonly priority: SushiPriority;
      readonly board: Board;
      readonly model: StationModel;
      readonly cookTier: number;
      readonly fuel: number;
      /** The station at Auto's levels and its Cycle history: the Knowledge model. */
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

export const objectiveOf = (spec: ObjectiveSpec): Objective => {
  switch (spec.kind) {
    case "merges":
      return mergeObjective;
    case "progress":
      return progressObjective({ slotWorth: spec.slotWorth });
    case "priority": {
      const { board, model, cookTier, fuel } = spec;
      const pph = progressPerHour(model, board, cookTier);
      const { knowledge } = knowledgeRateFromSave(
        spec.knowledge.station,
        spec.knowledge.cycles
      );
      return objectiveFor(spec.priority, { board, model, cookTier, fuel }, [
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
      ]);
    }
  }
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
 * objective is rebuilt on each Board the forecast plans on, as Auto re-plans.
 */
export type ArrangeRequest = {
  readonly kind: "arrange";
  readonly board: Board;
  readonly context: SushiContext;
  readonly objective: ObjectiveSpec;
  readonly budget: Budget;
};

export type NextStepsRequest = {
  readonly kind: "next-steps";
  readonly input: NextStepsInput;
};

export type PlanningRequest =
  | PlanRequest
  | HoldRequest
  | ArrangeRequest
  | NextStepsRequest;

export type PlanningAnswer<R extends PlanningRequest> = R extends PlanRequest
  ? Plan | BurstEnded
  : R extends HoldRequest
    ? Hold | null
    : R extends ArrangeRequest
      ? ArrangementPick
      : NextSteps;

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
    case "hold":
      return burstHold(r.inputs) as PlanningAnswer<R>;
    case "arrange": {
      const spec = r.objective;
      return pickArrangement(
        r.board,
        r.context,
        (board) =>
          objectiveOf(spec.kind === "priority" ? { ...spec, board } : spec),
        r.budget
      ) as PlanningAnswer<R>;
    }
    case "next-steps":
      return nextSteps(r.input) as PlanningAnswer<R>;
  }
};
