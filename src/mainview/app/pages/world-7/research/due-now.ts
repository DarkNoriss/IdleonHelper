// What is due by the rules Research Auto goes by (#419), for the Save and the
// plan on the page. It plans nothing, so the render may ask it.
import type { DuePlan, Verdicts } from "@/shared/research/due";
import { researchDueNow } from "@/shared/research/due-now";
import type { AutoView } from "./auto-view";
import type { ResearchGlance } from "./glance";
import type { TripNow } from "./trip-now";
import type { LensPlanState } from "./use-lens-plan";

const planOf = (plan: LensPlanState): DuePlan =>
  plan.kind === "ready"
    ? plan.answer
    : plan.kind === "planning"
      ? "pending"
      : "failed";

export const dueNow = (
  glance: ResearchGlance,
  plan: LensPlanState,
  { rollsLeft, missing, found }: TripNow,
  auto: AutoView,
  /** By our clock. */
  now: number
): Verdicts =>
  researchDueNow(
    glance,
    planOf(plan),
    {
      rollsLeft,
      found,
      notSeen: missing.flatMap(({ observation, notOnTrip }) =>
        notOnTrip === "not-seen" ? [observation] : []
      ),
    },
    auto,
    now
  );
