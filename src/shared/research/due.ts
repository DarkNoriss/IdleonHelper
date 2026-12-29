/**
 * What there is to do in Research now, and why, or why not (#419, #786): one
 * decision on the Save and the plan, for every row of the page. Pure and cheap:
 * it plans nothing, and it holds nothing of an earlier Run but what the last
 * trips saw.
 */
import type { GridShape } from "@/types/research";
import { pointsToSpend } from "./buy-plan";
import {
  openObservations,
  type ResearchAccount,
  type SavedAccount,
} from "./rules";
import { OBSERVATIONS } from "./tables";

/** The jobs of the Research page, in its order. */
export type ResearchJob = "observations" | "buy" | "lenses" | "shapes";

/** Whether an Observation trip can go for an Observation, by Observation
 *  (`reachOf` in trip.ts). One left out is not known. */
export type Reach = ReadonlyMap<number, boolean>;

/** What the Save says that the decision needs. */
export type DueSave = {
  /** null when the active character or the Research level is not known. */
  saved: SavedAccount | null;
  /** Where the Grid shapes lie that the account owns. */
  shapes: readonly GridShape[];
  rollsLeft: number | null;
  /** It was kept from before, so it does not tell the rolls left today. */
  isKept?: boolean | undefined;
  reach: Reach;
  /** Observations a trip today could not get to, see or roll for. */
  notSeen?: readonly number[];
  /** The Research Points that missing bonuses give, as the screen last showed
   *  them; null before it did. */
  hiddenPoints?: number | null;
};

/** What the decision needs of a plan for that Save. */
export type DuePlan =
  | {
      lenses: { readonly moves: number };
      shapes: { readonly moves: readonly unknown[] };
      buys: {
        readonly buys: readonly unknown[];
        /** Squares left that do nothing yet. */
        readonly passedOver: readonly unknown[];
      };
    }
  | "pending"
  | "failed";

export type DueReason =
  | { kind: "trip"; rolls: number; observations: number[] }
  | { kind: "buys"; count: number }
  /** Bonuses counted as 0 hide the Research Points: it takes one look at the
   *  Research screen. */
  | { kind: "pointsOnScreen" }
  /** The Save holds no Lens before the Research screen was opened, so no plan
   *  can place the first one: it takes the visit. */
  | { kind: "firstLens" }
  | { kind: "moves"; moves: number };

export type NotDueReason =
  | {
      kind:
        | "levelZero"
        | "allFound"
        | "noRoll"
        /** The game sells no square before the first Lens lies. */
        | "noLensPlaced"
        | "noPoint"
        /** Every square left does nothing yet. */
        | "idleSquares"
        | "allBought"
        | "nothingFound"
        | "noShape"
        | "noMove";
    }
  | { kind: "noWay" | "outOfView"; observations: number[] };

export type UnknownReason =
  | {
      kind:
        | "levelUnknown"
        | "rollsUnknown"
        /** The Save was kept from before: it can be from before the reset. */
        | "keptSave"
        | "planning"
        | "noPlan";
    }
  | { kind: "wayUnknown"; rolls: number; observations: number[] };

/** `due` is null when it cannot be told. */
export type Verdict =
  | { due: true; why: DueReason }
  | { due: false; why: NotDueReason }
  | { due: null; why: UnknownReason };

export type Verdicts = Record<ResearchJob, Verdict>;

const due = (why: DueReason): Verdict => ({ due: true, why });
const notDue = (why: NotDueReason): Verdict => ({ due: false, why });
const unknown = (why: UnknownReason): Verdict => ({ due: null, why });

/** Open and not found, the lowest roll first. */
const missingOf = (account: ResearchAccount): number[] =>
  OBSERVATIONS.slice(0, openObservations(account))
    .map(({ roll }, observation) => ({ roll, observation }))
    .filter(({ observation }) => !account.observations[observation]?.found)
    .sort((a, b) => a.roll - b.roll)
    .map(({ observation }) => observation);

/** Whether the first Lens was placed. The game's own mark for it
 *  (`OptLacc[512]`) is not read yet: a Lens on an Observation, or a square
 *  bought, shows it. One taken off again before any buy does not. */
export const wasLensPlaced = ({ lenses, squares }: ResearchAccount): boolean =>
  lenses.some(({ observation }) => observation !== null) ||
  squares.some(({ level }) => level > 0);

export type DueInput = {
  save: DueSave;
  plan: DuePlan;
};

/** The input with the account at hand. */
type Known = DueInput & { account: ResearchAccount };

const withoutPlan = (plan: Extract<DuePlan, string>): Verdict =>
  unknown({ kind: plan === "pending" ? "planning" : "noPlan" });

const tripDue = ({ account, save }: Known): Verdict => {
  const { rollsLeft: rolls, reach, notSeen = [], isKept } = save;
  const missing = missingOf(account);
  if (missing.length === 0) {
    return notDue({ kind: "allFound" });
  }
  if (rolls === null) {
    return unknown({ kind: isKept ? "keptSave" : "rollsUnknown" });
  }
  if (rolls < 1) {
    return notDue({ kind: "noRoll" });
  }
  const notOut = missing.filter((o) => reach.get(o) !== false);
  if (notOut.length === 0) {
    return notDue({ kind: "noWay", observations: missing });
  }
  const open = notOut.filter((o) => !notSeen.includes(o));
  if (open.length === 0) {
    return notDue({ kind: "outOfView", observations: notOut });
  }
  const reachable = open.filter((o) => reach.get(o));
  return reachable.length > 0
    ? due({ kind: "trip", rolls, observations: reachable })
    : unknown({ kind: "wayUnknown", rolls, observations: open });
};

const buyDue = ({ account, save, plan }: Known): Verdict => {
  if (!wasLensPlaced(account)) {
    return notDue({ kind: "noLensPlaced" });
  }
  const points = pointsToSpend(account, save.hiddenPoints);
  if (points === 0) {
    return notDue({ kind: "noPoint" });
  }
  if (points === null) {
    return due({ kind: "pointsOnScreen" });
  }
  if (typeof plan === "string") {
    return withoutPlan(plan);
  }
  const { buys, passedOver } = plan.buys;
  if (buys.length > 0) {
    return due({ kind: "buys", count: buys.length });
  }
  return notDue({ kind: passedOver.length > 0 ? "idleSquares" : "allBought" });
};

const layoutDue = (
  job: "lenses" | "shapes",
  { account, save, plan }: Known
): Verdict => {
  if (job === "shapes" && save.shapes.length === 0) {
    return notDue({ kind: "noShape" });
  }
  const open = openObservations(account);
  if (!account.observations.some(({ found }, o) => found && o < open)) {
    return notDue({ kind: "nothingFound" });
  }
  if (job === "lenses" && account.lenses.length === 0) {
    return due({ kind: "firstLens" });
  }
  if (typeof plan === "string") {
    return withoutPlan(plan);
  }
  const moves = job === "lenses" ? plan.lenses.moves : plan.shapes.moves.length;
  return moves === 0
    ? notDue({ kind: "noMove" })
    : due({ kind: "moves", moves });
};

const everyJob = (verdict: Verdict): Verdicts => ({
  observations: verdict,
  buy: verdict,
  lenses: verdict,
  shapes: verdict,
});

/** Which jobs have something to do now, each with its reason. */
export const decideDue = (input: DueInput): Verdicts => {
  const { save } = input;
  if (save.saved === null) {
    return everyJob(unknown({ kind: "levelUnknown" }));
  }
  const { account } = save.saved;
  if (account.level < 1) {
    return everyJob(notDue({ kind: "levelZero" }));
  }
  const known = { ...input, account };
  return {
    observations: tripDue(known),
    buy: buyDue(known),
    lenses: layoutDue("lenses", known),
    shapes: layoutDue("shapes", known),
  };
};
