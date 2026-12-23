// What is due by the rules Research Auto goes by (#419), for the Save and the
// plan on the page. It plans nothing, so the render may ask it.
import {
  type DuePlan,
  decideDue,
  KNOWN_REACH,
  type Verdicts,
} from "@/shared/research/due";
import type { ResearchGlance } from "./glance";
import type { LensPlanState } from "./use-lens-plan";

const planOf = (plan: LensPlanState): DuePlan =>
  plan.kind === "ready"
    ? plan.answer
    : plan.kind === "planning"
      ? "pending"
      : "failed";

export const dueNow = (
  { saved, savedAt, shapePlaces, rollsLeft, secondsToReset }: ResearchGlance,
  plan: LensPlanState
): Verdicts =>
  decideDue({
    save: {
      saved,
      shapes: shapePlaces,
      rollsLeft,
      secondsToReset,
      // Which maps the character has opened is not read yet (#408).
      reach: KNOWN_REACH,
    },
    plan: planOf(plan),
    // No Run leaves anything yet (#420), and without that the time plays no
    // part.
    lastRuns: null,
    now: savedAt ?? 0,
  });
