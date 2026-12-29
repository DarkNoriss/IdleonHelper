// The Daily Auto (#675, #676, ADR 0090 to 0094): plays the Daily plan once each
// Game day and the short entries whenever they are due, each as an ordinary Run
// of its own Auto that it asks the Queue for. It sends no input and knows no
// mechanic: what it is told of an entry is in the table, and how one ended is
// what its Run says.
import { renameSync } from "node:fs";
import type {
  DailyAutoProblem,
  DailyAutoState,
  DailyShortShown,
  DailyStepShown,
  DailyStepState,
  NextVisit,
} from "../../shared/daily-auto";
import type { DueEntry, DueListState } from "../../shared/due-list";
import { errorMessage } from "../../shared/error-message";
import { SAVE_TRAVEL_MS } from "../../shared/save-lag";
import type { QueueItem, ScriptMap } from "../../types/scripts";
import type { QueueEngine } from "../queue/engine";
import { isOnLastRun } from "../queue/last-run";
import type { OwnerMark } from "../queue/owner-mark";
import { comesAgain, type RunAsk, type RunEnd } from "../queue/run-asks";
import { type AutoResult, nextRunAtOf } from "../scripts/define-script";
import { replaceFile } from "../utils/replace-file";
import {
  type DayRecord,
  type KeptDaily,
  NOTHING_KEPT,
  readKeptDaily,
  type ShortRecord,
  type StepRecord,
  WAITING,
} from "./kept-daily";
import {
  afterVisit,
  BEFORE_RESET_MS,
  byThisClock,
  forNewDay,
  isGap,
  jobsOf,
  MOST_AGAIN,
  MOST_MISSES,
  MOST_VISITS,
  type ShortEntry,
} from "./short-entries";

const WRITE_AGAIN_MS = 5000;
/** For a step that goes on and did not say when. */
const MORE_WAIT_MS = 5 * 60_000;
/** One try, and one more after the last step. */
const TRIES = 2;
/** How long the Autos wait after a step for the list to tell of the next one,
 *  which goes before their own looks. */
const BETWEEN_STEPS_MS = 10_000;
/** How long a plan by "run today's now" may go without a Run of it starting: it
 *  must not send input hours later, with nobody there. */
const ONCE_WAITS_MS = 30 * 60_000;
/** So long after the press the button's plan ends, whatever its steps answer; a
 *  Run in progress ends by itself. */
const ONCE_LASTS_MS = 4 * 60 * 60_000;
/** How long the Autos are held for a list that does not tell of the next step.
 *  The game's Saves reach the app about every 5 minutes, so three in a row did
 *  not help then, and a look or a plan of the list takes far less. */
const LIST_WAITS_MS = 15 * 60_000;
/** A step whose Run did a part is asked again no sooner. */
const PARTLY_WAIT_MS = 15 * 60_000;
/** A Save names the reset as its clock and the time left. Those may be seconds
 *  apart, and a clock that was behind and is set right moves the named reset by
 *  as much (65 minutes were seen). Another day's is about 24 hours later. */
const SAME_RESET_S = 12 * 60 * 60;
/** A timer for a visit looks again by then; one for weeks would ring at once. */
const LONGEST_TIMER_MS = 60 * 60_000;

/** What the Daily Auto knows of a Daily step. */
export type DailyStep = {
  readonly id: string;
  readonly name: string;
  readonly page: string;
  readonly spends: string;
  readonly script: {
    readonly id: string;
    readonly jobs: readonly string[] | "all";
  };
  /** Whether it is on until the player sets its switch. */
  readonly startsOn: boolean;
};

/** What a Save says of the Game day: the game's clock and the next daily reset
 *  by it, in seconds. */
export type GameDay = { readonly clock: number; readonly resetAt: number };

export type DailyAutoDeps = {
  /** In the order of the day. */
  steps: readonly DailyStep[];
  shorts: readonly ShortEntry[];
  queue: Pick<
    QueueEngine,
    "get" | "isAuto" | "enqueue" | "remove" | "runNext" | "withdraw" | "goOn"
  >;
  /** The args an Auto is started with, as its page has them now; null until the
   *  window has told. Never defaults: they may spend what the player switched
   *  off (ADR 0094). */
  argsOf: (scriptId: string) => readonly unknown[] | null;
  /** An Auto in the Queue is the player's now, though the Queue did not change:
   *  an app start is to bring it back (`isBorrowed`). */
  onBorrowedKept?: () => void;
  file: string;
  mark: OwnerMark;
  publish: (state: DailyAutoState) => void;
  log: (level: "log" | "warn" | "error", message: string) => void;
  now?: () => number;
  writeAgainMs?: number;
};

export type DailyAuto = ReturnType<typeof createDailyAuto>;

const isOver = (day: DayRecord, { clock, resetAt }: GameDay): boolean =>
  clock >= day.resetAt && resetAt > day.resetAt + SAME_RESET_S;

/** It has not ended: its Auto waits for it. */
const isOpen = ({ state }: StepRecord): boolean =>
  state === "waiting" ||
  state === "asked" ||
  state === "playing" ||
  state === "more";

/** It failed, and one more try is left to it. */
const mayFollow = ({ state, mayTryAgain, failures }: StepRecord): boolean =>
  state === "failed" && mayTryAgain && failures < TRIES;

/** The player can ask for it again. */
const isLeftOver = ({ state, mayTryAgain }: StepRecord): boolean =>
  state === "skipped" || (state === "failed" && mayTryAgain);

/** It waits after a Run that did a part of it, not for its first one. */
const waitsAsPart = ({ state, parts, endedAt }: StepRecord): boolean =>
  state === "waiting" && (parts ?? 0) > 0 && endedAt !== null;

const WAITS_FOR_SAVE =
  "a Run did a part of it; a later Save shows what is left";
const WAITS_FOR_OTHER = "it waits for what else of its Script is in the Queue";

type ReadyList = Extract<DueListState, { kind: "ready" }>;

/** The list, when a step can be decided by it: not while the answer to a Run
 *  or a Save is on its way, nor by a Save kept from before the app start. */
const settledList = (list: DueListState | null): ReadyList | null =>
  list?.kind === "ready" && !list.isUpdating && !list.isKeptSave ? list : null;

/** Whether a Run says that it took on none of its jobs. */
const tookOnNone = (result: unknown): boolean =>
  (result as Partial<AutoResult> | null | undefined)?.jobs?.length === 0;

/** Whether what a Run says is about all of the step's jobs (`AutoResult`). */
const coversStep = (result: unknown, { script }: DailyStep): boolean => {
  const did = (result as Partial<AutoResult> | null | undefined)?.jobs;
  return (
    did === undefined ||
    (script.jobs !== "all" && script.jobs.every((job) => did.includes(job)))
  );
};

/** Before the first Run for an entry. */
const NO_RUN: ShortRecord = {
  last: "done",
  why: null,
  endedAt: 0,
  waitsUntil: null,
  misses: 0,
  isLeft: false,
};

const NOT_IN_QUEUE =
  "its Auto is off; turn the Daily Auto off and on, or start it on its page and then run today's now";
/** In the button's plan, which plays with the Daily Auto off. */
const NOT_IN_QUEUE_ONCE =
  "its Auto was taken out of the Queue; run today's now again to play it";

/** How a Run left its step. */
const afterRun = (before: StepRecord, end: RunEnd, now: number): StepRecord => {
  const ended: StepRecord = {
    ...before,
    why: null,
    againAt: null,
    endedAt: now,
  };
  const failed = (why: string, mayTryAgain: boolean): StepRecord => ({
    ...ended,
    state: "failed",
    why,
    mayTryAgain,
    failures: before.failures + 1,
  });
  switch (end.how) {
    case "completed": {
      const work = (end.result as Partial<AutoResult> | null | undefined)?.work;
      switch (work?.kind) {
        case "done":
          return { ...ended, state: "done" };
        case "nothingDue":
          return { ...ended, state: "nothingDue", why: work.why };
        case "failed":
          return failed(work.why, work.mayTryAgain);
        case "away":
          // No try, and no end: as before that Run, but for when it comes again.
          return {
            ...before,
            state: "waiting",
            why: work.why,
            againAt: nextRunAtOf(end.result) ?? now + MORE_WAIT_MS,
          };
        case "moreToday":
          return {
            ...ended,
            state: "more",
            why: work.why,
            againAt: nextRunAtOf(end.result) ?? now + MORE_WAIT_MS,
          };
        default:
          return failed("its Run did not say how its work ended", false);
      }
    }
    case "failed":
      return failed(end.error, true);
    case "cut-off":
      return failed("the game froze, and its Run does not start over", true);
    case "cancelled":
      return { ...ended, state: "skipped", why: "its Run was stopped" };
    case "removed":
      return {
        ...ended,
        state: "skipped",
        why: "its Auto was taken out of the Queue",
      };
  }
};

/** What an app start makes of a step that was not over when the app ended. */
const afterAppEnd = (step: StepRecord): StepRecord => {
  if (step.state === "asked") {
    return { ...step, state: "waiting", why: null };
  }
  return step.state === "playing"
    ? {
        ...step,
        state: "failed",
        why: "the app ended while its Run played",
        mayTryAgain: true,
        failures: step.failures + 1,
      }
    : step;
};

/** What keeps a visit away from a due entry; `until` when a time ends that. */
type KeptOff = { readonly why: string; readonly until: number | null };

const DUE_SHOWN = {
  due: "due",
  "not due": "notDue",
  "not known": "notKnown",
} as const;

const SHOWN: Record<StepRecord["state"], DailyStepState> = {
  waiting: "waiting",
  asked: "next",
  playing: "now",
  more: "goesOn",
  done: "done",
  nothingDue: "nothingDue",
  failed: "failed",
  skipped: "skipped",
};

export const createDailyAuto = (deps: DailyAutoDeps) => {
  const { steps, shorts, queue, argsOf, file, mark, publish, log } = deps;
  const { now = Date.now, writeAgainMs = WRITE_AGAIN_MS } = deps;
  let kept: KeptDaily = NOTHING_KEPT;
  /** What the file says; null when that is not known. */
  let written: string | null = null;
  let isWritten = true;
  let isUnreadable = false;
  /** Between `bringBack` and `stop`, and only for the owner. */
  let isAtWork = false;
  /** By the newest Save that the game wrote after the app start. */
  let today: GameDay | null = null;
  /** When that Save came, by our clock. */
  let todayAt = 0;
  /** One plan with the Daily Auto off, by the button. Not kept: after an app
   *  start the button is there. */
  let once: "asked" | "playing" | null = null;
  /** The step or visit whose Run the Queue was asked for and that has not
   *  ended. */
  let asked: {
    isPlaying: boolean;
    /** One that a pause or a freeze stopped comes again. */
    hasStarted: boolean;
    /** What a visit's Run is for; null for a step's. */
    readonly shorts: readonly ShortEntry[] | null;
    /** null for a visit's. */
    readonly step: DailyStep | null;
    /** Takes it back before it has started. */
    readonly withdraw: () => void;
  } | null = null;
  /** What the button's plan put in the Queue, for one step each. Not kept: an
   *  app start brings none of it back (`isBorrowed`). */
  let borrowed: readonly {
    readonly scriptId: string;
    readonly itemId: string;
  }[] = [];
  /** The Scripts whose Auto the player took out (×) and has not started again:
   *  the button's plan does not put it back (ADR 0091). Not kept, as that plan
   *  is not. An Auto that the app or a failed Run took out is not in it. */
  const outByPlayer = new Set<string>();
  /** The Due list as last published. It looks at a new Save before the Daily
   *  Auto hears of that, so it is updating by then. */
  let list: DueListState | null = null;
  /** When it last was an answer to go by. */
  let settledAt = 0;
  /** The steps the list could not tell of, with the Save it was by first. */
  const unknownSince = new Map<string, number>();
  /** Those it can still not tell of by a later Save: the plan passes them over
   *  until it can. */
  const passedOver = new Set<string>();
  /** The steps whose Run did a part, with when it ended and whether something
   *  else of the Script was in the Queue: they are asked for again once that is
   *  gone, or when a later Save has them due. */
  const partly = new Map<string, { at: number; besideOther: boolean }>();
  /** The steps that wait for something else of their Script in the Queue, or
   *  after a part for a later Save, by the last answer of the list: the plan
   *  goes on without them and comes back. Their Autos are not held: such a step
   *  had its turn, and that other item can be there for hours. */
  const behind = new Set<string>();
  /** The step to play next has an Auto that cannot be started yet. */
  let waitsForSettings = false;
  /** The list has not told of the next step for too long: the Autos are let go
   *  until it does. */
  let isLetGo = false;
  /** The button's plan was dropped, as it could not start in time. */
  let isOnceLate = false;
  /** Entries of the visit in progress that are still to be asked for: one Run
   *  does those of one Script. */
  let visitLeft: readonly string[] = [];
  /** The last to play was a visit: the next step goes before another one, or
   *  entries that are always due could starve the plan. */
  let isStepsTurn = false;
  /** Why a step is not decided yet, for the player to read. */
  const notes = new Map<string, string>();
  let moreTimer: ReturnType<typeof setTimeout> | null = null;
  let writeTimer: ReturnType<typeof setTimeout> | null = null;
  let betweenTimer: ReturnType<typeof setTimeout> | null = null;
  let onceTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the button's plan is dropped without a further Run, and when at the
   *  latest. */
  let onceUntil = 0;
  let onceEnd = 0;
  let listTimer: ReturnType<typeof setTimeout> | null = null;
  let visitTimer: ReturnType<typeof setTimeout> | null = null;
  let isGoScheduled = false;
  let published = "";

  const isOnFor = ({
    id,
    startsOn,
  }: Pick<DailyStep, "id" | "startsOn">): boolean =>
    kept.switches[id] ?? startsOn;
  const recordOf = (day: DayRecord | null, { id }: DailyStep): StepRecord =>
    day?.steps[id] ?? WAITING;

  const setStep = ({ id }: DailyStep, record: StepRecord): void => {
    if (kept.day !== null) {
      kept = {
        ...kept,
        day: { ...kept.day, steps: { ...kept.day.steps, [id]: record } },
      };
    }
  };

  const setVisits = (change: Partial<KeptDaily["visits"]>): void => {
    kept = { ...kept, visits: { ...kept.visits, ...change } };
  };

  const setShort = (id: string, record: ShortRecord): void =>
    setVisits({ entries: { ...kept.visits.entries, [id]: record } });

  const autoOf = (scriptId: string): QueueItem | null =>
    queue
      .get()
      .queue.find((item) => item.scriptId === scriptId && queue.isAuto(item)) ??
    null;

  const itemOf = (itemId: string): QueueItem | null =>
    queue.get().queue.find((item) => item.itemId === itemId) ?? null;

  /** The Script's item in progress whose Run may be at a step's work: an Auto,
   *  or one that ends with its last Run, as an Auto's Run goes on after that
   *  was asked for (ADR 0117). Not another one, such as a hunt. */
  const atWorkOf = (scriptId: string): QueueItem | null =>
    queue
      .get()
      .queue.find(
        (item) =>
          item.scriptId === scriptId &&
          item.status === "running" &&
          (queue.isAuto(item) || isOnLastRun(item))
      ) ?? null;

  /** Something else of the Script is in the Queue: what the list says of the
   *  step can change with it. */
  const hasOther = (scriptId: string): boolean => {
    const own = autoOf(scriptId)?.itemId;
    return queue
      .get()
      .queue.some(
        (item) =>
          item.scriptId === scriptId &&
          item.itemId !== own &&
          (item.status === "running" || !queue.isAuto(item))
      );
  };

  /** One more try comes; not for an Auto that left the Queue with its failure:
   *  it is off (ADR 0091). */
  const isTriedAgain = (step: DailyStep, record: StepRecord): boolean =>
    mayFollow(record) && autoOf(step.script.id) !== null;

  /** The plan still comes to it. */
  const isComing = (step: DailyStep, record: StepRecord): boolean =>
    (isOpen(record) && !passedOver.has(step.id)) || isTriedAgain(step, record);

  /** Another Auto had the character when its Run came: it is asked for again
   *  at `againAt`. Not when its Auto is gone, which ends it (`skipOff`). */
  const waitsForCharacter = (
    step: DailyStep,
    { state, againAt }: StepRecord
  ): boolean =>
    state === "waiting" &&
    againAt !== null &&
    againAt > now() &&
    autoOf(step.script.id) !== null;

  /** The button can bring it back. */
  const canRunAgain = (step: DailyStep, record: StepRecord): boolean =>
    isLeftOver(record) && (!kept.isOn || autoOf(step.script.id) !== null);

  // ── When a visit may come ────────────────────────────────────────────────

  /** The Auto for a visit. Never a borrowed one: that is there for its step. */
  const autoForVisit = ({ script }: ShortEntry): QueueItem | null =>
    queue
      .get()
      .queue.find(
        (item) =>
          item.scriptId === script.id &&
          queue.isAuto(item) &&
          !isBorrowed(item.itemId)
      ) ?? null;

  /** An entry does not come by itself while its Daily step will do it, but
   *  shortly before the reset, when that may be too late. */
  const waitsForStep = (
    entry: ShortEntry,
    day: DayRecord | null
  ): KeptOff | null => {
    const step = steps.find(({ id }) => id === entry.step);
    if (
      step === undefined ||
      !isOnFor(step) ||
      !isOpen(recordOf(day, step)) ||
      passedOver.has(step.id)
    ) {
      return null;
    }
    const reset =
      today === null ? 0 : todayAt + (today.resetAt - today.clock) * 1000;
    const from = reset - BEFORE_RESET_MS;
    const isLate = now() >= from && now() < reset;
    return isLate
      ? null
      : {
          why: `its Daily step will do it: ${step.name}`,
          until: now() < from ? from : null,
        };
  };

  /** What keeps a visit away from an entry that is on and due. */
  const keepsOff = (
    entry: ShortEntry,
    day: DayRecord | null
  ): KeptOff | null => {
    const byStep = waitsForStep(entry, day);
    if (byStep !== null) {
      return byStep;
    }
    const scriptId = entry.script.id;
    const item = autoForVisit(entry);
    if (item === null) {
      return { why: "its Auto is off; start it on its page", until: null };
    }
    const told = argsOf(scriptId);
    if (told === null) {
      return {
        why: "it waits for the app's window to tell the settings of its Auto",
        until: null,
      };
    }
    // One that an app start brought back can have older ones, which spend what
    // the player switched off since (ADR 0094). Its page sets them right.
    if (!Bun.deepEquals(item.args, told)) {
      return {
        why: "its Auto runs with other settings than its page has; open that page",
        until: null,
      };
    }
    if (item.status === "running" || hasOther(scriptId)) {
      return { why: WAITS_FOR_OTHER, until: null };
    }
    const waitsUntil = kept.visits.entries[entry.id]?.waitsUntil ?? null;
    return waitsUntil !== null && waitsUntil > now()
      ? { why: "it waits as long as its Auto does", until: waitsUntil }
      : null;
  };

  /** Why no visit comes for it any more this Game day. */
  const overWhy = ({ id }: ShortEntry): string | null => {
    const { count, entries } = kept.visits;
    const last = entries[id];
    if (count >= MOST_VISITS) {
      return `left for today: there were ${MOST_VISITS} visits, the most in a Game day`;
    }
    if (last?.isLeft) {
      return "left for today: its Run said that another try is not safe";
    }
    return last !== undefined && last.misses >= MOST_MISSES
      ? `left for today: ${MOST_MISSES} Runs one after another did not do it`
      : null;
  };

  const gapEnd = (): number => {
    const { endedAt, gapMinutes } = kept.visits;
    return endedAt === null ? 0 : endedAt + gapMinutes * 60_000;
  };

  const dueOf = (id: string): DueEntry | null =>
    list?.kind === "ready"
      ? (list.entries.find((one) => one.id === id) ?? null)
      : null;

  /** When a visit for the entry can come, as far as is known now. */
  const comingOf = (entry: ShortEntry): (NextVisit & { at: number }) | null => {
    const due = dueOf(entry.id);
    if (due === null || !isOnFor(entry) || overWhy(entry) !== null) {
      return null;
    }
    const next = due.state === "due" ? null : due.next;
    const off = keepsOff(entry, dayShown());
    if (
      (due.state !== "due" && next === null) ||
      next === "unknown" ||
      (off !== null && off.until === null)
    ) {
      return null;
    }
    const from = Math.max(gapEnd(), off?.until ?? 0);
    const at = Math.max(from, next?.at ?? 0);
    return {
      at,
      names: [entry.name],
      atMost: next?.atMost === true && at > from,
    };
  };

  const nextVisit = (): (NextVisit & { at: number }) | null => {
    if (!isAtWork || !kept.isOn || today === null) {
      return null;
    }
    const coming = shorts.flatMap((entry) => comingOf(entry) ?? []);
    if (coming.length === 0) {
      return null;
    }
    const at = Math.min(...coming.map((one) => one.at));
    const first = coming.filter((one) => one.at === at || one.at <= now());
    return {
      at,
      names: first.flatMap(({ names }) => names),
      atMost: first.some(({ atMost }) => atMost),
    };
  };

  // ── The disk ─────────────────────────────────────────────────────────────

  /** Whether what is known now is on disk. */
  const store = (): boolean => {
    const text = JSON.stringify(kept);
    if (text === written) {
      return true;
    }
    if (writeTimer !== null) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }
    try {
      replaceFile(file, text);
      written = text;
      isWritten = true;
      return true;
    } catch (error) {
      written = null;
      isWritten = false;
      log(
        "error",
        `what the Daily Auto keeps could not be written; tried again in ${writeAgainMs / 1000} s - ${errorMessage(error)}`
      );
      writeTimer = setTimeout(() => {
        writeTimer = null;
        go();
      }, writeAgainMs);
      return false;
    }
  };

  // ── What the player sees ─────────────────────────────────────────────────

  /** The record of the Game day; one of a day that is over tells nothing of
   *  this one, but while its last Run still plays. */
  const dayShown = (): DayRecord | null =>
    kept.day !== null &&
    today !== null &&
    asked === null &&
    isOver(kept.day, today)
      ? null
      : kept.day;

  const problem = (): DailyAutoProblem | null => {
    if (!mark.isOwner) {
      return mark.because;
    }
    if (!isWritten) {
      return "not-kept";
    }
    if (isUnreadable) {
      return "unreadable";
    }
    return isLetGo ? "list-silent" : isOnceLate ? "button-late" : null;
  };

  const showShort = (entry: ShortEntry): DailyShortShown => {
    const { id, name, page, spends } = entry;
    const state = dueOf(id)?.state ?? "not known";
    const isOn = isOnFor(entry);
    const isAsked = asked?.shorts?.includes(entry) === true;
    const last = kept.visits.entries[id];
    const lines: string[] = [];
    if (last !== undefined && last.last !== "done" && last.why !== null) {
      lines.push(`the last Run for it: ${last.why}`);
    }
    if (state === "due" && !isAsked && kept.isOn && today !== null) {
      const why = overWhy(entry) ?? keepsOff(entry, dayShown())?.why;
      lines.push(...(why === undefined ? [] : [why]));
    }
    return {
      id,
      name,
      page,
      spends,
      isOn,
      state: isAsked
        ? asked?.isPlaying
          ? "now"
          : "next"
        : isOn
          ? DUE_SHOWN[state]
          : "off",
      why: isOn && lines.length > 0 ? lines.join("; ") : null,
    };
  };

  const show = (): void => {
    // The one in progress is no next one.
    const visit = asked?.shorts ? null : nextVisit();
    const day = dayShown();
    const isPlaying = kept.isOn || once !== null;
    const on = steps
      .filter(isOnFor)
      .map((step) => ({ step, record: recordOf(day, step) }));
    const next =
      on.find(({ record }) => record.state === "asked") ??
      on.find(
        ({ step, record }) =>
          record.state === "waiting" &&
          isComing(step, record) &&
          !behind.has(step.id) &&
          !waitsForCharacter(step, record)
      ) ??
      on.find(({ step, record }) => isTriedAgain(step, record));
    const isLeft = on.some(({ step, record }) => isComing(step, record));
    const state: DailyAutoState = {
      isOn: kept.isOn,
      problem: problem(),
      plan: !isPlaying
        ? "off"
        : today === null
          ? "waitsForSave"
          : isLeft
            ? "playing"
            : "over",
      isDayKnown: today !== null,
      canRunNow:
        isAtWork &&
        (on.some(({ step, record }) => canRunAgain(step, record)) ||
          (!isPlaying && on.some(({ record }) => isOpen(record)))),
      steps: !mark.isOwner
        ? []
        : steps.map((step): DailyStepShown => {
            const record = recordOf(day, step);
            const { id, name, page, spends } = step;
            const isOn = isOnFor(step);
            const isNext =
              isPlaying && next?.step.id === id && record.state === "waiting";
            return {
              id,
              name,
              page,
              spends,
              isOn,
              state: isNext
                ? "next"
                : !isOn && isOpen(record) && record.state !== "playing"
                  ? "off"
                  : SHOWN[record.state],
              why: record.why ?? (isOn ? (notes.get(id) ?? null) : null),
              // Nothing asks for it again once the plan is off.
              againAt:
                record.state === "waiting" && !isPlaying
                  ? null
                  : record.againAt,
              isTriedAgain: isPlaying && isOn && isTriedAgain(step, record),
            };
          }),
      shorts: mark.isOwner ? shorts.map(showShort) : [],
      gapMinutes: kept.visits.gapMinutes,
      nextVisit: visit && { ...visit, at: visit.at > now() ? visit.at : null },
    };
    const text = JSON.stringify(state);
    if (text !== published) {
      published = text;
      publish(state);
    }
  };

  // ── The Autos in the Queue ───────────────────────────────────────────────

  /** Starts the Autos that turning it on is to start; one that is in the Queue
   *  is used, and one whose settings are not known stays to be started. */
  const startAutos = (): void => {
    const unknown: string[] = [];
    for (const scriptId of kept.toStart) {
      if (autoOf(scriptId) !== null) {
        continue;
      }
      const args = argsOf(scriptId);
      if (args === null) {
        unknown.push(scriptId);
      } else {
        queue.enqueue(scriptId as keyof ScriptMap, [...args]);
      }
    }
    kept = { ...kept, toStart: unknown };
  };

  /** Puts an Auto in the Queue for its step of today alone; null when it cannot. */
  const borrow = ({ script }: DailyStep): QueueItem | null => {
    const args = argsOf(script.id);
    if (args === null) {
      return null;
    }
    // Known before the Queue tells of the item: an app start must not bring it
    // back as one that the player started.
    const itemId = crypto.randomUUID();
    borrowed = [...borrowed, { scriptId: script.id, itemId }];
    queue.enqueue(script.id as keyof ScriptMap, [...args], { itemId });
    return itemOf(itemId);
  };

  /** Takes the borrowed Autos out of the Queue whose step is over. One that is
   *  no Auto any more was told to run once more and end (#753): it is nobody's
   *  to take out, as that Run brings the character home. */
  const giveBack = (): void => {
    borrowed = borrowed.filter(({ itemId }) => {
      const item = itemOf(itemId);
      return item !== null && queue.isAuto(item);
    });
    const day = dayShown();
    const over = borrowed.filter(({ scriptId, itemId }) => {
      const isNeeded =
        once !== null &&
        steps.some((step) => {
          const record = recordOf(day, step);
          return (
            step.script.id === scriptId &&
            isOnFor(step) &&
            (isOpen(record) || mayFollow(record))
          );
        });
      return !isNeeded && itemOf(itemId)?.status !== "running";
    });
    // Last, as it can call back in here; each is borrowed until it is out, so
    // none is on disk as the player's meanwhile.
    for (const { itemId } of over) {
      queue.remove(itemId, { isByApp: true });
      borrowed = borrowed.filter((one) => one.itemId !== itemId);
    }
  };

  /** Whether a Queue item is there for its step of today alone. */
  const isBorrowed = (id: string): boolean =>
    borrowed.some(({ itemId }) => itemId === id);

  // ── The plan ─────────────────────────────────────────────────────────────

  /** The plan can do nothing until the list tells more. From the first such
   *  moment on the Autos are held only so long. */
  const waitForList = (): void => {
    if (isLetGo || listTimer !== null) {
      return;
    }
    listTimer = setTimeout(() => {
      listTimer = null;
      isLetGo = true;
      log(
        "warn",
        `the Due list has not told of the next step for ${LIST_WAITS_MS / 60_000} minutes: the Autos look by themselves until it does`
      );
      show();
      queue.goOn();
    }, LIST_WAITS_MS);
  };

  const stopListTimer = (): void => {
    if (listTimer !== null) {
      clearTimeout(listTimer);
      listTimer = null;
    }
  };

  /** The plan does not wait for the list. */
  const listTold = (): void => {
    stopListTimer();
    isLetGo = false;
  };

  const startDay = (day: GameDay): void => {
    const old = kept.day;
    if (old !== null) {
      const missed = steps.filter(
        (step) => isOnFor(step) && isOpen(recordOf(old, step))
      );
      if (missed.length > 0) {
        log(
          "warn",
          `a new Game day; not played in the last one: ${missed.map(({ name }) => name).join(", ")}`
        );
      }
    }
    kept = {
      ...kept,
      day: { resetAt: day.resetAt, startedAt: now(), steps: {} },
      visits: forNewDay(kept.visits),
    };
    visitLeft = [];
    isStepsTurn = false;
    unknownSince.clear();
    passedOver.clear();
    partly.clear();
    behind.clear();
    listTold();
    log("log", "the Daily plan of a new Game day starts");
  };

  /** Notes which steps the list cannot tell of, and which short entries a Save
   *  showed as done. */
  const readList = ({ entries, receivedAt }: ReadyList): void => {
    notes.clear();
    for (const { id, state, isByRun } of entries) {
      const last = kept.visits.entries[id];
      if (state === "not due" && !isByRun && last !== undefined) {
        setShort(id, { ...last, misses: 0 });
      }
    }
    for (const { id } of steps) {
      const entry = entries.find((one) => one.id === id);
      if (entry !== undefined && entry.state !== "not known") {
        unknownSince.delete(id);
        passedOver.delete(id);
        continue;
      }
      const since = unknownSince.get(id) ?? receivedAt;
      unknownSince.set(id, since);
      if (receivedAt > since) {
        passedOver.add(id);
      }
      notes.set(
        id,
        `not known: ${entry?.why.join("; ") ?? "the Due list does not have it"}`
      );
    }
  };

  /** The step to play now: one that goes on, else the next, else one that
   *  failed, else the first to wait for its character. A step that goes on later
   *  holds the others up until then; one that waits for its character does not. */
  const choose = (): { step: DailyStep; at: number } | null => {
    const on = steps
      .filter(isOnFor)
      .map((step) => ({ step, record: recordOf(kept.day, step) }));
    const more = on.find(({ record }) => record.state === "more");
    if (more !== undefined) {
      const isThere = autoOf(more.step.script.id) !== null;
      return {
        step: more.step,
        at: isThere ? (more.record.againAt ?? 0) : 0,
      };
    }
    const waiting = on.filter(
      ({ step, record }) =>
        record.state === "waiting" &&
        !passedOver.has(step.id) &&
        !behind.has(step.id)
    );
    const next =
      waiting.find(({ step, record }) => !waitsForCharacter(step, record)) ??
      on.find(
        ({ step, record }) => isTriedAgain(step, record) && !behind.has(step.id)
      );
    if (next !== undefined) {
      return { step: next.step, at: 0 };
    }
    const [first] = waiting
      .map(({ step, record }) => ({ step, at: record.againAt ?? 0 }))
      .toSorted((a, b) => a.at - b.at);
    return first ?? null;
  };

  /** How the step's own Run left it. One that did not do all of its jobs did
   *  not end the step, whatever it says of those it did. It is no failure: an
   *  Auto does only what failed when it tries again. */
  const afterItsRun = (
    step: DailyStep,
    record: StepRecord,
    end: RunEnd
  ): StepRecord => {
    const after = afterRun(record, end, now());
    if (after.state === "waiting") {
      return after;
    }
    partly.delete(step.id);
    if (
      (after.state !== "done" && after.state !== "nothingDue") ||
      (end.how === "completed" && coversStep(end.result, step))
    ) {
      return after;
    }
    const besideOther = hasOther(step.script.id);
    if (besideOther || (end.how === "completed" && !tookOnNone(end.result))) {
      const parts = (record.parts ?? 0) + 1;
      partly.set(step.id, { at: now(), besideOther });
      return parts < MOST_MISSES
        ? { ...after, state: "waiting", why: null, parts }
        : {
            ...after,
            state: "failed",
            why: `left for today: ${MOST_MISSES} Runs did only a part of it`,
            mayTryAgain: false,
            parts,
          };
    }
    return {
      ...after,
      state: "failed",
      why: "its Run took on none of the step's jobs",
      mayTryAgain: true,
      failures: record.failures + 1,
    };
  };

  /** The button's plan waits for a Run of it to start, from `from` on. */
  const limitOnce = (from: number): void => {
    onceUntil = Math.min(Math.max(from, now()) + ONCE_WAITS_MS, onceEnd);
    armOnceTimer(0);
  };

  /** Goes on with the limit as it is; `atLeast` leaves the next step time to be
   *  asked for. */
  const armOnceTimer = (atLeast: number): void => {
    stopOnceTimer();
    // The limit goes on with the end of that Run.
    if (asked?.isPlaying) {
      return;
    }
    onceTimer = setTimeout(
      () => {
        onceTimer = null;
        dropOnce();
      },
      Math.max(onceUntil - now(), atLeast)
    );
  };

  const stopOnceTimer = (): void => {
    if (onceTimer !== null) {
      clearTimeout(onceTimer);
      onceTimer = null;
    }
  };

  /** No Run of the button's plan is in progress when this is called. */
  const dropOnce = (): void => {
    if (once === null) {
      return;
    }
    once = null;
    isOnceLate = true;
    log(
      "warn",
      "what is left of the button's plan could not be played in time and is dropped"
    );
    asked?.withdraw();
    asked = null;
    go();
  };

  const ask = (step: DailyStep, item: QueueItem): void => {
    // Its own time, which asking for it changes.
    const { nextRunAt } = item;
    const before = recordOf(kept.day, step);
    setStep(step, { ...before, state: "asked", why: null, againAt: null });
    // Nothing is asked for that an app start would not know of.
    if (!store()) {
      setStep(step, before);
      return;
    }
    const mine = {
      isPlaying: false,
      hasStarted: false,
      shorts: null,
      step,
      withdraw: (): void => {
        setStep(step, before);
        // One that was cut off or paused runs again by itself at once.
        queue.withdraw(item.itemId, runAsk, mine.hasStarted ? null : nextRunAt);
      },
    };
    asked = mine;
    listTold();
    const { jobs } = step.script;
    log("log", `Daily step ${step.name}: asked of the Queue`);
    const runAsk: RunAsk = {
      ...(jobs === "all" ? {} : { jobs }),
      onStarted: () => {
        if (!isAtWork || asked !== mine) {
          return;
        }
        mine.hasStarted = true;
        mine.isPlaying = true;
        stopOnceTimer();
        const record = recordOf(kept.day, step);
        setStep(step, {
          ...record,
          state: "playing",
          why: null,
          startedAt: record.startedAt ?? now(),
        });
        store();
        show();
      },
      onEnded: (end) => {
        if (!isAtWork || asked !== mine) {
          return;
        }
        mine.isPlaying = false;
        const record = recordOf(kept.day, step);
        if (comesAgain(end)) {
          if (once !== null) {
            limitOnce(now());
          }
          setStep(step, {
            ...record,
            state: "asked",
            why:
              end.how === "cut-off"
                ? "the game froze; it starts over"
                : "the pause stopped it; it plays again after the resume",
          });
          store();
          show();
          return;
        }
        asked = null;
        const after = afterItsRun(step, record, end);
        setStep(step, after);
        if (once !== null) {
          // One that did a part comes again: it gives the plan no more time.
          if (after.state === "waiting" && after.againAt === null) {
            armOnceTimer(BETWEEN_STEPS_MS);
          } else {
            limitOnce(after.againAt ?? now());
          }
        }
        log(
          after.state === "failed" ? "warn" : "log",
          `Daily step ${step.name}: ${after.state}${after.why === null ? "" : `, ${after.why}`}`
        );
        goOnAfterRun();
      },
    };
    queue.runNext(item.itemId, runAsk);
  };

  /** What was asked for has ended; what comes next goes before the Autos' own
   *  looks. */
  const goOnAfterRun = (): void => {
    if (betweenTimer !== null) {
      clearTimeout(betweenTimer);
    }
    betweenTimer = setTimeout(() => {
      betweenTimer = null;
      go();
    }, BETWEEN_STEPS_MS);
    go();
  };

  // ── The short entries ────────────────────────────────────────────────────

  const isPaused = (): boolean => queue.get().engineState === "paused";

  /** Whether it is on and due, and nothing keeps a visit away. While the list
   *  works on a newer answer, the last one counts for so long. */
  const mayVisit = (entry: ShortEntry): boolean => {
    const isAnswered =
      settledList(list) !== null ||
      (list?.kind === "ready" &&
        !list.isKeptSave &&
        now() < settledAt + LIST_WAITS_MS);
    return (
      isAnswered &&
      isOnFor(entry) &&
      dueOf(entry.id)?.state === "due" &&
      keepsOff(entry, kept.day) === null
    );
  };

  /** Asks for one Run that does these entries, which are all of one Script. It
   *  is not asked for when that cannot be written down. */
  const askVisit = (
    entries: readonly ShortEntry[],
    item: QueueItem,
    { isNew }: { isNew: boolean }
  ): boolean => {
    const { nextRunAt } = item;
    const before = kept.visits;
    // An app that dies in it counts the gap from here.
    setVisits({ count: before.count + (isNew ? 1 : 0), endedAt: now() });
    if (!store()) {
      setVisits(before);
      return false;
    }
    let stops = 0;
    const mine = {
      isPlaying: false,
      hasStarted: false,
      shorts: entries,
      step: null,
      withdraw: (): void => {
        if (!mine.hasStarted) {
          const { count, endedAt } = before;
          setVisits({ count, endedAt });
        }
        queue.withdraw(item.itemId, runAsk, mine.hasStarted ? null : nextRunAt);
      },
    };
    asked = mine;
    // The Autos that were let go stay so: the list told of no step.
    stopListTimer();
    const names = entries.map(({ name }) => name).join(", ");
    log("log", `a visit for ${names}: asked of the Queue`);
    const jobs = jobsOf(entries);
    const runAsk: RunAsk = {
      ...(jobs === undefined ? {} : { jobs }),
      onStarted: () => {
        if (isAtWork && asked === mine) {
          mine.hasStarted = true;
          mine.isPlaying = true;
          show();
        }
      },
      onEnded: (end) => {
        if (!isAtWork || asked !== mine) {
          return;
        }
        mine.isPlaying = false;
        if (comesAgain(end)) {
          stops++;
          if (stops <= MOST_AGAIN) {
            if (once !== null) {
              limitOnce(now());
            }
            go();
            return;
          }
          // Its Auto runs by itself then, which brings the character back.
          mine.withdraw();
        }
        asked = null;
        for (const entry of entries) {
          const after = afterVisit(
            kept.visits.entries[entry.id] ?? NO_RUN,
            end,
            entry,
            now()
          );
          setShort(entry.id, after);
          log(
            after.last === "failed" ? "warn" : "log",
            `${entry.name}: ${after.last}${after.why === null ? "" : `, ${after.why}`}`
          );
        }
        setVisits({ endedAt: now() });
        isStepsTurn = visitLeft.length === 0;
        if (once !== null) {
          limitOnce(now());
        }
        goOnAfterRun();
      },
    };
    queue.runNext(item.itemId, runAsk);
    return true;
  };

  /** Starts a visit, or goes on with one: it plays what was due at its start
   *  and still is, one Script after the other. True when it asked for a Run. */
  const playVisit = (): boolean => {
    if (!kept.isOn || isPaused()) {
      return false;
    }
    const isNew = visitLeft.length === 0;
    if (isNew && now() < gapEnd()) {
      return false;
    }
    const due = shorts.filter(
      (entry) =>
        mayVisit(entry) &&
        (isNew ? overWhy(entry) === null : visitLeft.includes(entry.id))
    );
    visitLeft = [];
    const [first] = due;
    if (first === undefined && !isNew) {
      // Nothing is left of that visit; another may be due.
      return playVisit();
    }
    const item = first === undefined ? null : autoForVisit(first);
    if (first === undefined || item === null) {
      return false;
    }
    const isOfIt = ({ script }: ShortEntry): boolean =>
      script.id === first.script.id;
    if (!askVisit(due.filter(isOfIt), item, { isNew })) {
      return false;
    }
    visitLeft = due.filter((entry) => !isOfIt(entry)).map(({ id }) => id);
    return true;
  };

  /** Takes back what waits in line and has no reason any more: it can be hours
   *  before the Queue comes to it. What the player turned off, or signed out
   *  of, is always taken back, also when a pause or a freeze stopped its Run
   *  and it would come again; its Auto then goes on by itself. Such a stopped
   *  one is kept for every other reason, as its character may be off its map.
   *  One that never started also goes with its Game day, and a visit with a
   *  pause and with what made it due. A Run in progress is left to end. */
  const dropStale = (): void => {
    if (asked === null || asked.isPlaying) {
      return;
    }
    const { shorts: entries, step, hasStarted, withdraw } = asked;
    const isOfToday =
      today !== null && (kept.day === null || !isOver(kept.day, today));
    const isTurnedOn =
      today !== null &&
      (kept.isOn || (step !== null && once !== null)) &&
      (step === null || isOnFor(step)) &&
      (entries === null || entries.every(isOnFor));
    const isWanted =
      isTurnedOn &&
      (hasStarted ||
        (isOfToday &&
          (entries === null || (!isPaused() && entries.every(mayVisit)))));
    if (!isWanted) {
      asked = null;
      visitLeft = [];
      log("log", "what waits in line is taken back");
      withdraw();
    }
  };

  /** Comes back when a visit can start by the time alone. */
  const wakeForVisit = (): void => {
    // One in line counts on a list that may never answer.
    const isInLine = asked?.shorts != null && !asked.isPlaying;
    const at = isInLine ? settledAt + LIST_WAITS_MS : (nextVisit()?.at ?? 0);
    const wait = at - now();
    if (wait > 0) {
      visitTimer = setTimeout(
        () => {
          visitTimer = null;
          go();
        },
        Math.min(wait, LONGEST_TIMER_MS)
      );
    }
  };

  /** Comes back for a step that waits for its character, also while the plan
   *  waits for something else. */
  const wakeForCharacter = (): void => {
    if (asked !== null || moreTimer !== null || !(kept.isOn || once !== null)) {
      return;
    }
    const at = Math.min(
      ...steps.flatMap((step) => {
        const record = recordOf(kept.day, step);
        return isOnFor(step) && waitsForCharacter(step, record)
          ? [record.againAt ?? 0]
          : [];
      })
    );
    if (Number.isFinite(at)) {
      moreTimer = setTimeout(() => {
        moreTimer = null;
        go();
      }, at - now());
    }
  };

  /** What the list says of a step that is not going on. Not due counts as done
   *  only by the Save: one that a Run did may be of the day before, and what the
   *  plan's own Run did is in the record. "queue" waits for the end of a Run of
   *  its Auto, also of one that ends with its last Run, and "list" for a list
   *  that tells more. "other" is for a step that
   *  something else of its Script in the Queue may still do, or that waits for
   *  a later Save after a part: the plan goes on meanwhile. A step that is due
   *  is asked for all the same. */
  const verdictOf = (
    step: DailyStep,
    { entries, receivedAt }: ReadyList
  ): "ask" | "over" | "queue" | "list" | "other" => {
    const entry = entries.find(({ id }) => id === step.id);
    const record = recordOf(kept.day, step);
    const atWork = atWorkOf(step.script.id);
    if (atWork !== null) {
      // It may be at the step's work: a second Run would play it twice.
      notes.set(
        step.id,
        isOnLastRun(atWork)
          ? "its Auto ends with its last Run now; the list says then"
          : "its Auto plays by itself now; the list says then"
      );
      return "queue";
    }
    if (record.state === "more") {
      return "ask";
    }
    const isBesideOther = hasOther(step.script.id);
    const isOver = (): "over" => {
      setStep(step, {
        ...record,
        state: "nothingDue",
        why: entry?.why.join("; ") ?? null,
        endedAt: now(),
      });
      return "over";
    };
    const part = partly.get(step.id);
    if (part !== undefined) {
      const isByLaterSave = receivedAt > part.at + SAVE_TRAVEL_MS;
      if (entry?.state === "due") {
        // What it left can be the other's, so not by the Save that it was
        // asked by: it would come again and again.
        const isOtherGone = part.besideOther && !isBesideOther;
        const isDueAnew = isByLaterSave && now() >= part.at + PARTLY_WAIT_MS;
        if (isOtherGone || isDueAnew) {
          return "ask";
        }
      }
      if (entry?.state === "not due" && !isBesideOther) {
        // A Save from before the Run's end cannot show what it left, nor can
        // what a Run says.
        if (isByLaterSave && !entry.isByRun) {
          return isOver();
        }
      }
      notes.set(step.id, isBesideOther ? WAITS_FOR_OTHER : WAITS_FOR_SAVE);
      return "other";
    }
    if (entry?.state === "due") {
      return "ask";
    }
    if (entry?.state === "not due") {
      if (isBesideOther) {
        notes.set(step.id, WAITS_FOR_OTHER);
        return "other";
      }
      if (entry.isByRun) {
        notes.set(
          step.id,
          "a Run was at it just now; it waits for a Save that shows what is left"
        );
        return "list";
      }
      return isOver();
    }
    // After a failure the list can only tell by a later Save, and the one more
    // try is the Auto's to judge.
    return record.failures > 0 ? "ask" : "list";
  };

  /** Asks for what comes next: a visit goes before a step, but no second one
   *  before the same step. */
  const play = (day: GameDay): void => {
    if (kept.day === null || isOver(kept.day, day)) {
      // The button was for the day that is over.
      if (once === "playing") {
        once = null;
        listTold();
        return;
      }
      startDay(day);
    }
    if (once !== null) {
      once = "playing";
    }
    startAutos();
    if (once !== null) {
      skipOutByPlayer();
    }
    const settled = settledList(list);
    if (settled === null) {
      if (choose() === null) {
        listTold();
      } else {
        waitForList();
      }
      return;
    }
    readList(settled);
    const wasStepsTurn = isStepsTurn;
    if (!wasStepsTurn && playVisit()) {
      return;
    }
    isStepsTurn = false;
    playSteps(settled);
    if (wasStepsTurn && asked === null) {
      playVisit();
    }
  };

  /** The steps that the button's plan leaves alone from now on. */
  const skipOutByPlayer = (): void => {
    for (const step of steps) {
      if (
        isOnFor(step) &&
        recordOf(kept.day, step).state === "waiting" &&
        outByPlayer.has(step.script.id)
      ) {
        skipOff(step);
        log("log", `Daily step ${step.name}: skipped, ${NOT_IN_QUEUE_ONCE}`);
      }
    }
  };

  /** Its Auto is off. */
  const skipOff = (step: DailyStep): void =>
    setStep(step, {
      ...recordOf(kept.day, step),
      state: "skipped",
      why: once === null ? NOT_IN_QUEUE : NOT_IN_QUEUE_ONCE,
      againAt: null,
      endedAt: now(),
    });

  /** Asks for the next step, when there is one to ask for. */
  const playSteps = (settled: ReadyList): void => {
    waitsForSettings = false;
    behind.clear();
    // Also while another step goes on later, which holds the others up.
    for (const step of steps) {
      if (
        isOnFor(step) &&
        !passedOver.has(step.id) &&
        waitsAsPart(recordOf(kept.day, step)) &&
        verdictOf(step, settled) === "other"
      ) {
        behind.add(step.id);
      }
    }
    for (;;) {
      const next = choose();
      if (next === null) {
        // The button's plan waits for those, but only its half hour.
        if (behind.size === 0) {
          once = null;
        }
        listTold();
        return;
      }
      const { step, at } = next;
      if (at > now()) {
        listTold();
        moreTimer = setTimeout(() => {
          moreTimer = null;
          go();
        }, at - now());
        return;
      }
      const verdict = verdictOf(step, settled);
      if (verdict === "other") {
        behind.add(step.id);
        continue;
      }
      if (verdict === "list") {
        waitForList();
        return;
      }
      if (verdict === "queue") {
        // Autos that were let go stay so: this can be the Run of one of them.
        stopListTimer();
        return;
      }
      if (verdict === "over") {
        continue;
      }
      const isMore = recordOf(kept.day, step).state === "more";
      const isToStart =
        autoOf(step.script.id) === null &&
        !isMore &&
        (once !== null || kept.toStart.includes(step.script.id));
      if (isToStart && argsOf(step.script.id) === null) {
        waitsForSettings = true;
        listTold();
        notes.set(
          step.id,
          "it waits for the app's window to tell the settings of its Auto"
        );
        return;
      }
      const item = autoOf(step.script.id) ?? (isToStart ? borrow(step) : null);
      if (item !== null) {
        ask(step, item);
        return;
      }
      skipOff(step);
    }
  };

  /** Not at once, as what calls it can come from within a change. */
  const goSoon = (): void => {
    if (!isAtWork || isGoScheduled) {
      return;
    }
    isGoScheduled = true;
    queueMicrotask(() => {
      isGoScheduled = false;
      go();
    });
  };

  /** Everything that changes comes here; it does what can be done now. */
  function go(): void {
    if (!isAtWork) {
      return;
    }
    if (moreTimer !== null) {
      clearTimeout(moreTimer);
      moreTimer = null;
    }
    if (visitTimer !== null) {
      clearTimeout(visitTimer);
      visitTimer = null;
    }
    kept = { ...kept, visits: byThisClock(kept.visits, now()) };
    if (once !== null && asked === null && now() >= onceEnd) {
      dropOnce();
      return;
    }
    dropStale();
    for (const id of outByPlayer) {
      if (autoOf(id) !== null) {
        outByPlayer.delete(id);
      }
    }
    // One that is in the Queue is started: taken out again, it stays off.
    if (kept.toStart.some((id) => autoOf(id) !== null)) {
      kept = {
        ...kept,
        toStart: kept.toStart.filter((id) => autoOf(id) === null),
      };
    }
    if (
      store() &&
      today !== null &&
      asked === null &&
      (kept.isOn || once !== null)
    ) {
      play(today);
    } else if (asked === null) {
      listTold();
    }
    giveBack();
    store();
    show();
    wakeForVisit();
    wakeForCharacter();
    // An Auto that was held may run now.
    queue.goOn();
  }

  /** Steps that failed or were skipped wait again. */
  const waitAgain = (
    isIt: (record: StepRecord, step: DailyStep) => boolean
  ) => {
    for (const step of steps) {
      const record = recordOf(kept.day, step);
      if (isIt(record, step)) {
        setStep(step, {
          ...WAITING,
          startedAt: record.startedAt,
          parts: record.parts ?? 0,
          // One that waited after a part still does.
          endedAt: record.state === "skipped" ? record.endedAt : null,
        });
      }
    }
  };

  /** The player asks for these steps now: one that waited for its character
   *  waits no longer. Its wait can outlast the button's half hour, and its Auto
   *  may have been given back since. */
  const askAtOnce = (isIt: (step: DailyStep) => boolean = () => true): void => {
    for (const step of steps) {
      const record = recordOf(kept.day, step);
      if (isIt(step) && record.state === "waiting" && record.againAt !== null) {
        setStep(step, { ...record, why: null, againAt: null });
      }
    }
  };

  /** These Autos are the player's from now on, also when they are borrowed. One
   *  beside an Auto that the player started is still given back: there is never
   *  a second. */
  const own = (scriptIds: readonly string[]): void => {
    const left = borrowed.filter(
      ({ scriptId }) =>
        !scriptIds.includes(scriptId) ||
        queue
          .get()
          .queue.some(
            (item) =>
              item.scriptId === scriptId &&
              queue.isAuto(item) &&
              !isBorrowed(item.itemId)
          )
    );
    if (left.length < borrowed.length) {
      borrowed = left;
      deps.onBorrowedKept?.();
    }
  };

  return {
    /** At an app start, once the Queue has its Autos back. */
    bringBack: (): void => {
      if (!mark.isOwner) {
        log("warn", "this app does not own its data folder: no Daily plan");
        show();
        return;
      }
      try {
        const read = readKeptDaily(file);
        written = JSON.stringify(read);
        kept = {
          ...read,
          // The Auto of a step that the app has no more would stop the Queue.
          toStart: read.toStart.filter((id) =>
            steps.some(({ script }) => script.id === id)
          ),
          day: read.day && {
            ...read.day,
            steps: Object.fromEntries(
              Object.entries(read.day.steps).map(([id, step]) => [
                id,
                afterAppEnd(step),
              ])
            ),
          },
        };
        for (const [id, step] of Object.entries(kept.day?.steps ?? {})) {
          if (waitsAsPart(step)) {
            partly.set(id, {
              at: step.endedAt ?? 0,
              besideOther: false,
            });
          }
        }
      } catch (error) {
        log(
          "error",
          `what the Daily Auto kept does not read, so it is off (${file}) - ${errorMessage(error)}`
        );
        isUnreadable = true;
        try {
          renameSync(file, `${file}.unreadable`);
        } catch (renameError) {
          log("warn", `it stays in its place - ${errorMessage(renameError)}`);
        }
      }
      isAtWork = true;
      go();
    },

    /** A Save that the game wrote after the app start. */
    saveCame: (day: GameDay): void => {
      today = day;
      todayAt = now();
      go();
    },

    /** The Due list as it is published. */
    listCame: (state: DueListState): void => {
      list = state;
      if (settledList(state) !== null) {
        settledAt = now();
      }
      goSoon();
    },

    /** The window told the settings of an Auto. */
    settingsCame: goSoon,

    /** The next Save may be another account's. */
    signedOut: (): void => {
      today = null;
      once = null;
      visitLeft = [];
      go();
    },

    setOn: (on: boolean): void => {
      if (!isAtWork || on === kept.isOn) {
        return;
      }
      log("log", `the Daily Auto is turned ${on ? "on" : "off"}`);
      once = null;
      visitLeft = [];
      isOnceLate = false;
      isUnreadable = false;
      kept = {
        ...kept,
        isOn: on,
        toStart: on
          ? [...new Set(steps.filter(isOnFor).map(({ script }) => script.id))]
          : [],
      };
      // A borrowed one whose step is off is given back after its Run.
      own(kept.toStart);
      if (on) {
        waitAgain(({ state }) => state === "skipped");
        askAtOnce();
      }
      go();
    },

    /** The switch of one entry. */
    setSwitch: (entryId: string, on: boolean): void => {
      const short = shorts.find(({ id }) => id === entryId);
      if (isAtWork && short !== undefined && isOnFor(short) !== on) {
        // It starts no Auto: that is for its page or its Daily step.
        kept = { ...kept, switches: { ...kept.switches, [entryId]: on } };
        go();
        return;
      }
      const step = steps.find(({ id }) => id === entryId);
      if (!isAtWork || step === undefined || isOnFor(step) === on) {
        return;
      }
      kept = {
        ...kept,
        switches: { ...kept.switches, [entryId]: on },
        toStart:
          on && kept.isOn
            ? [...new Set([...kept.toStart, step.script.id])]
            : kept.toStart.filter((id) => id !== step.script.id),
      };
      if (on && kept.isOn) {
        own([step.script.id]);
      }
      if (on) {
        outByPlayer.delete(step.script.id);
        waitAgain(({ state }, { id }) => id === entryId && state === "skipped");
        askAtOnce(({ id }) => id === entryId);
      }
      go();
    },

    /** The shortest gap between two visits; one out of bounds is not taken. */
    setGap: (minutes: number): void => {
      if (isAtWork && isGap(minutes)) {
        setVisits({ gapMinutes: minutes });
        go();
      }
    },

    /** "Run today's now": what is left of today, also what failed or was
     *  skipped; never what is done, nor what may not be tried again. */
    runNow: (): void => {
      if (!isAtWork) {
        return;
      }
      // The player's newer word.
      outByPlayer.clear();
      waitAgain((record, step) => canRunAgain(step, record));
      askAtOnce();
      isOnceLate = false;
      if (!kept.isOn && once === null) {
        once = "asked";
        // One that went on in a plan that is gone, with its Auto.
        waitAgain(
          ({ state }, { script }) =>
            state === "more" && autoOf(script.id) === null
        );
        onceEnd = now() + ONCE_LASTS_MS;
        limitOnce(now());
      }
      go();
    },

    /** Panic: called before the Queue is emptied. */
    panic: (): void => {
      if (!isAtWork) {
        return;
      }
      once = null;
      visitLeft = [];
      kept = { ...kept, isOn: false, toStart: [] };
      go();
    },

    /** The player pressed "clear all": a plan by the button would put Autos
     *  back. */
    queueCleared: (): void => {
      once = null;
      visitLeft = [];
      kept = { ...kept, toStart: [] };
    },

    /** The player took a Script's Auto out of the Queue; the change of the
     *  Queue is told after this. */
    takenOut: (scriptId: string): void => void outByPlayer.add(scriptId),

    /** Every change of the Queue. */
    queueChanged: goSoon,

    isBorrowed,

    /** Whether it still has a Run of today to ask for, or waits for the Save
     *  that tells of today. */
    isPlaying: (): boolean => {
      if (!isAtWork || !(kept.isOn || once !== null)) {
        return false;
      }
      const day = dayShown();
      return (
        today === null ||
        steps.some(
          (step) => isOnFor(step) && isComing(step, recordOf(day, step))
        )
      );
    },

    /** Whether an Auto's own looks wait for its step (ADR 0093). */
    isHeld: (
      item: Pick<QueueItem, "itemId" | "scriptId" | "args">
    ): boolean => {
      if (!isAtWork || !queue.isAuto(item)) {
        return false;
      }
      if (isBorrowed(item.itemId)) {
        return true;
      }
      if (!isWritten || today === null || !(kept.isOn || once === "playing")) {
        return false;
      }
      // Nothing is asked for then, and nothing might let go.
      if (list?.kind === "failed" || waitsForSettings || isLetGo) {
        return false;
      }
      if (betweenTimer !== null && settledList(list) === null) {
        return steps.some(({ script }) => script.id === item.scriptId);
      }
      const day =
        kept.day !== null && isOver(kept.day, today) ? null : kept.day;
      return steps.some(
        (step) =>
          step.script.id === item.scriptId &&
          isOnFor(step) &&
          !passedOver.has(step.id) &&
          !behind.has(step.id) &&
          isOpen(recordOf(day, step)) &&
          // It had its turn, and the plan can be hours with another step. One
          // that waits for its character is asked for again soon.
          (!waitsAsPart(recordOf(day, step)) ||
            recordOf(day, step).againAt !== null)
      );
    },

    /** The app quits: what its end does to a Run says nothing of the step. */
    stop: (): void => {
      if (isAtWork && writeTimer !== null) {
        store();
      }
      isAtWork = false;
      stopListTimer();
      stopOnceTimer();
      for (const timer of [moreTimer, writeTimer, betweenTimer, visitTimer]) {
        if (timer !== null) {
          clearTimeout(timer);
        }
      }
      moreTimer = null;
      writeTimer = null;
      betweenTimer = null;
      visitTimer = null;
    },
  } as const;
};
