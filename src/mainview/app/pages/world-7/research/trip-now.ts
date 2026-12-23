// What an Observation trip would do now: the glance at the Save, with what the
// last trips saw in the game since.
import { type NoTrip, noTripReason } from "@/shared/research/trip";
import type { ResearchTripState } from "@/types/scripts";
import type { MissingObservation, ResearchGlance } from "./glance";

export type TripNow = {
  rollsLeft: number | null;
  missing: MissingObservation[];
  noTrip: NoTrip | null;
};

/** `now` is null when the Save's age is not known. */
export const tripNow = (
  glance: ResearchGlance,
  seen: ResearchTripState | null,
  now: number | null
): TripNow => {
  const isToday = ({ until }: { until: number }) => now === null || now < until;
  const { rolls = null, notSeen = [], found = [] } = seen ?? {};
  // A Save written since then knows the rolls itself.
  const isNewer =
    rolls !== null &&
    isToday(rolls) &&
    (glance.savedAt === null || glance.savedAt < rolls.seenAt);
  const rollsLeft = isNewer ? rolls.left : glance.rollsLeft;
  const hidden = new Set(
    notSeen.filter(isToday).map(({ observation }) => observation)
  );
  const missing = glance.missing
    .filter(({ observation }) => !found.includes(observation))
    .map((one) =>
      one.notOnTrip === null && hidden.has(one.observation)
        ? { ...one, notOnTrip: "not-seen" as const }
        : one
    );
  return {
    rollsLeft,
    missing,
    noTrip: noTripReason(glance.character, missing, rollsLeft),
  };
};
