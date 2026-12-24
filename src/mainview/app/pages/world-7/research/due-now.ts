// What is due by the rules Research Auto goes by (#419), for the Save and the
// plan on the page. It plans nothing, so the render may ask it.
import {
  type DuePlan,
  type DueSave,
  decideDue,
  type Verdicts,
} from "@/shared/research/due";
import { type AutoView, isLayoutStopped } from "./auto-view";
import type { ResearchGlance } from "./glance";
import type { TripNow } from "./trip-now";
import type { LensPlanState } from "./use-lens-plan";

const planOf = (plan: LensPlanState): DuePlan =>
  plan.kind === "ready"
    ? plan.answer
    : plan.kind === "planning"
      ? "pending"
      : "failed";

/** The account with what the last trips found and the Save lacks. */
const withFound = (
  saved: DueSave["saved"],
  found: readonly number[]
): DueSave["saved"] =>
  saved === null || found.length === 0
    ? saved
    : {
        ...saved,
        account: {
          ...saved.account,
          observations: saved.account.observations.map((one, observation) =>
            found.includes(observation) ? { ...one, found: true } : one
          ),
        },
      };

export const dueNow = (
  { saved, shapePlaces, secondsToReset, reach }: ResearchGlance,
  plan: LensPlanState,
  trip: TripNow,
  auto: AutoView,
  /** By our clock. */
  now: number
): Verdicts => {
  // Started again, Research Auto plans anew: what it left counts while it is on.
  const left =
    auto.isOn && auto.state?.lastRuns?.character === saved?.character
      ? auto.state?.lastRuns
      : null;
  return decideDue({
    save: {
      saved: withFound(saved, trip.found),
      shapes: shapePlaces,
      rollsLeft: trip.rollsLeft,
      secondsToReset,
      reach,
      hiddenPoints:
        auto.hidden?.character === saved?.character
          ? (auto.hidden?.points ?? null)
          : null,
    },
    plan: planOf(plan),
    switches: auto.switches,
    isFormulaOff: isLayoutStopped(auto),
    lastRuns: saved && {
      character: saved.character,
      plan: left?.plan ?? null,
      outOfView: trip.missing.flatMap(({ observation, notOnTrip }) =>
        notOnTrip === "not-seen" ? [{ observation, until: Infinity }] : []
      ),
      settled: left?.settled ?? {},
    },
    now,
  });
};
