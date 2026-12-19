// The Advisor's plan, kept off the render (#205): the page paints at once and
// the plan lands when the planner thread answers.
import { useEffect, useState } from "react";
import type { CycleHistory } from "@/shared/sushi/knowledge-rate";
import { type NextSteps, seenByRun } from "@/shared/sushi/next-steps";
import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { createPlanner, type Planner } from "./plan-off-thread";
import { receivedAtOf } from "./received-at";

/** A plan with the inputs it was made for (null plan: planning them failed). */
type Planned = {
  readonly station: SushiStationData;
  readonly settings: SushiSettings;
  readonly cycles: CycleHistory | undefined;
  readonly plan: NextSteps | null;
};

let planner: Planner | null = null;

/** The last plan made, so coming back to the page shows it while it replans. */
let last: Planned | null = null;

export type PlanState = {
  /** The latest plan; while `planning`, the one before (null on the first). */
  readonly plan: NextSteps | null;
  readonly planning: boolean;
};

export const useNextSteps = (
  station: SushiStationData | null,
  settings: SushiSettings,
  cycles: CycleHistory | undefined
): PlanState => {
  const [planned, setPlanned] = useState<Planned | null>(() =>
    last !== null && last.station === station ? last : null
  );

  useEffect(() => {
    if (station === null) {
      return;
    }
    let live = true;
    planner ??= createPlanner();
    // The best Combo and the fuel bar as the last Auto Cycle saw them (#264).
    const seen = seenByRun(station, cycles, receivedAtOf(station));
    void planner
      .plan({
        station,
        settings,
        cycles,
        bestCombo: seen.bestCombo,
        cookTierOnBar: seen.cookTierOnBar,
      })
      .then(
        (plan) => {
          last = { station, settings, cycles, plan };
          if (live) {
            setPlanned(last);
          }
          return plan;
        },
        (error: unknown) => {
          console.error("Failed to plan Auto's next steps:", error);
          if (live) {
            setPlanned((p) => ({
              station,
              settings,
              cycles,
              plan: p?.plan ?? null,
            }));
          }
        }
      );
    return () => {
      live = false;
    };
  }, [station, settings, cycles]);

  if (station === null) {
    return { plan: null, planning: false };
  }
  return {
    plan: planned?.plan ?? null,
    planning:
      planned === null ||
      planned.station !== station ||
      planned.settings !== settings ||
      planned.cycles !== cycles,
  };
};
