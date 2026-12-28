/**
 * What is due in Research now, and why, or why not (#419, #372): one decision
 * on the Save, the plan and what the last Runs left, for Research Auto and the
 * page alike. Pure and cheap: it plans nothing. Times are in ms.
 */
import type { GridShape } from "@/types/research";
import { CLOUD_WRITE_INTERVAL_MS } from "../save-lag";
import { pointsToSpend } from "./buy-plan";
import {
  openObservations,
  owned,
  type ResearchAccount,
  type SavedAccount,
} from "./rules";
import { OBSERVATIONS } from "./tables";

const MINUTE_MS = 60_000;
/** How long a plan holds, when nothing new comes. */
const PLAN_HOLDS_MS = 24 * 60 * MINUTE_MS;
/** A look takes no input, so one an hour finds a new level or point soon. */
const LONGEST_WAIT_MS = 60 * MINUTE_MS;
const SHORTEST_WAIT_MS = MINUTE_MS;
/** While a Lens is owned that the Save does not hold yet. */
const LENS_WAIT_MS = 5 * MINUTE_MS;

/** Research Auto's jobs, in the order it plays them. */
export type ResearchJob = "observations" | "buy" | "lenses" | "shapes";

/** Which jobs Research Auto does; the others are the player's. */
export type ResearchSwitches = Readonly<Record<ResearchJob, boolean>>;

/** Every job on, as a new player gets them. */
export const ALL_JOBS: ResearchSwitches = {
  observations: true,
  buy: true,
  lenses: true,
  shapes: true,
};

/** Whether an Observation trip can go for an Observation, by Observation
 *  (`reachOf` in trip.ts). One left out is not known. */
export type Reach = ReadonlyMap<number, boolean>;

/** What the Save says that the decision needs. */
export type DueSave = {
  /** null when the active character's Research level is not known. */
  saved: SavedAccount | null;
  /** Where the Grid shapes lie that the account owns. */
  shapes: readonly GridShape[];
  rollsLeft: number | null;
  /** Seconds of the game's clock to the daily reset. */
  secondsToReset: number | null;
  reach: Reach;
  /** The Research Points that missing bonuses give, as the screen last showed
   *  them; null before it did. */
  hiddenPoints?: number | null;
};

/** What the decision needs of a plan for that Save. */
export type DuePlan =
  | {
      invest: { readonly moves: number };
      shapes: { readonly moves: readonly unknown[] };
      buys: {
        readonly buys: readonly unknown[];
        /** Squares left that do nothing yet. */
        readonly passedOver: readonly unknown[];
      };
    }
  | "pending"
  | "failed";

/** What a plan was made for; more of any of it is worth a new one. */
export type LayoutBasis = {
  level: number;
  /** The level of every Grid square. */
  squares: number[];
  lenses: number;
  /** Lenses that lie on no Observation. */
  loose: number;
  shapes: number;
  found: boolean[];
};

/** A job that ran and had nothing to do, or that the screen contradicted. */
export type Settled = {
  found: "nothing" | "contradicted";
  /** The next daily plan, by our clock. */
  until: number;
  /** What the Save said of all that the job depends on. */
  on: string;
  /** For a trip: when new rolls come, by the game's clock. */
  reset: number | null;
};

/** What the last Runs left. */
export type LastRuns = {
  /** The character they were played on; for another one nothing of it counts. */
  character: number;
  /** The last daily plan: carried out, given up, or without a move. */
  plan: { at: number; basis: LayoutBasis } | null;
  /** Observations whose sparkles could not be brought into view. `until` is
   *  the next reset, by the game's clock. */
  outOfView: readonly { observation: number; until: number }[];
  settled: Readonly<Partial<Record<ResearchJob, Settled>>>;
};

/** What is new since the last plan. */
export type News =
  | "level"
  | "square"
  | "lens"
  | "looseLens"
  | "shape"
  | "observation";

export type DueReason =
  | { kind: "trip"; rolls: number; observations: number[] }
  | { kind: "buys"; count: number }
  /** Bonuses counted as 0 hide the Research Points: it takes one look at the
   *  Research screen. */
  | { kind: "pointsOnScreen" }
  /** The Save holds no Lens before the Research screen was opened, so no plan
   *  can place the first one: it takes the visit. */
  | { kind: "firstLens" }
  | {
      kind: "moves";
      moves: number;
      /** Why it was planned anew: no plan before, 24 hours, or what is new. */
      since: "first" | "day" | News[];
    };

export type NotDueReason =
  | {
      kind:
        /** The player's: its switch is off. */
        | "off"
        /** The screen was too far off the formula to plan by it. */
        | "formulaOff"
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
  | { kind: "noWay" | "outOfView"; observations: number[] }
  | { kind: "planned"; at: number; until: number }
  | { kind: "settled"; found: Settled["found"]; until: number };

export type UnknownReason =
  | {
      kind: "levelUnknown" | "rollsUnknown" | "planning" | "noPlan";
    }
  | { kind: "wayUnknown"; rolls: number; observations: number[] };

/** `due` is null when it cannot be told; Research Auto then leaves the job. */
export type Verdict =
  | { due: true; why: DueReason }
  | { due: false; why: NotDueReason }
  | { due: null; why: UnknownReason };

export type Verdicts = Record<ResearchJob, Verdict>;

const due = (why: DueReason): Verdict => ({ due: true, why });
const notDue = (why: NotDueReason): Verdict => ({ due: false, why });
const unknown = (why: UnknownReason): Verdict => ({ due: null, why });

// ── What the Save says ──────────────────────────────────────────────────────

/** The game's clock at the Save. */
const savedAt = ({ saved }: DueSave): number | null =>
  saved === null || saved.clock === null ? null : saved.clock * 1000;

/** The daily reset, by the game's clock. */
const resetAt = (save: DueSave): number | null => {
  const at = savedAt(save);
  return at === null || save.secondsToReset === null
    ? null
    : at + save.secondsToReset * 1000;
};

/** Whether the Save is from after a reset. Its rolls are the old ones until
 *  then, however late it is by our clock. */
const isAfter = (save: DueSave, reset: number, now: number): boolean =>
  (savedAt(save) ?? now) >= reset;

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

export const layoutBasis = ({
  saved,
  shapes,
}: Pick<DueSave, "saved" | "shapes">): LayoutBasis | null =>
  saved && {
    level: saved.account.level,
    squares: saved.account.squares.map(({ level }) => level),
    lenses: saved.account.lenses.length,
    loose: saved.account.lenses.filter(
      ({ kind, observation }) => kind !== null && observation === null
    ).length,
    shapes: shapes.length,
    found: saved.account.observations.map(({ found }) => found),
  };

/** Only more counts: a Save may be older than the plan. */
const newsSince = (before: LayoutBasis, now: LayoutBasis): News[] => {
  const news: Record<News, boolean> = {
    level: now.level > before.level,
    square: now.squares.some((level, i) => level > (before.squares[i] ?? 0)),
    lens: now.lenses > before.lenses,
    // A new Lens comes loose, and is news itself.
    looseLens:
      now.loose - before.loose > Math.max(0, now.lenses - before.lenses),
    shape: now.shapes > before.shapes,
    observation: now.found.some((found, i) => found && !before.found[i]),
  };
  return (Object.keys(news) as News[]).filter((part) => news[part]);
};

// ── Jobs that ran for nothing ───────────────────────────────────────────────

/** All that a job depends on, to see a change of it. Insight is left out: it
 *  grows all the time. */
const dependsOn = (job: ResearchJob, save: DueSave): string => {
  const account = save.saved?.account;
  if (!account) {
    return "";
  }
  const { level, squares, lenses, observations, conditions } = account;
  const levels = squares.map((square) => square.level);
  if (job === "observations") {
    const missing = missingOf(account);
    const reach = missing.map((o) => [o, save.reach.get(o) ?? null]);
    return JSON.stringify([level, save.rollsLeft, reach]);
  }
  if (job === "buy") {
    return JSON.stringify([
      level,
      levels,
      pointsToSpend(account, save.hiddenPoints),
      conditions,
      wasLensPlaced(account),
    ]);
  }
  return JSON.stringify([
    level,
    levels,
    squares.map(({ shape }) => shape),
    lenses.map(({ kind, observation }) => `${kind} ${observation}`).sort(),
    save.shapes,
    observations.map(({ found }) => found),
  ]);
};

/**
 * For a Run to leave: the job had nothing to do, or the screen contradicted
 * it, so it waits for a change of the Save. `save` must hold what the Run
 * itself did (rolls used, squares bought, Lenses moved); else the next Save
 * shows that as a change, and the job is due again at once.
 */
export const settle = (
  job: ResearchJob,
  {
    found,
    save,
    plan,
    now,
  }: {
    found: Settled["found"];
    save: DueSave;
    plan: LastRuns["plan"];
    now: number;
  }
): Settled => {
  const planEnds = plan === null ? now : plan.at + PLAN_HOLDS_MS;
  return {
    found,
    until: planEnds > now ? planEnds : now + PLAN_HOLDS_MS,
    on: dependsOn(job, save),
    reset: job === "observations" ? resetAt(save) : null,
  };
};

/** Why a job that ran for nothing is not due yet; null when it may be. */
const settledReason = (
  job: ResearchJob,
  save: DueSave,
  lastRuns: LastRuns | null,
  now: number
): NotDueReason | null => {
  const settled = lastRuns?.settled[job];
  return !settled ||
    now >= settled.until ||
    (settled.reset !== null && isAfter(save, settled.reset, now)) ||
    settled.on !== dependsOn(job, save)
    ? null
    : { kind: "settled", found: settled.found, until: settled.until };
};

// ── The jobs ────────────────────────────────────────────────────────────────

export type DueInput = {
  save: DueSave;
  plan: DuePlan;
  /** null before the first Run. */
  lastRuns: LastRuns | null;
  now: number;
  /** All on when left out. */
  switches?: ResearchSwitches;
  /** Whether the layout is left alone, since the formula is off. */
  isFormulaOff?: boolean;
};

/** The input with the account at hand. */
type Known = DueInput & { account: ResearchAccount };

const withoutPlan = (plan: Extract<DuePlan, string>): Verdict =>
  unknown({ kind: plan === "pending" ? "planning" : "noPlan" });

const tripDue = ({ account, save, lastRuns, now }: Known): Verdict => {
  const { rollsLeft: rolls, reach } = save;
  const missing = missingOf(account);
  if (missing.length === 0) {
    return notDue({ kind: "allFound" });
  }
  if (rolls === null) {
    return unknown({ kind: "rollsUnknown" });
  }
  if (rolls < 1) {
    return notDue({ kind: "noRoll" });
  }
  const notOut = missing.filter((o) => reach.get(o) !== false);
  if (notOut.length === 0) {
    return notDue({ kind: "noWay", observations: missing });
  }
  const hidden = new Set(
    lastRuns?.outOfView
      .filter(({ until }) => !isAfter(save, until, now))
      .map(({ observation }) => observation)
  );
  const open = notOut.filter((o) => !hidden.has(o));
  if (open.length === 0) {
    return notDue({ kind: "outOfView", observations: notOut });
  }
  const settled = settledReason("observations", save, lastRuns, now);
  if (settled !== null) {
    return notDue(settled);
  }
  const reachable = open.filter((o) => reach.get(o));
  return reachable.length > 0
    ? due({ kind: "trip", rolls, observations: reachable })
    : unknown({ kind: "wayUnknown", rolls, observations: open });
};

const buyDue = ({ account, save, plan, lastRuns, now }: Known): Verdict => {
  if (!wasLensPlaced(account)) {
    return notDue({ kind: "noLensPlaced" });
  }
  const points = pointsToSpend(account, save.hiddenPoints);
  if (points === 0) {
    return notDue({ kind: "noPoint" });
  }
  const settled = settledReason("buy", save, lastRuns, now);
  if (settled !== null) {
    return notDue(settled);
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
  { account, save, plan, lastRuns, now }: Known
): Verdict => {
  if (job === "shapes" && save.shapes.length === 0) {
    return notDue({ kind: "noShape" });
  }
  const open = openObservations(account);
  if (!account.observations.some(({ found }, o) => found && o < open)) {
    return notDue({ kind: "nothingFound" });
  }
  const settled = settledReason(job, save, lastRuns, now);
  if (settled !== null) {
    return notDue(settled);
  }
  if (job === "lenses" && account.lenses.length === 0) {
    return due({ kind: "firstLens" });
  }
  const basis = layoutBasis(save);
  const last = lastRuns?.plan ?? null;
  const news = last && basis ? newsSince(last.basis, basis) : [];
  if (last && news.length === 0 && now < last.at + PLAN_HOLDS_MS) {
    return notDue({
      kind: "planned",
      at: last.at,
      until: last.at + PLAN_HOLDS_MS,
    });
  }
  if (typeof plan === "string") {
    return withoutPlan(plan);
  }
  const moves = job === "lenses" ? plan.invest.moves : plan.shapes.moves.length;
  return moves === 0
    ? notDue({ kind: "noMove" })
    : due({
        kind: "moves",
        moves,
        since: last === null ? "first" : news.length > 0 ? news : "day",
      });
};

/** What counts of the last Runs: nothing after a change of the character. */
const leftFor = (
  { saved }: DueSave,
  lastRuns: LastRuns | null
): LastRuns | null =>
  lastRuns !== null && lastRuns.character === saved?.character
    ? lastRuns
    : null;

const everyJob = (verdict: Verdict): Verdicts => ({
  observations: verdict,
  buy: verdict,
  lenses: verdict,
  shapes: verdict,
});

/** Which jobs are due now, each with its reason. */
export const decideDue = (input: DueInput): Verdicts => {
  const { save } = input;
  if (save.saved === null) {
    return everyJob(unknown({ kind: "levelUnknown" }));
  }
  const { account } = save.saved;
  if (account.level < 1) {
    return everyJob(notDue({ kind: "levelZero" }));
  }
  const known = { ...input, account, lastRuns: leftFor(save, input.lastRuns) };
  const { switches = ALL_JOBS, isFormulaOff = false } = input;
  const unlessOff = (job: ResearchJob, decide: () => Verdict): Verdict =>
    switches[job] ? decide() : notDue({ kind: "off" });
  const layout = (job: "lenses" | "shapes"): Verdict =>
    unlessOff(job, () =>
      isFormulaOff ? notDue({ kind: "formulaOff" }) : layoutDue(job, known)
    );
  return {
    observations: unlessOff("observations", () => tripDue(known)),
    buy: unlessOff("buy", () => buyDue(known)),
    lenses: layout("lenses"),
    shapes: layout("shapes"),
  };
};

// ── The next look ───────────────────────────────────────────────────────────

/** When Research Auto looks at the Save again. */
export const nextLook = ({
  save,
  receivedAt,
  lastRuns: anyRuns,
  now,
}: Pick<DueInput, "save" | "lastRuns" | "now"> & {
  /** When the app got the Save, by our clock. The game's runs slower, so the
   *  seconds to the reset count from here. */
  receivedAt: number;
}): number => {
  const account = save.saved?.account;
  const lastRuns = leftFor(save, anyRuns);
  const looks = [now + LONGEST_WAIT_MS];
  // An end that has passed was this look's to act on.
  const planEnds = lastRuns?.plan ? lastRuns.plan.at + PLAN_HOLDS_MS : now;
  if (planEnds > now) {
    looks.push(planEnds);
  }
  // A reset just passed is in a Save that is still on its way. After that no
  // newer one is coming: the game is closed.
  const reset =
    save.secondsToReset === null
      ? null
      : receivedAt + save.secondsToReset * 1000;
  if (
    account &&
    reset !== null &&
    reset > now - CLOUD_WRITE_INTERVAL_MS &&
    missingOf(account).some((o) => save.reach.get(o) !== false)
  ) {
    looks.push(reset);
  }
  if (account && account.level >= 1) {
    const { lenses } = owned(account).value;
    const count =
      lenses.magnifyingGlass + lenses.opticalMonocle + lenses.kaleidoscope;
    if (count > account.lenses.length) {
      looks.push(now + LENS_WAIT_MS);
    }
  }
  return Math.max(now + SHORTEST_WAIT_MS, Math.min(...looks));
};
