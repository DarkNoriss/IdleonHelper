/**
 * What the Research rules decide by, put together from a Save and from what the
 * app knows beside it (#419): one way for the Research page and the main
 * process. Pure and cheap, but for `savedResearch`, which reads a parsed Save.
 */
import type { GridShape, ResearchData } from "@/types/research";
import type { ResearchHiddenPoints, ResearchTripState } from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import { newestCount } from "../save-lag";
import { type DuePlan, decideDue, type Reach, type Verdicts } from "./due";
import type { PlanJobInput } from "./plan";
import { owned, type SavedAccount } from "./rules";
import { savedAccountOf } from "./saved-account";
import { SQUARES } from "./tables";
import { reachOf } from "./trip";

export type SavedResearch = {
  /** null when the active character or the Research level is not known. */
  saved: SavedAccount | null;
  /** How many Grid shapes the account owns. */
  shapesOwned: number;
  /** Where those lie. */
  shapePlaces: GridShape[];
  rollsLeft: number | null;
  secondsToReset: number | null;
  reach: Reach;
  /** When the app got the Save, by our clock. */
  receivedAt: number | null;
};

export const savedResearch = (
  research: ResearchData,
  whereabouts: Whereabouts | null,
  receivedAt: number | null
): SavedResearch => {
  const saved = savedAccountOf(research);
  const shapesOwned = Math.max(
    saved === null ? 0 : owned(saved.account).value.shapes,
    ...[...SQUARES.keys()].map(
      (index) => (research.squares[index]?.shape ?? -1) + 1
    )
  );
  return {
    saved,
    shapesOwned,
    shapePlaces: research.shapes.slice(0, shapesOwned),
    rollsLeft: research.rollsLeft,
    secondsToReset: research.secondsToReset,
    reach: reachOf(research, whereabouts),
    receivedAt,
  };
};

/** What the last trips saw that still counts. */
export type SeenNow = {
  rollsLeft: number | null;
  /** Observations a trip today could not get to, see or roll for. */
  notSeen: readonly number[];
  /** Found since the Save was written. */
  found: readonly number[];
  /** The Save is one kept from before, so it says nothing of today. */
  isKept?: boolean;
};

/** `now` is null when the Save's age is not known. `isKept`: the Save is not
 *  the server's but one the app kept, which can be from before the daily reset;
 *  its rolls are then not known. Which maps a trip can go to
 *  is the character's own, so what one did not see says nothing of another; the
 *  rolls and the finds are the account's. */
export const seenNow = (
  {
    saved,
    rollsLeft,
    receivedAt,
  }: Pick<SavedResearch, "saved" | "rollsLeft" | "receivedAt">,
  trip: ResearchTripState | null,
  now: number | null,
  isKept = false
): SeenNow => {
  const isToday = ({ until }: { until: number }) => now === null || now < until;
  const { rolls = null, notSeen = [], found = [] } = trip ?? {};
  const isOfAnother = ({ character }: { character: number | null }) =>
    character !== null && saved !== null && character !== saved.character;
  return {
    rollsLeft: newestCount(rolls !== null && isToday(rolls) ? rolls : null, {
      left: isKept ? null : rollsLeft,
      at: receivedAt,
    }),
    notSeen: notSeen
      .filter((one) => !isOfAnother(one) && isToday(one))
      .map(({ observation }) => observation),
    found,
    isKept,
  };
};

const hiddenPointsOf = (
  hidden: ResearchHiddenPoints | null,
  saved: SavedAccount | null
): number | null =>
  hidden !== null && hidden.character === saved?.character
    ? hidden.points
    : null;

/** What a plan is asked with; null when the Research level is not known. */
export const planAskOf = (
  { saved, shapePlaces }: Pick<SavedResearch, "saved" | "shapePlaces">,
  hidden: ResearchHiddenPoints | null
): PlanJobInput | null =>
  saved === null
    ? null
    : {
        account: saved.account,
        shapes: shapePlaces,
        hiddenPoints: hiddenPointsOf(hidden, saved),
      };

/** All that a plan goes by, as one text: two asks with the same key have the
 *  same plan (#660). Well under 1 ms, so any thread may ask. */
export const planKeyOf = (ask: PlanJobInput): string => JSON.stringify(ask);

/** The account with what the last trips found and the Save lacks. */
const withFound = (
  saved: SavedAccount | null,
  found: readonly number[]
): SavedAccount | null =>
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

/** What there is to do now. */
export const researchDueNow = (
  {
    saved,
    shapePlaces,
    reach,
  }: Pick<SavedResearch, "saved" | "shapePlaces" | "reach">,
  plan: DuePlan,
  { rollsLeft, notSeen, found, isKept }: SeenNow,
  hidden: ResearchHiddenPoints | null
): Verdicts =>
  decideDue({
    save: {
      saved: withFound(saved, found),
      shapes: shapePlaces,
      rollsLeft,
      reach,
      notSeen,
      isKept,
      hiddenPoints: hiddenPointsOf(hidden, saved),
    },
    plan,
  });
