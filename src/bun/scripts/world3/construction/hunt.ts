// The `hunt` mode (#668, ADR 0083): the Cog hunt, one round per Run. A round
// trashes the Surplus Cogs, lays the Cog board when that gains enough, and
// collects new Cogs, in this order, with Construction opened once. What the new
// Cogs give and what may be trashed shows only in a Save written after the last
// change, so the wait for it lies between two Runs and other Scripts may play.
//
// Once more rounds bring nothing it closes: it trashes and lays once more and
// collects nothing, so that the Spare places are free for the next day. In any
// doubt it ends at once and does not come back by itself, as it trashes for
// good with nobody watching.

import { parseConstructionSave } from "../../../../parsers/construction-save";
import type { ConstructionCycleSummary } from "../../../../shared/construction/cycle-summary";
import type { ConstructionJob } from "../../../../shared/construction/due";
import { LEAST_GAIN } from "../../../../shared/construction/goal";
import {
  afterLook,
  HUNT_CLOSING_WAIT_MS,
  HUNT_JOBS,
  type HuntCounts,
  type HuntJob,
  type HuntLooked,
  huntJobs,
  type HuntReason,
  isHuntTimeUp,
  listsDifferAt,
} from "../../../../shared/construction/hunt";
import {
  HUNT_REASONS,
  huntEndText,
} from "../../../../shared/construction/hunt-words";
import type { KeptBoard } from "../../../../shared/construction/kept-board";
import { placeText } from "../../../../shared/construction/place-words";
import { constructionCogs } from "../../../../shared/construction/rules";
import type { ConstructionSettings } from "../../../../shared/construction/settings";
import { sparePlacesKeptFree } from "../../../../shared/construction/spare-places";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionHuntState } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { watchFrozen } from "../../_shared/frozen-game";
import type { NextRun, WorkEnd } from "../../define-script";
import type { After, AfterRequest, Order, OrderRequest } from "./auto-look";
import type { AutoMemory } from "./auto-memory";
import { Doubtful, lay, type LayDeps } from "./board-mode";
import { collect, noneCollected } from "./collect-mode";
import { flagsAtStart, savedAtStart } from "./cycle-parts";
import type { HuntLook, HuntLookRequest } from "./hunt-look";
import type { HuntMemory } from "./hunt-memory";
import type { Goer } from "./page-proof";
import { trash, type TrashingDeps } from "./trash-mode";
import type { TrimmedMemory } from "./trimmed-memory";
import { inConstruction } from "./way-in";

export type HuntDeps = LayDeps &
  TrashingDeps & {
    hunt: HuntMemory;
    /** Which Save is of now, and whether the formula was found off. */
    auto: Pick<AutoMemory, "isNewSave" | "state">;
    trimmed: Pick<TrimmedMemory, "count">;
    /** The Queue item's id. */
    sessionId: string;
    /** An ad-hoc Run is in no Queue, and cannot come back. */
    isQueued: boolean;
    settings: ConstructionSettings;
    /** The player started it, so it plays with its switch off too. */
    isByHand: boolean;
    /** They plan off the Bun main thread (ADR 0014). */
    look: (request: HuntLookRequest) => Promise<HuntLook>;
    order: (request: OrderRequest) => Promise<Order>;
    after: (request: AfterRequest) => Promise<After>;
    /** The Untouched board; null when the app never moved a Cog. */
    untouched: () => KeptBoard | null;
    keep: (summary: ConstructionCycleSummary) => void;
  };

/** Without `nextRunAt` the hunt is over, and so is its Queue item. */
export type HuntResult = Partial<NextRun> & {
  work: WorkEnd;
  /** The only jobs that `work` is about; all of a hunt's when left out. */
  jobs?: readonly HuntJob[];
};

const JOB_NAMES: Record<HuntJob, string> = {
  trash: "Trash",
  board: "Cog board",
  collect: "Collect",
};

const MINUTE_MS = 60_000;
/** From one look for a newer Save to the next. */
const LOOK_AGAIN_MS = MINUTE_MS;
/** So many closing Runs may Frozen Frames end. */
const MOST_FROZEN = 3;

const OTHER_MOVES = "another Run trashes, lays or collects Cogs now";

/** Nothing more is trashed today. */
class Doubt extends Error {}

/** One Run of the hunt. However it ends, nobody else moves Cogs until then.
 *  While somebody else does, it sends no input and comes back later. */
export const runCogHunt = async (deps: HuntDeps): Promise<HuntResult> => {
  const { hunt, isQueued, log, now } = deps;
  const leave = hunt.claim("hunt");
  if (leave !== null) {
    try {
      return await playRound(deps);
    } finally {
      leave();
    }
  }
  if (!isQueued) {
    const why = `${OTHER_MOVES}, so the Cog hunt did not start`;
    log("warn", why);
    return { work: { kind: "failed", why, mayTryAgain: true }, jobs: [] };
  }
  if (hunt.mover() === "hunt") {
    // Its counts are those of the hunt that plays now.
    log("info", `nothing done: ${OTHER_MOVES}`);
    return {
      nextRunAt: now() + LOOK_AGAIN_MS,
      work: { kind: "moreToday", why: OTHER_MOVES },
      jobs: [],
    };
  }
  return playRound(deps, true);
};

const playRound = async (
  given: HuntDeps,
  isBlocked = false
): Promise<HuntResult> => {
  const deps = { ...given, game: watchFrozen(given.game) };
  const { auto, hunt, log, memory, now, publish, save, settings } = deps;

  // ── How a Run ends ───────────────────────────────────────────────────────

  const ends = (
    kind: NonNullable<ConstructionHuntState["ended"]>["kind"],
    why: string,
    work: WorkEnd
  ): HuntResult => {
    const ended = { at: now(), kind, why };
    hunt.ends(ended);
    log(
      kind === "done" || kind === "notStarted" ? "info" : "warn",
      `the Cog hunt: ${huntEndText(ended)}`
    );
    return kind === "notStarted" ? { work, jobs: [] } : { work };
  };
  const doubts = (why: string): HuntResult =>
    ends("doubt", why, { kind: "failed", why, mayTryAgain: false });
  const isDone = (reason: HuntReason): HuntResult => {
    const why = HUNT_REASONS[reason];
    const { hasCollected, rounds } = hunt.counts();
    const end = ends(
      "done",
      why,
      rounds === 0 ? { kind: "nothingDue", why } : { kind: "done" }
    );
    // With little room from the start, Jewel Cogs may be left to collect.
    return hasCollected ? end : { ...end, jobs: ["trash", "board"] };
  };
  const comesBack = (why: string, ms = LOOK_AGAIN_MS): HuntResult => {
    const nextRunAt = now() + ms;
    hunt.comesBack(nextRunAt);
    return { nextRunAt, work: { kind: "moreToday", why } };
  };

  // ── Whether it may play ──────────────────────────────────────────────────

  if (!hunt.begin(deps.sessionId, now())) {
    const why = "a Cog hunt that was started later goes on in its place";
    log("info", why);
    return { work: { kind: "nothingDue", why }, jobs: [] };
  }
  const off = HUNT_JOBS.filter((job) => !settings.switches[job]);
  if ((settings.hunt !== true && !deps.isByHand) || off.length > 0) {
    const why =
      off.length > 0
        ? `it needs the switches that are off: ${off.map((job) => JOB_NAMES[job]).join(", ")}`
        : "the switch of the Cog hunt is off";
    return ends("notStarted", why, { kind: "nothingDue", why });
  }

  if (isBlocked) {
    const { closing } = hunt.counts();
    if (closing !== null && !isHuntTimeUp(hunt.counts(), now())) {
      // The other Run changes the game, so the wait for a Save begins anew.
      hunt.count({ closing: { ...closing, since: now() } });
    }
    return waitFor("theOtherRun", deps, { comesBack, ends });
  }

  // ── The Save ─────────────────────────────────────────────────────────────

  const latest = save.latest();
  const saved = latest === null ? null : parseConstructionSave(latest.save);
  const builtAt = latest === null ? 0 : memory.builtAt(latest);
  const known = saved === null ? null : memory.now(saved, builtAt);
  // The Save the app started with can be from before what it did last.
  const isOfNow = latest !== null && auto.isNewSave(builtAt);
  if (
    saved === null ||
    known === null ||
    !isOfNow ||
    memory.pending() !== null ||
    builtAt <= memory.shownFrom()
  ) {
    return waitFor("aSave", deps, { comesBack, ends });
  }
  if (saved.open === false) {
    const why = "the character played last cannot open Construction yet";
    return ends("notStarted", why, { kind: "nothingDue", why });
  }

  // ── The look ─────────────────────────────────────────────────────────────

  const roundStart = now();
  const { goal, switches } = settings;
  const asOf = {
    receivedAt: latest!.lastUpdated ?? latest!.receivedAt,
    trimmedSlots: deps.trimmed.count(),
    untouched: deps.untouched(),
  };
  let look: HuntLook;
  try {
    look = await deps.look({ ask: "hunt", ...known, ...asOf, goal, switches });
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      hunt.stops();
      throw error;
    }
    return doubts(`nothing could be planned: ${errorMessage(error)}`);
  }
  const { plan } = look;
  if (plan === null || "failed" in plan) {
    return doubts(
      `nothing could be planned${plan === null ? "" : `: ${plan.failed}`}`
    );
  }
  const keptFree = sparePlacesKeptFree(saved.daily);
  if (saved.open === null || keptFree === null) {
    return doubts(
      saved.open === null
        ? "the Save does not say whether the character played last can open Construction"
        : "the Save does not say how many Spare places to keep free"
    );
  }
  if (auto.state()?.formulaOff != null) {
    return doubts(
      "Construction Auto found the totals in the game not to be those of the rules"
    );
  }
  const { cogs } = constructionCogs(known.save);
  const goers = look.lists[0]!.places.map((place): Goer => ({
    place,
    cog: cogs[known.layout[place]!]!,
  }));
  const differ = listsDifferAt(look.lists);
  if (differ.length > 0) {
    const named = differ.map(
      (place) =>
        `${cogs[known.layout[place]!]?.name ?? "a Cog"} on ${placeText(place)}`
    );
    return doubts(
      `not every Cog board goal lets the same Cogs go: ${named.join("; ")}`
    );
  }

  // ── What this Run does ───────────────────────────────────────────────────

  const looked: HuntLooked = {
    isGain: plan.drags.length > 0 && plan.gain >= LEAST_GAIN,
    room: look.due.collect.free.atLeast + goers.length - keptFree,
    now: now(),
  };
  const counts: HuntCounts = afterLook(hunt.counts(), looked);
  hunt.count(counts);
  const { closing } = counts;
  const jobs = huntJobs(counts, {
    isGain: looked.isGain,
    trashable: goers.length,
  });
  if (jobs.board && look.totalsUnknown !== null) {
    return doubts(
      `the totals cannot be checked: the Save does not say ${look.totalsUnknown}`
    );
  }
  if (closing !== null) {
    log(
      "info",
      `the Cog hunt collects no more: ${HUNT_REASONS[closing.reason]}`
    );
    if (!jobs.trash && !jobs.board) {
      return isDone(closing.reason);
    }
  }

  // ── The round ────────────────────────────────────────────────────────────

  const played: ConstructionJob[] = [];
  const gone = { trashed: 0 };
  const laid = { drags: 0, lost: 0 };
  const taken = noneCollected();
  let totalsOff: ConstructionCycleSummary["off"] = [];
  const does = (job: HuntJob): void => {
    hunt.does(job);
    played.push(job);
  };
  const collected = (): number =>
    taken.byMaker.reduce((sum, n) => sum + n, taken.jewel + taken.unknown);

  const layBoard = async (inside: typeof deps): Promise<void> => {
    const is = memory.since(known);
    if (is === null) {
      throw new Doubt("where the Cogs lie is not known after the trashing");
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
    } catch (error) {
      if (error instanceof Doubtful) {
        totalsOff = error.doubt.off;
        memory.distrust(now());
        if (totalsOff.length > 0) {
          publish({ at: now(), drags: laid.drags, off: totalsOff });
        }
      }
      throw error;
    }
    publish({ at: now(), drags: laid.drags, off: [] });
  };

  let ended: ConstructionCycleSummary["ended"] = "done";
  let why: string | null = null;
  let stop: unknown = null;
  hunt.count({ startedAt: counts.startedAt ?? now(), collectedLast: null });
  try {
    await inConstruction(deps, async (inside) => {
      if (jobs.trash) {
        does("trash");
        const { end } = await trash(inside, known, goers, gone);
        if (end === "doubt") {
          throw new Doubt(
            "a Cog to trash does not show what the Save says of it"
          );
        }
      }
      if (jobs.board) {
        does("board");
        await layBoard(inside);
      }
      if (jobs.collect) {
        does("collect");
        // By the newest Save: what that one shows is not remembered any longer.
        const newest = parseConstructionSave(save.latest()!.save) ?? saved;
        await collect(inside, newest, keptFree, taken);
      }
    });
  } catch (error) {
    why = errorMessage(error);
    if (error instanceof OperationCancelledError) {
      ended = "stopped";
      stop = error;
    } else {
      ended = error instanceof FrozenFrames ? "frozen" : "failed";
    }
  }

  // ── What it leaves ───────────────────────────────────────────────────────

  const didSomething = gone.trashed + laid.drags + collected() > 0;
  hunt.count({
    rounds: counts.rounds + Number(didSomething),
    hasNewCogs: collected() > 0,
    // One that broke off does not tell that none waits.
    collectedLast: ended === "done" && jobs.collect ? collected() : null,
    hasCollected: counts.hasCollected || (ended === "done" && jobs.collect),
    closing: closing && {
      ...closing,
      since: now(),
      isLaid: closing.isLaid || (ended === "done" && laid.drags > 0),
    },
  });
  let after: After | null = null;
  if (stop === null) {
    const is = memory.since(known);
    try {
      after = await deps.after({
        ask: "after",
        save: is?.save ?? saved,
        layout: is?.layout ?? null,
        ...asOf,
        receivedAt: now(),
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
  if (didSomething || ended !== "done") {
    deps.keep({
      start: roundStart,
      end: now(),
      ended,
      why: ended === "stopped" ? null : why,
      asked: [...HUNT_JOBS],
      jobs: played,
      failed: ended === "failed" ? played.slice(-1) : [],
      hunt: {
        round: hunt.counts().rounds,
        withoutGain: counts.withoutGain,
        closing: closing?.reason ?? null,
      },
      goal,
      weights: plan.weights,
      measured: plan.measured,
      screen: null,
      rates: look.rates && {
        before: look.rates.now,
        after: after?.rates?.now ?? null,
        planned: plan.planned,
        untouched: look.rates.untouched,
      },
      ...laid,
      off: totalsOff,
      collected: taken,
      trashed: gone.trashed,
      freeSpares: after?.due.collect.free.atLeast ?? null,
      finished: [],
      paid: [],
      missingSalts: [],
      fullHeld: [],
      flags: flagsAtStart(saved, look.fills),
      opened: [],
      saved: savedAtStart(saved, look.fills),
      leaves: after?.fills ?? null,
    });
  }
  if (stop !== null) {
    hunt.stops();
    throw stop;
  }
  if (ended === "failed") {
    return doubts(why!);
  }
  if (ended === "frozen") {
    const wait = hunt.frozenMinutes() * MINUTE_MS;
    if (hunt.frozenClosing() >= MOST_FROZEN) {
      return ends("notCleaned", why!, {
        kind: "failed",
        why: why!,
        mayTryAgain: false,
      });
    }
    return comesBack(why!, wait);
  }
  hunt.isThawed();
  const did = `${gone.trashed} Cogs trashed, ${laid.drags} drags, ${taken.jewel} Jewel Cogs and ${collected() - taken.jewel} others collected`;
  log(
    "info",
    `the Hunt round is over: ${did}; ${counts.withoutGain} rounds in a row without gain`
  );
  // After a laying one more Run trashes what came off the board.
  const isOver =
    closing !== null && (closing.isLaid || !hunt.counts().closing!.isLaid);
  return isOver
    ? isDone(closing.reason)
    : comesBack(`${did}. It goes on by a Save that shows it`);
};

const WAITS = {
  aSave: {
    why: "it waits for a Save that shows where the Cogs lie now",
    notStarted: "no Save came that shows where the Cogs lie",
    notCleaned: `no newer Save came within ${HUNT_CLOSING_WAIT_MS / MINUTE_MS} minutes`,
  },
  theOtherRun: {
    why: OTHER_MOVES,
    notStarted: `${OTHER_MOVES}, and the time of the hunt is over`,
    notCleaned: `${OTHER_MOVES}, and the time of the hunt is over`,
  },
} as const;

/** No Save yet shows the last change, or another Run moves Cogs: no input, and
 *  another look soon. */
const waitFor = (
  what: keyof typeof WAITS,
  { hunt, log, now }: Pick<HuntDeps, "hunt" | "log" | "now">,
  {
    comesBack,
    ends,
  }: {
    comesBack: (why: string) => HuntResult;
    ends: (
      kind: "notCleaned" | "notStarted",
      why: string,
      work: WorkEnd
    ) => HuntResult;
  }
): HuntResult => {
  const counts = hunt.counts();
  if (counts.closing === null && isHuntTimeUp(counts, now())) {
    if (counts.startedAt === null) {
      const why = WAITS[what].notStarted;
      return ends("notStarted", why, {
        kind: "failed",
        why,
        mayTryAgain: true,
      });
    }
    hunt.count({ closing: { reason: "time", since: now(), isLaid: false } });
  }
  const { closing } = hunt.counts();
  if (closing !== null && now() >= closing.since + HUNT_CLOSING_WAIT_MS) {
    const why = WAITS[what].notCleaned;
    return ends("notCleaned", why, { kind: "failed", why, mayTryAgain: false });
  }
  const { why } = WAITS[what];
  log("info", `nothing done: ${why}`);
  return { ...comesBack(why), jobs: [] };
};
