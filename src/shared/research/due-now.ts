/**
 * What the Research rules decide by, put together from a Save and from what the
 * app knows beside it (#419, #674): one way for the Research page and the Due
 * list. Pure and cheap, but for `savedResearch`, which reads a parsed Save.
 */
import type { GridShape, ResearchData } from "@/types/research";
import type {
  ResearchAdditive,
  ResearchAutoState,
  ResearchHiddenPoints,
  ResearchRate,
  ResearchTripState,
} from "@/types/scripts";
import type { Whereabouts } from "@/types/whereabouts";
import { newestCount } from "../save-lag";
import { outsideOf } from "./additive-part";
import {
  type DuePlan,
  decideDue,
  type Reach,
  type ResearchSwitches,
  type Verdicts,
} from "./due";
import type { PlanJobInput } from "./plan";
import { owned, type SavedAccount } from "./rules";
import { savedAccountOf } from "./saved-account";
import { SQUARES } from "./tables";
import { reachOf } from "./trip";

export type SavedResearch = {
  /** null when the active character's Research level is not known. */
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
  /** Observations whose sparkles did not come into view today. */
  notSeen: readonly number[];
  /** Found since the Save was written. */
  found: readonly number[];
};

/** `now` is null when the Save's age is not known. */
export const seenNow = (
  { rollsLeft, receivedAt }: Pick<SavedResearch, "rollsLeft" | "receivedAt">,
  trip: ResearchTripState | null,
  now: number | null
): SeenNow => {
  const isToday = ({ until }: { until: number }) => now === null || now < until;
  const { rolls = null, notSeen = [], found = [] } = trip ?? {};
  return {
    rollsLeft: newestCount(rolls !== null && isToday(rolls) ? rolls : null, {
      left: rollsLeft,
      at: receivedAt,
    }),
    notSeen: notSeen.filter(isToday).map(({ observation }) => observation),
    found,
  };
};

/** Research Auto, as far as it bears on what is due. */
export type AutoNow = {
  switches: ResearchSwitches;
  /** Whether it is in the Queue. */
  isOn: boolean;
  state: ResearchAutoState | null;
  hidden: ResearchHiddenPoints | null;
};

/** Whether it leaves the layout alone until it is started again. */
export const isLayoutStopped = ({
  isOn,
  state,
}: Pick<AutoNow, "isOn" | "state">): boolean =>
  isOn && state?.formulaOff != null;

/** The jobs whose pieces no plan may count on moving. */
export const leftToPlayer = (
  auto: Pick<AutoNow, "isOn" | "state" | "switches">
): { lenses: boolean; shapes: boolean } => {
  const isStopped = isLayoutStopped(auto);
  return {
    lenses: isStopped || !auto.switches.lenses,
    shapes: isStopped || !auto.switches.shapes,
  };
};

const hiddenPointsOf = (
  hidden: ResearchHiddenPoints | null,
  saved: SavedAccount | null
): number | null =>
  hidden !== null && hidden.character === saved?.character
    ? hidden.points
    : null;

/** What a plan is asked with; null when the Research level is not known.
 *  Without a rate read on the screen or given by two Saves, it plans with the
 *  multiplier the account is assumed to have. */
export const planAskOf = (
  { saved, shapePlaces }: Pick<SavedResearch, "saved" | "shapePlaces">,
  auto: AutoNow,
  {
    rate,
    additive,
  }: { rate: ResearchRate | null; additive: ResearchAdditive | null }
): PlanJobInput | null => {
  if (saved === null) {
    return null;
  }
  const ofCharacter = <T extends { character: number }>(one: T | null) =>
    one?.character === saved.character ? one : null;
  const { outside, measured } = outsideOf(
    saved.account,
    ofCharacter(rate)?.multiplier ?? null,
    ofCharacter(additive)
  );
  return {
    account: saved.account,
    multiplier: outside,
    additiveMeasured: measured,
    shapes: shapePlaces,
    leftToPlayer: leftToPlayer(auto),
    hiddenPoints: hiddenPointsOf(auto.hidden, saved),
  };
};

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

/** What is due now, by our clock. */
export const researchDueNow = (
  {
    saved,
    shapePlaces,
    secondsToReset,
    reach,
  }: Pick<
    SavedResearch,
    "saved" | "shapePlaces" | "secondsToReset" | "reach"
  >,
  plan: DuePlan,
  { rollsLeft, notSeen, found }: SeenNow,
  auto: AutoNow,
  now: number
): Verdicts => {
  // Started again, Research Auto plans anew: what it left counts while it is on.
  const left =
    auto.isOn && auto.state?.lastRuns?.character === saved?.character
      ? auto.state?.lastRuns
      : null;
  return decideDue({
    save: {
      saved: withFound(saved, found),
      shapes: shapePlaces,
      rollsLeft,
      secondsToReset,
      reach,
      hiddenPoints: hiddenPointsOf(auto.hidden, saved),
    },
    plan,
    switches: auto.switches,
    isFormulaOff: isLayoutStopped(auto),
    lastRuns: saved && {
      character: saved.character,
      plan: left?.plan ?? null,
      outOfView: notSeen.map((observation) => ({
        observation,
        until: Infinity,
      })),
      settled: left?.settled ?? {},
    },
    now,
  });
};
