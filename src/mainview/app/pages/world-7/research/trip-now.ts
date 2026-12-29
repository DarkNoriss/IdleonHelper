// What an Observation trip would do now: the glance at the Save, with what the
// last trips saw in the game since.
import { type SeenNow, seenNow } from "@/shared/research/due-now";
import { type NoTrip, noTripReason } from "@/shared/research/trip";
import type { ResearchTripState } from "@/types/scripts";
import type { MissingObservation, ResearchGlance } from "./glance";

export type TripNow = SeenNow & {
  missing: MissingObservation[];
  noTrip: NoTrip | null;
};

/** `now` is null when the Save's age is not known; `isKept` as for
 *  `seenNow`. */
export const tripNow = (
  glance: ResearchGlance,
  seen: ResearchTripState | null,
  now: number | null,
  isKept = false
): TripNow => {
  const today = seenNow(glance, seen, now, isKept);
  const { rollsLeft, notSeen, found } = today;
  const hidden = new Set(notSeen);
  const missing = glance.missing
    .filter(({ observation }) => !found.includes(observation))
    .map((one) =>
      one.notOnTrip === null && hidden.has(one.observation)
        ? { ...one, notOnTrip: "not-seen" as const }
        : one
    );
  return {
    ...today,
    missing,
    noTrip: noTripReason(glance.character, missing, rollsLeft),
  };
};
