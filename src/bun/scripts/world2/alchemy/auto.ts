// Alchemy Auto (#709, #645): looks at the Save, and when something is due plays
// one Alchemy Cycle: the parts that are on in one fixed order, with Alchemy
// opened once. The jobs are those of the one-use modes, and each is worked out
// again when its turn comes, by what the ones before it read. Then it says when
// it comes back. It never waits for a Save: another Script may use the time.
//
// A job that fails does not stop the ones after it, and comes back alone. A
// stop and Frozen Frames end it where it is, with no more input.
//
// A Run can be asked for some jobs alone. The next one comes when it would have
// come without it.

import { parseParticleUpgrades } from "../../../../parsers/particle-upgrades";
import {
  type AlchemyCycleSummary,
  nothingSpent,
  type PartEnd,
  type Spending,
} from "../../../../shared/alchemy/cycle-summary";
import {
  ALCHEMY_PARTS,
  type AlchemyDay,
  type AlchemyPart,
  type CycleCause,
  decideDue,
  type DueInput,
  isDayOver,
  isRunJob,
  jobNames,
  type Look,
  type NextRun,
  nextRun,
  nextWithoutLook,
  type PartState,
  partsOn,
  RUN_JOBS,
} from "../../../../shared/alchemy/due";
import {
  CAUSE,
  nothingDueText,
  PART_NAMES,
} from "../../../../shared/alchemy/due-words";
import {
  type AlchemySettings,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import { errorMessage } from "../../../../shared/error-message";
import type { AlchemyData } from "../../../../types/alchemy";
import { secondsToResetOf } from "../../../save/game-clock";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { endsHere } from "../../_shared/away/go-away";
import { FrozenFrames } from "../../_shared/back-off";
import { watchFrozen } from "../../_shared/frozen-game";
import { keepOffGiftBar } from "../../_shared/gift-bar";
import type { AutoResult, WorkEnd } from "../../define-script";
import { readAlchemy } from "./alchemy-screen";
import type { AutoMemory } from "./auto-memory";
import { type BubblesDeps, bubblesJob } from "./bubbles-mode";
import { type CauldronsDeps, cauldronsJob } from "./cauldrons-mode";
import { resetOf } from "./coin-day";
import { type CoinsDeps, coinsJob, coinsOfDay } from "./coins-mode";
import type { Prepare } from "./job";
import { type LiquidsDeps, liquidsJob } from "./liquids-mode";
import type { AlchemyMemory } from "./memory";
import { type ParticlesDeps, particlesJob } from "./particles-mode";
import type { AnswerTo, LookRequest } from "./planning-job";
import { type PostsDeps, postsJob } from "./posts-mode";
import { type PrismaDeps, prismaJob } from "./prisma-mode";
import { type VialsDeps, vialsJob } from "./vials-mode";
import {
  CLAIM_FROM_Y,
  closeAlchemy,
  openAlchemy,
  openTab,
  type ScreenDeps,
} from "./way-in";

export type JobDeps = ParticlesDeps &
  BubblesDeps &
  PostsDeps &
  LiquidsDeps &
  PrismaDeps &
  VialsDeps &
  CauldronsDeps &
  CoinsDeps;

export type AutoDeps = JobDeps & {
  plan: (request: LookRequest) => Promise<AnswerTo<LookRequest>>;
  auto: AutoMemory;
  /** The Queue item's id. */
  sessionId: string;
  settings: AlchemySettings;
  /** The jobs this one Run was asked for, by RUN_JOBS; what is due when left
   *  out. */
  jobs?: readonly string[];
  keep: (summary: AlchemyCycleSummary) => void;
};

/** What a Run of Alchemy Auto returns, beside what each Auto does. */
export type AlchemyRun = AutoResult & {
  /** How each part ended that had its turn. */
  parts: readonly PartEnd[];
  /** What is done of the Game day, to be kept once the Run is over. */
  day: AlchemyDay | null;
};

const PREPARE: Record<
  AlchemyPart,
  (settings: AlchemySettings) => Prepare<JobDeps>
> = {
  sigils: (settings) => postsJob(settings, ["sigils"]),
  coins: coinsJob,
  characters: (settings) => postsJob(settings, ["characters"]),
  prisma: (settings) => prismaJob(settings, "byOrder"),
  particles: particlesJob,
  cauldrons: () => cauldronsJob,
  stored: (settings) => liquidsJob(settings, ["stored"]),
  vials: vialsJob,
  bubbles: bubblesJob,
  overflow: (settings) => liquidsJob(settings, ["overflow"]),
};

/** Alchemy did not open or close: nothing more can be done in this Run. */
class NoWay extends Error {}

const failedWork = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why,
  mayTryAgain,
});

/** Another tab than the open one: that closes the panel the last job left, which
 *  can cover what the next one clicks. */
const leaveTab = async (deps: ScreenDeps): Promise<void> => {
  const { tab } = await readAlchemy(deps.game);
  await openTab(deps, tab === "liquid" ? "brewing" : "liquid");
};

/** The memory, with all that is paid counted as well. */
const counting = (memory: AlchemyMemory, sum: Spending): AlchemyMemory => ({
  ...memory,
  spent: (what, now) => {
    memory.spent(what, now);
    sum.particles += what.particles;
    for (const { liquid, amount } of what.liquids) {
      sum.liquids[liquid]! += amount;
    }
    if (what.material) {
      const { item, amount } = what.material;
      sum.materials[item] = (sum.materials[item] ?? 0) + amount;
    }
  },
  spentCoins: (amount, now) => {
    memory.spentCoins(amount, now);
    sum.coins += amount;
  },
  sawPrismatic: (bubble, now, fragments = 0) => {
    memory.sawPrismatic(bubble, now, fragments);
    sum.fragments += fragments;
  },
});

/** The day with these parts ended, or failed. */
const withEnds = (
  day: AlchemyDay,
  ended: readonly AlchemyPart[],
  failed: readonly AlchemyPart[] = []
): AlchemyDay => {
  const all = new Set([...day.ended, ...ended]);
  return {
    ...day,
    ended: ALCHEMY_PARTS.filter(
      (part) => all.has(part) && !failed.includes(part)
    ),
  };
};

/** What a Save says, with what was read since. */
type Account = { latest: SaveSnapshot; alchemy: AlchemyData; builtAt: number };

const TOO_OLD = {
  app: "the Save is from before the app started",
  game: "the Save is from before the game was started again",
} as const;
const DAY_OVER =
  "the daily reset has passed, and no Save shows the new Game day yet";

export const runAlchemyAuto = async (given: AutoDeps): Promise<AlchemyRun> => {
  const deps = { ...given, game: watchFrozen(given.game) };
  const { auto, coinDay, jobs, log, memory, now, plan, save, settings } = deps;
  const isAskedFor = jobs !== undefined;
  const isNewSession = auto.begin(deps.sessionId, isAskedFor);
  if (isNewSession) {
    memory.newStart();
  }
  const session = auto.session();
  const on = partsOn(settings.switches);

  // ── How it ends ──────────────────────────────────────────────────────────

  /** A Run that was asked for some jobs leaves the Auto's own time as it was,
   *  whatever became of it: who asked can ask again. */
  const nextAsBefore = (work: WorkEnd): NextRun => {
    const next: NextRun = auto.planned() ?? { at: now(), why: "look" };
    if (next.at > now()) {
      return next;
    }
    // What is due by now does not come right on top of what just failed.
    return work.kind === "failed"
      ? { at: now() + 5 * 60_000, why: "failed" }
      : { ...next, at: now() };
  };
  const comeBack = (
    asPlanned: NextRun,
    work: WorkEnd,
    {
      about = null,
      parts = [],
      day = null,
    }: {
      /** The only parts `work` is about; null for all. */
      about?: readonly AlchemyPart[] | null;
      parts?: readonly PartEnd[];
      day?: AlchemyDay | null;
    } = {}
  ): AlchemyRun => {
    const next = isAskedFor ? nextAsBefore(work) : asPlanned;
    auto.ends(next, work.kind === "failed" ? work.why : null);
    return {
      nextRunAt: next.at,
      work,
      ...(about !== null && { jobs: jobNames(about) }),
      parts,
      day,
    };
  };
  /** Which parts the end of a Run is about. Once every one that is on has ended
   *  well today, the day's work is whole, also over several Runs. */
  const aboutOf = (
    did: readonly AlchemyPart[],
    day: AlchemyDay
  ): readonly AlchemyPart[] | null =>
    !isAskedFor && on.every((part) => day.ended.includes(part)) ? null : did;

  // ── What it was asked for ────────────────────────────────────────────────

  const isUnknownJob = jobs?.some((name) => !isRunJob(name)) === true;
  if (isUnknownJob || jobs?.length === 0) {
    const why = `asked for a job that no Run can be asked for: ${jobs?.join(", ") || "none"}`;
    log("error", why);
    return comeBack({ at: now(), why: "look" }, failedWork(why, false), {
      about: [],
    });
  }
  const asked = isAskedFor
    ? on.filter((part) => jobs.some((name) => RUN_JOBS[name]!.includes(part)))
    : null;
  if (asked?.length === 0) {
    const why = `switched off: ${jobs?.join(", ")}`;
    log("info", `nothing done, ${why}`);
    return comeBack(
      { at: now(), why: "look" },
      { kind: "nothingDue", why },
      { about: [] }
    );
  }
  const wanted = asked ?? on;

  // ── The Save ─────────────────────────────────────────────────────────────

  const accountNow = (): Account | string => {
    const latest = save.latest();
    if (latest === null) {
      return "no Save yet, sign in to sync one";
    }
    const builtAt = memory.builtAt(latest);
    const alchemy = memory.account(latest.save, builtAt);
    return alchemy === null
      ? "the Save holds no Alchemy"
      : { latest, alchemy, builtAt };
  };
  const first = accountNow();
  if (typeof first === "string") {
    log("info", `nothing done: ${first}`);
    return comeBack(nextWithoutLook(now(), "noSave"), failedWork(first), {
      about: asked,
    });
  }
  const tooOld = memory.tooOldFor(first.builtAt);
  if (tooOld !== null) {
    log("info", `nothing done: ${TOO_OLD[tooOld]}`);
    return comeBack(
      nextWithoutLook(now(), "newerSave"),
      failedWork(TOO_OLD[tooOld]),
      { about: asked }
    );
  }

  const lookNow = async ({
    latest,
    alchemy,
    builtAt,
  }: Account): Promise<Look> => {
    const coins = coinsOfDay(coinDay, latest, alchemy.coins);
    const look = await plan({
      ask: "look",
      alchemy,
      wishes: wishesOf(settings),
      prismaOrder: settings.prismaOrder,
      particleUpgradesADay: parseParticleUpgrades(latest.save).aDay,
      sigilsCharge: memory.sigilsCharge(builtAt),
      areSigilsRaised: memory.areSigilsRaised(builtAt),
      leftOut: memory.leftOutByPrice(),
      coins:
        typeof coins === "string"
          ? coins
          : { atFirstLook: coins.atFirstLook, spent: coins.spent },
      builtAt,
      now: now(),
    });
    const stopped = memory.decantStopped();
    if (stopped === null) {
      return look;
    }
    const nothing: PartState = { state: "nothing", why: stopped };
    return {
      ...look,
      parts: { ...look.parts, stored: nothing, overflow: nothing },
    };
  };
  const inputOf = (
    { latest, builtAt }: Account,
    look: Look,
    day: AlchemyDay
  ): DueInput => {
    const toReset = secondsToResetOf(latest);
    return {
      now: now(),
      look,
      on,
      day,
      resetAt: toReset === null ? null : builtAt + toReset * 1000,
      failed: session.failed,
    };
  };

  // ── What is due ──────────────────────────────────────────────────────────

  let look: Look;
  try {
    look = await lookNow(first);
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      auto.ends(null, null);
      throw error;
    }
    const why = `nothing could be planned, so nothing is bought: ${errorMessage(error)}`;
    log("warn", why);
    const at = isAskedFor
      ? now()
      : auto.fail(session.failed?.parts ?? [], now());
    return comeBack({ at, why: "failed" }, failedWork(why), { about: asked });
  }

  let today = auto.day(resetOf(first.latest));
  if (!isDayOver(inputOf(first, look, today)) && session.failed !== null) {
    // What failed and has nothing to do any more has ended.
    const { parts, at } = session.failed;
    const isOpen = (part: AlchemyPart) => look.parts[part].state === "todo";
    const failedOn = parts.filter((part) => on.includes(part));
    today = withEnds(
      today,
      failedOn.filter((part) => !isOpen(part))
    );
    const still = failedOn.filter(isOpen);
    session.failed = still.length > 0 ? { parts: still, at } : null;
  }
  const input = inputOf(first, look, today);
  if (isDayOver(input)) {
    log("info", `nothing done: ${DAY_OVER}`);
    return comeBack(
      nextRun({ ...input, lastCycleAt: auto.lastCycleAt() }),
      failedWork(DAY_OVER),
      { about: asked }
    );
  }

  for (const part of wanted) {
    const { state, why } = look.parts[part];
    if (state === "locked" && !session.named.has(part)) {
      session.named.add(part);
      log("info", `${PART_NAMES[part]} is left out: ${why}`);
    }
  }

  const due = ((): {
    cause: CycleCause;
    parts: readonly AlchemyPart[];
  } | null => {
    if (asked !== null) {
      return asked.some((part) => look.parts[part].state === "todo")
        ? { cause: "asked", parts: asked }
        : null;
    }
    const planned = auto.planned();
    const { failed } = session;
    // Somebody asked for it before its time: what failed is tried again now.
    return failed !== null && planned !== null && now() < planned.at
      ? decideDue({ ...input, failed: { ...failed, at: now() } })
      : decideDue(input);
  })();
  const lastCycleAt = auto.lastCycleAt();
  const isTooSoon =
    due !== null &&
    due.cause !== "asked" &&
    due.cause !== "newDay" &&
    due.cause !== "failed" &&
    nextRun({ ...input, lastCycleAt }).at > now();

  if (due === null || isTooSoon) {
    const why = nothingDueText(look, wanted);
    log("info", `nothing due: ${why}`);
    const quiet = wanted.filter((part) => look.parts[part].state !== "todo");
    const day = withEnds(today, quiet);
    const about = aboutOf(
      wanted.filter((part) => day.ended.includes(part)),
      day
    );
    if (!isAskedFor && session.failed === null) {
      auto.wentWell();
    }
    return comeBack(
      nextRun({ ...input, day, lastCycleAt }),
      { kind: "nothingDue", why },
      { about, day }
    );
  }

  // ── The Alchemy Cycle ────────────────────────────────────────────────────

  const { cause } = due;
  if (cause === "newDay") {
    // Every Bubble gets a new try on a new Game day.
    memory.newStart();
  }
  const isFull = !isAskedFor && due.parts === on;
  const parts = due.parts.filter((part) => look.parts[part].state !== "locked");
  log("info", `an Alchemy Cycle: ${CAUSE[cause]}`);
  const startedAt = now();
  const spent = nothingSpent();
  const played: PartEnd[] = [];
  let inside: AutoDeps = { ...deps, memory: counting(memory, spent) };

  /** Opens or closes Alchemy; when that fails, so does the rest. */
  const orNoWay = async (way: () => Promise<void>): Promise<void> => {
    try {
      await way();
    } catch (error) {
      throw endsHere(error) ? error : new NoWay(errorMessage(error));
    }
  };
  /** Whether a job left something behind in the open Alchemy. */
  let hasPlayed = false;
  const playPart = async (part: AlchemyPart): Promise<void> => {
    auto.does(part);
    let error: unknown = null;
    const job = await PREPARE[part](settings)(inside).catch(
      (failed: unknown) => {
        if (endsHere(failed)) {
          throw failed;
        }
        return {
          nothing: errorMessage(failed),
          isKnown: false,
          hasFailed: true,
        };
      }
    );
    if ("nothing" in job) {
      played.push({
        part,
        kind: "hasFailed" in job ? "failed" : "nothingDue",
        why: job.nothing,
        rose: [],
      });
      return;
    }
    try {
      if (hasPlayed) {
        await leaveTab(inside);
      }
      hasPlayed = true;
      await job.play(inside);
    } catch (failed) {
      error = failed;
    }
    const { why, did, leftOut, rose } = job.report();
    const hasFailed = error !== null || (leftOut > 0 && did === 0);
    played.push({
      part,
      kind: hasFailed ? "failed" : "done",
      why: error === null ? why : errorMessage(error),
      rose,
    });
    if (error === null) {
      return;
    }
    if (endsHere(error)) {
      throw error;
    }
    log("error", `${PART_NAMES[part]} failed: ${errorMessage(error)}`);
    // What is on the screen is not known: the next one starts anew.
    await orNoWay(async () => {
      await closeAlchemy(deps);
      await openAlchemy(deps);
    });
    hasPlayed = false;
  };

  let ended: AlchemyCycleSummary["ended"] = "done";
  let brokeOff: string | null = null;
  let stop: unknown = null;
  try {
    // Looked for before anything is opened over it.
    inside = {
      ...inside,
      ...(await keepOffGiftBar(deps.game, CLAIM_FROM_Y)),
    };
    await orNoWay(() => openAlchemy(deps));
    for (const part of parts) {
      await playPart(part);
    }
    await orNoWay(() => closeAlchemy(deps));
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      ended = "stopped";
      stop = error;
    } else {
      ended = error instanceof FrozenFrames ? "frozen" : "failed";
      brokeOff = errorMessage(error);
      log("error", `the Alchemy Cycle ended early: ${brokeOff}`);
    }
  }

  // ── What it leaves ───────────────────────────────────────────────────────

  auto.cycleEnded(now());
  const isPlayed = (part: AlchemyPart) =>
    played.some((one) => one.part === part);
  // With no way in or on, what had something to do did not get its turn.
  const missed =
    ended === "failed"
      ? parts.filter(
          (part) => !isPlayed(part) && look.parts[part].state === "todo"
        )
      : [];
  const failures = played.filter(({ kind }) => kind === "failed");
  const failed = [...failures.map(({ part }) => part), ...missed];
  if (failed.length > 0 && ended === "done") {
    ended = "failed";
  }
  const texts = failures.map(({ part, why }) => `${PART_NAMES[part]}: ${why}`);
  const why =
    stop !== null || (texts.length === 0 && brokeOff === null)
      ? null
      : [
          ...texts,
          ...(brokeOff !== null && !failures.some((one) => one.why === brokeOff)
            ? [brokeOff]
            : []),
        ].join("; ");
  const last = accountNow();
  deps.keep({
    start: startedAt,
    end: now(),
    ended,
    why,
    cause,
    parts: played,
    spent,
    particleUpgrades: {
      before: first.alchemy.particleUpgradesLeft,
      left: typeof last === "string" ? null : last.alchemy.particleUpgradesLeft,
    },
    day: today.reset === 0 ? null : today.reset,
  });
  if (stop !== null) {
    auto.ends(null, null);
    throw stop;
  }

  const well = [
    ...played.filter(({ kind }) => kind !== "failed").map(({ part }) => part),
    // One that is not unlocked has nothing due.
    ...due.parts.filter((part) => look.parts[part].state === "locked"),
  ];
  const day: AlchemyDay = {
    ...withEnds(today, well, failed),
    fullAt: isFull && ended !== "frozen" ? now() : today.fullAt,
  };
  const work: WorkEnd =
    why !== null
      ? failedWork(why)
      : played.some(({ kind }) => kind === "done")
        ? { kind: "done" }
        : {
            kind: "nothingDue",
            why: played
              .map((one) => `${PART_NAMES[one.part]}: ${one.why}`)
              .join("; "),
          };
  const about =
    isFull && ended === "failed"
      ? null
      : aboutOf(
          due.parts.filter(
            (part) => well.includes(part) || failed.includes(part)
          ),
          day
        );
  if (!isAskedFor && ended !== "frozen") {
    // Another part that failed before and had no turn now still waits.
    const waiting = (session.failed?.parts ?? []).filter(
      (part) => !well.includes(part) && !failed.includes(part)
    );
    if (why !== null) {
      auto.fail([...waiting, ...failed], now());
    } else if (waiting.length === 0) {
      auto.wentWell();
    }
  }
  log(
    ended === "done" ? "info" : "warn",
    `the Alchemy Cycle is over: ${played
      .map(({ part, kind }) => `${PART_NAMES[part]} ${ENDED[kind]}`)
      .join(", ")}`
  );

  let next: NextRun = { at: now() + 60 * 60_000, why: "look" };
  if (ended === "frozen") {
    if (!isAskedFor) {
      next = { at: auto.frozenUntil(now()), why: "frozen" };
    }
  } else if (typeof last !== "string") {
    try {
      const after = await lookNow(last);
      next = nextRun({
        ...inputOf(last, after, day),
        lastCycleAt: auto.lastCycleAt(),
      });
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        auto.ends(null, null);
        throw error;
      }
      log("warn", `not looked at what it leaves: ${errorMessage(error)}`);
    }
  }
  return comeBack(next, work, { about, parts: played, day });
};

const ENDED: Record<PartEnd["kind"], string> = {
  done: "done",
  nothingDue: "had nothing due",
  failed: "failed",
};
