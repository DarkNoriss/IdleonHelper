// Construction Auto (#522, #476): looks at the Save, and when something is due
// plays one Construction Cycle: Buildings, Flags, trash, Cog board, collect,
// with Construction opened once. The jobs are those of the one-use modes, with
// one plan for all, made before the game is touched. It then says when to come
// back. It never waits for a Save: another Script may use the time.
//
// A job that fails does not stop the ones after it, and comes back alone. A
// stop and Frozen Frames end it where it is, with no more input.
//
// A Run can be asked for some jobs alone (#672). It is no full Construction
// Cycle, and the next one comes when it would have come without it.

import { parseConstructionSave } from "../../../../parsers/construction-save";
import type { ConstructionCycleSummary } from "../../../../shared/construction/cycle-summary";
import {
  CONSTRUCTION_JOBS,
  type ConstructionJob,
  decideDue,
  FAILED_WAIT,
  type NextRun,
  nextRun,
  type Verdicts,
} from "../../../../shared/construction/due";
import { dueWords } from "../../../../shared/construction/due-words";
import {
  type KeptBoard,
  liesAs,
} from "../../../../shared/construction/kept-board";
import { constructionCogs } from "../../../../shared/construction/rules";
import type { ConstructionSettings } from "../../../../shared/construction/settings";
import { sparePlacesKeptFree } from "../../../../shared/construction/spare-places";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionSave } from "../../../../types/construction-save";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { endsHere } from "../../_shared/away/go-away";
import { FrozenFrames } from "../../_shared/back-off";
import { watchFrozen } from "../../_shared/frozen-game";
import { keepOffGiftBar, type OffGiftBar } from "../../_shared/gift-bar";
import type { AutoResult, WorkEnd } from "../../define-script";
import type {
  After,
  AfterRequest,
  Look,
  LookPlan,
  LookRequest,
  Order,
  OrderRequest,
} from "./auto-look";
import type { AutoMemory } from "./auto-memory";
import { Doubtful, lay, type LayDeps } from "./board-mode";
import { nothingBuilt, onBuildingsTab } from "./buildings-mode";
import type { KnownCogs } from "./cog-memory";
import { isSmallCogKnown } from "./cog-numbers";
import { collect, noneCollected } from "./collect-mode";
import { readTotals } from "./construction-screen";
import { flagsAtStart, savedAtStart } from "./cycle-parts";
import { noFlagMoved, placeFlags } from "./flags-mode";
import type { Goer } from "./page-proof";
import { trash, type TrashingDeps } from "./trash-mode";
import type { TrimmedMemory } from "./trimmed-memory";
import {
  closeConstruction,
  openCogs,
  enterConstruction,
  TrashStaysOn,
} from "./way-in";

export type AutoDeps = LayDeps &
  TrashingDeps & {
    auto: AutoMemory;
    trimmed: TrimmedMemory;
    /** The Queue item's id. */
    sessionId: string;
    settings: ConstructionSettings;
    /** The jobs this one Run was asked for, by RUN_JOBS; what is due when left
     *  out. */
    jobs?: readonly string[];
    /** They plan off the Bun main thread (ADR 0014). */
    look: (request: LookRequest) => Promise<Look>;
    order: (request: OrderRequest) => Promise<Order>;
    after: (request: AfterRequest) => Promise<After>;
    /** The Untouched board; null when the app never moved a Cog. */
    untouched: () => KeptBoard | null;
    keep: (summary: ConstructionCycleSummary) => void;
    /** Whether a Cog hunt is on: it does trash, board and collect then
     *  (ADR 0083). Never, when left out. */
    isHunting?: () => boolean;
    /** Does one of those three jobs, with nobody else moving Cogs meanwhile.
     *  False, with nothing done, while somebody else does. */
    whileCogsMove?: (work: () => Promise<void>) => Promise<boolean>;
  };

/** What a Run can be asked for alone, and the job that does it. */
export const RUN_JOBS = {
  buildings: "buildings",
  flags: "flags",
  /** The day's Jewel Cogs, and no other Cog. */
  jewelCogs: "collect",
} as const satisfies Record<string, ConstructionJob>;
const isRunJob = (job: string): job is keyof typeof RUN_JOBS =>
  Object.hasOwn(RUN_JOBS, job);

const JOB_NAMES: Record<ConstructionJob, string> = {
  buildings: "Buildings",
  flags: "Flags",
  trash: "Trash",
  board: "Cog board",
  collect: "Collect",
};

/** What Construction Auto still does beside a Cog hunt. */
const NOT_THE_HUNTS = ["buildings", "flags"] as const;

const MINUTE_MS = 60_000;
/** Without a Save that says where Construction stands. */
const NO_SAVE_WAIT_MS = 5 * MINUTE_MS;
/** At the start of the app, until the first Save of its own comes. */
const CACHED_WAIT_MS = MINUTE_MS;
/** So many doubts one after another are a failure: a newer Save does not
 *  help. */
const MOST_DOUBTS = 2;
const OLD_SAVE = "the Save is from before the app started";
const TOTALS_SHOW_MS = 3000;
const POLL_MS = 100;

/** Construction did not open or close: nothing more can be done in this Run. */
class NoWay extends Error {}

/** The Save with the Cogs of another one, by whose ids the app knows where
 *  they lie. */
const withCogsOf = (
  save: ConstructionSave,
  { board, makers, sideColumns, sparePlaces }: ConstructionSave
): ConstructionSave => ({
  ...save,
  board: save.board.map((one, i) => ({ ...one, cog: board[i]!.cog })),
  sideColumns: save.sideColumns.map((one, i) => ({
    ...one,
    cog: sideColumns[i]!.cog,
  })),
  makers: save.makers.map((one, i) => ({ ...one, places: makers[i]!.places })),
  sparePlaces,
});

const openSlots = ({ board, sideColumns }: ConstructionSave): number[] =>
  [...board, ...sideColumns].flatMap(({ open, slot }) => (open ? [slot] : []));

/** What went wrong, or could not be told, and can be tried again. */
const failedWork = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why,
  mayTryAgain,
});

const planOf = ({ plan }: Look): LookPlan | null =>
  plan !== null && "layout" in plan ? plan : null;
const planFailure = ({ plan }: Look): string | null =>
  plan !== null && "failed" in plan ? plan.failed : null;

export const runConstructionAuto = async (
  given: AutoDeps
): Promise<AutoResult> => {
  const deps = { ...given, game: watchFrozen(given.game) };
  const { auto, log, memory, now, publish, save, settings, wait } = deps;
  const { goal, switches } = settings;
  let isHunting = deps.isHunting?.() ?? false;
  /** Asked again before each job that is the hunt's: an ad-hoc hunt can begin
   *  during this Run. */
  const isTheHunts = (): boolean => {
    if (!isHunting && deps.isHunting?.() === true) {
      isHunting = true;
      log("info", "a Cog hunt began: trash, board and collecting are its now");
    }
    return isHunting;
  };
  const only = deps.jobs?.filter(isRunJob).map((job) => RUN_JOBS[job]) ?? null;
  /** With the hunt switched on the Spare places stay free for the next day. */
  const jewelCogsOnly = only !== null || settings.hunt === true;
  auto.begin(deps.sessionId, only !== null);
  const session = auto.session();
  /** A Run that was asked for some jobs leaves the Auto's own plans as they
   *  were, whatever became of it: who asked can ask again. */
  const nextAsBefore = (work: WorkEnd): NextRun => {
    // Without one yet, the first full Construction Cycle is due at once.
    const next: NextRun = auto.keptNext() ?? {
      at: now(),
      jobs: "all",
      why: "regular",
    };
    if (next.at > now()) {
      return next;
    }
    // What is due by now does not come right on top of what just failed.
    return work.kind === "failed"
      ? {
          ...next,
          at: now() + FAILED_WAIT.firstMinutes * MINUTE_MS,
          why: "failed",
        }
      : { ...next, at: now() };
  };
  /** The only jobs that the end of this Run is about. Beside a hunt those that
   *  are the hunt's were not even looked at. */
  const workIsAbout = (): readonly ConstructionJob[] | null => {
    const jobs = only ?? asked;
    if (isHunting) {
      return NOT_THE_HUNTS.filter(
        (job) => jobs === "all" || jobs.includes(job)
      );
    }
    return only !== null || jobs === "all" ? null : jobs;
  };
  const comeBack = (
    asPlanned: NextRun,
    work: WorkEnd,
    failure: string | null = null
  ): AutoResult => {
    const next = only === null ? asPlanned : nextAsBefore(work);
    auto.ends(next, failure);
    const jobs = workIsAbout();
    return { nextRunAt: next.at, work, ...(jobs !== null && { jobs }) };
  };

  if (deps.jobs?.every(isRunJob) === false || only?.length === 0) {
    const why = `asked for a job that no Run can be asked for: ${deps.jobs?.join(", ") || "none"}`;
    log("error", why);
    return comeBack(
      { at: now(), jobs: "all", why: "regular" },
      failedWork(why, false),
      why
    );
  }

  const latest = save.latest();
  const saved = latest === null ? null : parseConstructionSave(latest.save);
  const asked = only ?? auto.asked(now());
  if (latest === null || saved === null) {
    const why =
      latest === null
        ? "no Save yet, sign in to sync one"
        : "the Save holds no Construction";
    log("info", `nothing done: ${why}`);
    return comeBack(
      { at: now() + NO_SAVE_WAIT_MS, jobs: asked, why: "newerSave" },
      failedWork(why)
    );
  }

  // ── Where the Cogs lie ───────────────────────────────────────────────────

  const builtAt = memory.builtAt(latest);
  const known = memory.now(saved, builtAt);
  /** Null as long as only a later Save can tell. */
  const cogs = memory.pending() === null ? known : null;
  /** What the Run knows of the account, more as it goes on. The Cogs stay
   *  where that Save had them; the layout says where they lie. */
  let account = cogs === null ? saved : withCogsOf(saved, cogs.save);
  const cogsNow = (): KnownCogs | null => {
    const is = cogs === null ? null : memory.since(cogs);
    return is && { save: withCogsOf(account, is.save), layout: is.layout };
  };

  const { doubt } = session;
  if (doubt !== null && cogs !== null) {
    session.doubt = null;
    if (doubt.off.length > 0 && liesAs(doubt.save, doubt.expected, cogs.save)) {
      auto.stopLaying(doubt.off);
      log(
        "warn",
        "the Save shows every Cog where it should lie, so the formula is off: no Cog is moved until Construction Auto is started again"
      );
    }
  }
  const isNew = auto.isNewSave(builtAt) && builtAt > memory.shownFrom();

  // ── What is due ──────────────────────────────────────────────────────────

  const startedAt = now();
  const untouched = deps.untouched();
  const lookNow = async (withFlagsOpen: boolean): Promise<Look> => {
    const is = cogsNow();
    const made = await deps.look({
      ask: "look",
      save: is?.save ?? account,
      layout: is?.layout ?? null,
      receivedAt: latest.lastUpdated ?? latest.receivedAt,
      trimmedSlots: deps.trimmed.count(),
      untouched,
      goal,
      switches,
      now: withFlagsOpen ? now() : null,
    });
    const failure = planFailure(made);
    if (failure !== null) {
      log("warn", `no plan: ${failure}`);
    }
    const { collect: cogsWaiting, receivedAt } = made.due;
    const jewelCogsLeft = memory.jewelCogsLeft({
      left: cogsWaiting.jewelCogsLeft,
      at: receivedAt,
    });
    return {
      ...made,
      due: { ...made.due, collect: { ...cogsWaiting, jewelCogsLeft } },
    };
  };
  /** The Cogs to trash, and the Small cogs that stay as their picture cannot
   *  be told (ADR 0065). */
  const goersOf = (seen: Look): { goers: Goer[]; unreadable: number[] } => {
    const is = cogsNow();
    const plan = planOf(seen);
    if (is === null || plan === null) {
      return { goers: [], unreadable: [] };
    }
    const rules = constructionCogs(is.save).cogs;
    const all = plan.trashable.map((place) => ({
      place,
      cog: rules[is.layout[place]!]!,
    }));
    const isKnown = ({ cog }: Goer) => !cog.small || isSmallCogKnown(cog);
    return {
      goers: all.filter(isKnown),
      unreadable: all.filter((one) => !isKnown(one)).map(({ cog }) => cog.id),
    };
  };
  const decide = (seen: Look): Verdicts => {
    const plan = planOf(seen);
    return decideDue({
      save: seen.due,
      plan:
        plan === null
          ? "failed"
          : {
              drags: plan.drags.length,
              gain: plan.gain,
              used: [...plan.used, ...goersOf(seen).unreadable],
              hours: plan.hours,
            },
      now: now(),
      switches,
      jewelCogsOnly,
      isHunting,
      holds: {
        trash: cogs !== null && isNew ? null : "newerSave",
        board:
          auto.state()?.formulaOff != null
            ? "formulaOff"
            : cogs === null
              ? "newerSave"
              : seen.totalsUnknown === null
                ? null
                : "totalsUnknown",
      },
    });
  };

  /** When it comes back; the Cogs lie as they do now until then. */
  const nextFrom = (
    due: Look["due"],
    found: "due" | "nothing",
    frozenMinutes: number | null = null
  ): NextRun =>
    nextRun({
      save: due,
      plan: "failed",
      now: now(),
      switches,
      found: session.lastCycleAt === null ? "nothing" : found,
      lastCycleAt: session.lastCycleAt,
      boardWaitsSince: session.boardWaitsSince,
      failed: session.failed && {
        jobs: session.failed.jobs,
        waitMinutes: Math.max(0, session.failed.at - now()) / MINUTE_MS,
      },
      frozenMinutes,
    });

  let look: Look;
  try {
    look = await lookNow(true);
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      auto.ends(null, null);
      throw error;
    }
    const failure = `nothing could be planned: ${errorMessage(error)}`;
    log("warn", failure);
    if (only === null) {
      auto.fail(CONSTRUCTION_JOBS, asked, now());
    }
    return comeBack(
      { at: session.failed?.at ?? now(), jobs: asked, why: "failed" },
      failedWork(failure),
      failure
    );
  }
  auto.sawBuildings(look.due);
  const { fills } = look;
  let verdicts = decide(look);
  const isAsked = (job: ConstructionJob): boolean =>
    asked === "all" || asked.includes(job);
  // A look costs nothing, so it comes again as long as no newer Save does.
  if (only === null) {
    session.boardWaitsSince = verdicts.board.why.some(
      ({ kind }) => kind === "newerSave"
    )
      ? now()
      : null;
  }

  const played: ConstructionJob[] = [];
  /** How a Run ended in which nothing went wrong. A job that the Save does not
   *  tell of was not done, whatever else was. */
  const workWithout = (
    waits: readonly string[],
    otherwise: WorkEnd
  ): WorkEnd => {
    const { resetAt } = look.due;
    const isDayOver = resetAt !== null && resetAt <= now();
    const open = CONSTRUCTION_JOBS.filter((job) => {
      const { due, why } = verdicts[job];
      return (
        isAsked(job) &&
        !played.includes(job) &&
        (due === null ||
          why.some(
            ({ kind }) =>
              (isDayOver && kind === "noJewelLeft") ||
              // Jewel Cogs are left today, and were asked for.
              (only !== null &&
                (kind === "tooFewUltis" || kind === "noFreePlace"))
          ))
      );
    });
    const texts = [
      ...waits,
      ...open.map(
        (job) =>
          `${JOB_NAMES[job]}: ${verdicts[job].why.some(({ kind }) => kind === "noJewelLeft") ? "the daily reset has passed, and the Save does not show the new Jewel Cogs yet" : dueWords(verdicts[job]).why}`
      ),
    ];
    // Only a new start of Construction Auto clears that.
    const isStuck =
      waits.length === 0 &&
      open.every((job) =>
        verdicts[job].why.some(({ kind }) => kind === "formulaOff")
      );
    return texts.length === 0
      ? otherwise
      : failedWork(texts.join("; "), !isStuck);
  };

  const due = CONSTRUCTION_JOBS.filter(
    (job) => isAsked(job) && verdicts[job].due === true
  );
  const noPlan =
    planFailure(look) === null || look.due.open !== true
      ? []
      : (["trash", "board"] as const).filter(
          (job) => switches[job] && only === null && !isHunting
        );
  if (due.length === 0) {
    const why = CONSTRUCTION_JOBS.filter(isAsked)
      .map((job) => `${JOB_NAMES[job]}: ${dueWords(verdicts[job]).why}`)
      .join("; ");
    log("info", `nothing due: ${why}`);
    if (noPlan.length > 0) {
      auto.fail(noPlan, asked, now());
    } else if (only === null) {
      auto.wentWell(asked);
    }
    return comeBack(
      nextFrom(look.due, asked === "all" ? "nothing" : "due"),
      noPlan.length > 0
        ? failedWork("nothing could be planned")
        : builtAt === 0
          ? failedWork(OLD_SAVE)
          : workWithout([], { kind: "nothingDue", why }),
      noPlan.length > 0 ? "nothing could be planned" : null
    );
  }
  if (builtAt === 0) {
    log("info", `${OLD_SAVE}: wait for one of now before anything is done`);
    return comeBack(
      { at: now() + CACHED_WAIT_MS, jobs: asked, why: "newerSave" },
      failedWork(OLD_SAVE)
    );
  }

  // ── The Construction Cycle ───────────────────────────────────────────────

  const start = account;
  const failures = new Map<ConstructionJob, string>();
  /** What waits for a newer Save, though its job had its turn. */
  const waits: string[] = [];
  /** Why the trashing broke off, when the job was not told of it. */
  let trashBrokeOff = null as string | null;
  const built = nothingBuilt(account);
  const flagged = noFlagMoved(account);
  const taken = noneCollected();
  const laid = { drags: 0, lost: 0 };
  const gone = { trashed: 0 };
  let off: ConstructionCycleSummary["off"] = [];
  let screen: ConstructionCycleSummary["screen"] = null;

  /** What the jobs act with; they keep off the daily gift bar. */
  let inside: typeof deps & Partial<OffGiftBar> = deps;

  /** Opens or closes Construction; when that fails, so does the rest. */
  const orNoWay = async (way: () => Promise<void>): Promise<void> => {
    try {
      await way();
    } catch (error) {
      throw endsHere(error) ? error : new NoWay(errorMessage(error));
    }
  };
  /** Closing switches trash and Place Flags off, and the way in reads trash
   *  off before the next job. */
  const reopen = (): Promise<void> =>
    orNoWay(async () => {
      await closeConstruction(deps);
      await enterConstruction(deps);
    });

  /** Trash did not read off: once, and again after Construction was opened
   *  anew. Then nothing more is done on the Cogs tab. */
  let trashStays: "never" | "once" | "stuck" = "never";
  const attempt = async (
    job: ConstructionJob,
    work: () => Promise<void>
  ): Promise<void> => {
    auto.does(job);
    played.push(job);
    for (;;) {
      try {
        if (trashStays === "stuck") {
          throw new Error("trash does not read off, so nothing is done");
        }
        await work();
        return;
      } catch (error) {
        if (endsHere(error)) {
          throw error;
        }
        const text = errorMessage(error);
        if (error instanceof TrashStaysOn && trashStays === "never") {
          trashStays = "once";
          log("warn", `${text}. Open Construction anew`);
          failures.set(job, text);
          await reopen();
          failures.delete(job);
          continue;
        }
        failures.set(job, text);
        log("error", `${JOB_NAMES[job]} failed: ${text}`);
        if (error instanceof TrashStaysOn) {
          trashStays = "stuck";
        }
        if (trashStays !== "stuck") {
          await reopen();
        }
        return;
      }
    }
  };

  /** One of the jobs that move Cogs. */
  const attemptCogs = async (
    job: "trash" | "board" | "collect",
    work: () => Promise<void>
  ): Promise<void> => {
    if (isTheHunts()) {
      return;
    }
    const attempts = () => attempt(job, work);
    if (deps.whileCogsMove === undefined) {
      await attempts();
    } else if (!(await deps.whileCogsMove(attempts))) {
      const text = `${JOB_NAMES[job]}: another Run moves Cogs now`;
      log("warn", `not done, ${text}`);
      waits.push(text);
    }
  };

  const buildings = async (): Promise<void> => {
    try {
      await onBuildingsTab(inside, account, undefined, built);
    } finally {
      account = built.save;
    }
  };

  const flags = async (): Promise<void> => {
    try {
      await placeFlags(inside, account, flagged);
    } finally {
      account = flagged.save;
    }
  };

  /** Plans again when other Cog slots are open than the plan counts on. */
  const planAgain = async (): Promise<void> => {
    const plan = planOf(look);
    if (plan === null) {
      return;
    }
    const counted = new Set([...openSlots(start), ...plan.opens]);
    const open = openSlots(account);
    if (open.length === counted.size && open.every((one) => counted.has(one))) {
      return;
    }
    log("info", "other Cog slots are open than the plan counts on: plan again");
    auto.does("look");
    look = await lookNow(false);
    verdicts = decide(look);
  };

  const trashSurplus = async (): Promise<void> => {
    const is = cogsNow();
    // A second turn, after trash did not read off in the first.
    const brokeOff =
      "the trashing broke off, and does not go on before a newer Save";
    if (is === null) {
      trashBrokeOff = brokeOff;
      return;
    }
    if (gone.trashed > 0) {
      throw new Error(brokeOff);
    }
    const { goers } = goersOf(look);
    if (goers.length === 0) {
      return;
    }
    const { end } = await trash(inside, is, goers, gone);
    if (end === "doubt") {
      throw new Error("a Cog to trash does not show what the Save says of it");
    }
  };

  const layBoard = async (): Promise<void> => {
    const plan = planOf(look);
    const is = cogsNow();
    if (plan === null || is === null) {
      session.boardWaitsSince = now();
      const wait =
        "the Cog board waits for a Save that shows where the Cogs lie";
      log("info", wait);
      waits.push(wait);
      return;
    }
    const { drags } = await deps.order({
      ask: "order",
      ...is,
      target: plan.layout,
    });
    if (drags.length === 0) {
      return;
    }
    log(
      "info",
      `lay the Cog board: ${drags.length} drags, ${(100 * plan.gain).toFixed(1)}% for the goal`
    );
    try {
      await lay(inside, is, { drags }, laid);
      session.doubts = 0;
      publish({ at: now(), drags: laid.drags, off: [] });
    } catch (error) {
      if (!(error instanceof Doubtful)) {
        throw error;
      }
      ({ off } = error.doubt);
      if (off.length > 0) {
        publish({ at: now(), drags: laid.drags, off });
      }
      memory.distrust(now());
      session.doubt = { save: is.save, expected: error.doubt.expected, off };
      session.doubts++;
      if (session.doubts >= MOST_DOUBTS && off.length === 0) {
        session.doubts = 0;
        throw error;
      }
      session.boardWaitsSince = now();
      const wait = `${error.doubt.reason}: no Cog is moved before a Save written after it`;
      log("warn", wait);
      waits.push(wait);
    }
  };

  const collectCogs = async (): Promise<void> => {
    // By the newest Save: what that one shows is not remembered any longer.
    const newest = parseConstructionSave(save.latest()!.save) ?? account;
    const keptFree = sparePlacesKeptFree(newest.daily);
    if (keptFree === null) {
      waits.push(
        "nothing was collected: the Save does not say how many Spare places to keep free"
      );
      return;
    }
    const left = await collect(inside, newest, keptFree, taken, jewelCogsOnly);
    if (only !== null && left !== 0) {
      waits.push(
        left === null
          ? "it is not known whether a Jewel Cog is left today"
          : `Jewel Cogs left today that could not be taken now: ${left}`
      );
    }
  };

  /** For the summary only, so it fails nothing. */
  const readScreen = async (): Promise<void> => {
    if (trashStays === "stuck") {
      return;
    }
    auto.does("check");
    try {
      await openCogs(inside);
      for (const end = now() + TOTALS_SHOW_MS; ;) {
        const seen = await readTotals(deps.game);
        if (seen !== null) {
          screen = {
            buildRate: seen.buildRate.to,
            playerExp: seen.playerExp.to,
            flaggyRate: seen.flaggyRate.to,
          };
          return;
        }
        if (now() >= end) {
          log("info", "the totals do not read");
          return;
        }
        await wait(POLL_MS);
      }
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      log("info", `the totals were not read: ${errorMessage(error)}`);
    }
  };

  /** What is no reason to come, and worth doing when it is here anyway: the
   *  hunt fills what room there is, and a Building Full outside a Trimmed slot
   *  is finished. */
  const isWorthIt = (job: "buildings" | "collect"): boolean => {
    if (due.includes(job)) {
      return true;
    }
    if (asked !== "all" || !switches[job] || look.due.open !== true) {
      return false;
    }
    if (job === "collect" && (isHunting || jewelCogsOnly)) {
      return false;
    }
    const { keptFree, waiting } = look.due.collect;
    return job === "buildings"
      ? verdicts.buildings.why.some(({ kind }) => kind === "fullNotTrimmed")
      : keptFree !== null && waiting.some((n) => n !== 0);
  };

  for (const job of CONSTRUCTION_JOBS) {
    const isLocked = verdicts[job].why.some(
      ({ kind }) => kind === "locked" || kind === "sideColumnsLocked"
    );
    if (isAsked(job) && isLocked && !session.named.has(job)) {
      session.named.add(job);
      log(
        "info",
        `${JOB_NAMES[job]} is skipped: ${dueWords(verdicts[job]).why}`
      );
    }
  }

  let ended: ConstructionCycleSummary["ended"] = "done";
  let why: string | null = null;
  let stop: unknown = null;
  let isOver = false;
  try {
    // Looked for before anything is opened over it.
    inside = { ...deps, ...(await keepOffGiftBar(deps.game)) };
    await orNoWay(() => enterConstruction(deps));
    if (isWorthIt("buildings")) {
      await attempt("buildings", buildings);
    }
    if (due.includes("flags")) {
      await attempt("flags", flags);
    }
    if (due.includes("trash") || due.includes("board")) {
      await planAgain();
    }
    if (isAsked("trash") && verdicts.trash.due === true) {
      await attemptCogs("trash", trashSurplus);
    }
    if (isAsked("board") && verdicts.board.due === true) {
      await attemptCogs("board", layBoard);
    }
    if (isWorthIt("collect")) {
      await attemptCogs("collect", collectCogs);
    }
    await readScreen();
    isOver = true;
    await orNoWay(() => closeConstruction(deps));
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      ended = "stopped";
      stop = error;
    } else {
      ended = error instanceof FrozenFrames ? "frozen" : "failed";
      why = errorMessage(error);
      log("error", `the Construction Cycle ended early: ${why}`);
      if (ended === "failed" && !isOver) {
        for (const job of due.filter((one) => !played.includes(one))) {
          failures.set(job, why);
        }
      }
    }
  }

  // ── What it leaves ───────────────────────────────────────────────────────

  for (const job of noPlan) {
    failures.set(job, "nothing could be planned");
  }
  if (failures.size > 0) {
    ended = ended === "done" ? "failed" : ended;
    const texts = [...failures.values()];
    why = [
      ...[...failures].map(([job, text]) => `${JOB_NAMES[job]}: ${text}`),
      ...(why === null || texts.includes(why) ? [] : [why]),
    ].join("; ");
  }
  const fullHeld = built.finished.flatMap((building) => {
    const ms = auto.heldFull(building, now());
    return ms === null ? [] : [{ building, ms }];
  });
  let after: After | null = null;
  if (stop === null) {
    const newest = save.latest()!;
    const newestSave = parseConstructionSave(newest.save);
    const end =
      newestSave === null || memory.pending() !== null
        ? null
        : memory.now(newestSave, memory.builtAt(newest));
    try {
      after = await deps.after({
        ask: "after",
        save: end === null ? account : withCogsOf(account, end.save),
        layout: end?.layout ?? null,
        receivedAt: now(),
        trimmedSlots: deps.trimmed.count(),
        untouched,
      });
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        ended = "stopped";
        stop = error;
      } else {
        log("warn", `not counted what it leaves: ${errorMessage(error)}`);
      }
    }
  }
  const plan = planOf(look);
  deps.keep({
    start: startedAt,
    end: now(),
    ended,
    why,
    asked: asked === "all" ? "all" : [...asked],
    jobs: played,
    failed: [...failures.keys()],
    goal,
    weights: plan?.weights ?? null,
    measured: plan?.measured ?? null,
    screen,
    rates: look.rates && {
      before: look.rates.now,
      after: after?.rates?.now ?? null,
      planned: plan?.planned ?? look.rates.now,
      untouched: look.rates.untouched,
    },
    ...laid,
    off,
    collected: taken,
    trashed: gone.trashed,
    freeSpares: after?.due.collect.free.atLeast ?? null,
    finished: built.finished,
    paid: built.paid,
    missingSalts: built.missingSalts.map(({ salt, needed, there }) => ({
      salt,
      needed,
      there,
    })),
    fullHeld,
    flags: flagsAtStart(start, fills),
    opened: flagged.opened,
    saved: savedAtStart(start, fills),
    leaves: after?.fills ?? null,
  });
  if (stop !== null) {
    auto.ends(null, null);
    throw stop;
  }
  if (asked === "all") {
    session.lastCycleAt = now();
  }
  const dueAfter = after?.due ?? look.due;
  // It trashes for good, so what stopped it is for the player to see. Frozen
  // Frames say nothing against the trashing (ADR 0094).
  const isTrashDoubtful =
    trashBrokeOff !== null ||
    (failures.has("trash") && played.includes("trash"));
  const wrong = [
    ...(trashBrokeOff === null ? [] : [`${JOB_NAMES.trash}: ${trashBrokeOff}`]),
    ...(why === null ? [] : [why]),
  ];
  const work: WorkEnd =
    wrong.length === 0
      ? workWithout(waits, { kind: "done" })
      : failedWork(wrong.join("; "), !isTrashDoubtful);
  if (ended === "frozen" && only === null) {
    return comeBack(nextFrom(dueAfter, "due", auto.frozenMinutes()), work, why);
  }
  if (only !== null) {
    // Its end changes nothing of what the Auto does by itself.
  } else if (failures.size > 0) {
    auto.fail([...failures.keys()], asked, now());
  } else {
    auto.wentWell(asked);
  }
  const collected = taken.byMaker.reduce((sum, n) => sum + n, taken.unknown);
  log(
    ended === "done" ? "info" : "warn",
    `the Construction Cycle is over: ${built.finished.length} levels built, ${built.paid.length} paid, ${flagged.opened.length} Cog slots opened, ${gone.trashed} Cogs trashed, ${laid.drags} drags, ${taken.jewel} Jewel Cogs and ${collected} others collected`
  );
  return comeBack(nextFrom(dueAfter, "due"), work, why);
};
