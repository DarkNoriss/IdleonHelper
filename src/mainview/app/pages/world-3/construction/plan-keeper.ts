// One Cog board plan per Save and Cog board goal (#518), kept while the app
// runs. A plan nobody waits for any more is stopped, so that the one asked for
// does not wait behind it.
import type { CogBoardGoal } from "@/shared/construction/goal";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { BoardPlan } from "./plan-job";
import type { BoardPlanner } from "./plan-off-thread";

export type SettledPlan =
  | { readonly kind: "ready"; readonly plan: BoardPlan }
  /** No worker can work it out. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed" };

/** A settled plan with what it was made for. */
export type HeldPlan = {
  readonly rawJson: string;
  readonly goal: CogBoardGoal;
  readonly settled: SettledPlan;
};

export type PlanKeeper = {
  /** The last one that settled. */
  readonly held: () => HeldPlan | null;
  /** The plan of a Save for a goal, made unless it is there already or on its
   *  way. When another is asked for before it is there, it is given up and may
   *  never be answered. */
  readonly work: (rawJson: string, goal: CogBoardGoal) => Promise<HeldPlan>;
};

export const createPlanKeeper = (start: () => BoardPlanner): PlanKeeper => {
  let planner: BoardPlanner | null = null;
  let held: HeldPlan | null = null;
  let save: string | null = null;
  /** Of that Save. */
  const plans = new Map<CogBoardGoal, Promise<HeldPlan>>();
  let working: CogBoardGoal | null = null;

  const stop = (): void => {
    planner?.dispose();
    planner = null;
    if (working !== null) {
      plans.delete(working);
      working = null;
    }
  };

  const settle = async (
    rawJson: string,
    goal: CogBoardGoal
  ): Promise<SettledPlan> => {
    try {
      planner ??= start();
      return { kind: "ready", plan: await planner.ask({ rawJson, goal }) };
    } catch (error) {
      if (error instanceof WorkerUnavailableError) {
        return { kind: "unavailable" };
      }
      console.error("Failed to plan the Cog board:", error);
      return { kind: "failed" };
    }
  };

  return {
    held: () => held,
    work: (rawJson, goal) => {
      if (working !== null && (save !== rawJson || working !== goal)) {
        stop();
      }
      if (save !== rawJson) {
        plans.clear();
        save = rawJson;
      }
      const there = plans.get(goal);
      if (there) {
        return there;
      }
      working = goal;
      const coming: Promise<HeldPlan> = settle(rawJson, goal).then(
        (settled) => {
          const mine: HeldPlan = { rawJson, goal, settled };
          // Another may have been asked for while this one settled.
          if (plans.get(goal) !== coming) {
            return mine;
          }
          held = mine;
          if (settled.kind === "unavailable") {
            // The next one asked for tries a new worker.
            stop();
          }
          working = null;
          return mine;
        }
      );
      plans.set(goal, coming);
      return coming;
    },
  };
};
