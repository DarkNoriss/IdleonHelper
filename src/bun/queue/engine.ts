import { errorMessage } from "../../shared/error-message";
import type { NewFreezeNotice } from "../../shared/freeze";
import type {
  EngineState,
  QueueItem,
  QueueSnapshot,
  ScriptMap,
} from "../../types/scripts";
import type { WatchedRun } from "../freeze/freeze-check";
import type { BackInPlay } from "../freeze/queue-block";
import type { GameRun, GameRunOptions, RunBinding } from "../game/game-run";
import type { ProbeRun } from "../game/index";
import {
  callProbe,
  isInputProbe,
  type ProbeOp,
  type ProbeOptions,
} from "../game/probe";
import { isCancellation } from "../game/protocol";
import {
  type ExitCleanup,
  nextRunAtOf,
  type ScriptContext,
  type ScriptDescriptor,
} from "../scripts/define-script";
import { OperationCancelledError } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { type RunContextStore, runContext } from "../utils/run-context";
import { createRunAsks, type RunAsk, type RunEnd } from "./run-asks";

/** What the engine needs from the app: Games for Runs, the view, transcripts. */
export type QueueEngineDeps = {
  /** Opens the Game of one Run (Queue or ad hoc). */
  openRun: (run?: Partial<RunBinding>, options?: GameRunOptions) => GameRun;
  /** Opens the Game of one Probe's ad-hoc Run (ADR 0006), maybe on a saved Frame. */
  openProbeRun: (options: ProbeOptions) => ProbeRun;
  /** Publishes the Queue to the view. */
  emit: (snapshot: QueueSnapshot) => void;
  /** Tells the player about a Queue item that ended because the game froze. */
  addNotice: (notice: NewFreezeNotice) => void;
  /** Whether the Queue is blocked: no Run of it starts until `goOn`. */
  isBlocked: () => boolean;
  /** Whether an item waits for whoever plans the day (ADR 0093): then it runs
   *  only when it is asked for with `runNext`. Call `goOn` when that ends. */
  isHeld?: (item: QueueItem) => boolean;
  /** Whether whoever plans the day still has Runs to ask for: the next one can
   *  come at any moment, also of an item that is not due. */
  isDayPlaying?: () => boolean;
  /** The player resumed the Queue: on a Blocked Queue that means to go on with
   *  whoever is in play (#461). */
  onResume?: () => void;
  /** The player paused the Queue. */
  onPause?: () => void;
  /** The player emptied the Queue, by ×, "clear all" or panic; not when its
   *  last item ended by itself. */
  onEmptied?: () => void;
  /** The player pressed "clear all", whether an item still runs or not. */
  onCleared?: () => void;
  /** The player took an item out (×), not the app, or ends an Auto with a last
   *  Run; the snapshot without it, or with its last args, is emitted after
   *  this. */
  onRemoved?: (item: QueueItem) => void;
  /** Panic, before anything is stopped: what puts items into the Queue stops
   *  doing it. */
  onPanic?: () => void;
  /** An item left the Queue because its Run failed; the snapshot without it
   *  is emitted after this. */
  onFailedOut?: (itemId: string) => void;
  /** Told of the end of every Run of a Script, ad-hoc ones too, before
   *  whoever asked for it; with the args that the Run started with. */
  onRunEnded?: (run: {
    scriptId: string;
    args: readonly unknown[];
    jobs?: readonly string[] | undefined;
    /** By our clock: it can be of the Game day before its end's. */
    startedAt: number;
    end: RunEnd;
  }) => void;
  /**
   * Puts the Run of a Queue item under the Freeze check (#459); called inside
   * the Run's context. An ad-hoc Run and a Probe never are. Without it no Run is.
   */
  watchRun?: (run: GameRun) => WatchedRun;
  /** Writes a Run's start and end into its Queue item's transcript. */
  transcript: {
    begin: (ctx: RunContextStore, args: unknown[]) => void;
    end: (
      ctx: RunContextStore,
      outcome: "completed" | "failed" | "cancelled",
      error?: string
    ) => void;
    /** The folder of a Queue item's Kept Frames, beside its transcript. */
    keptFrameDir?: (runId: string) => string;
  };
};

type ScriptResolver = {
  resolve: (scriptId: keyof ScriptMap) =>
    | {
        name: string;
        recurring: boolean;
        intervalFromArgs?: (args: unknown[]) => number;
        descriptor: ScriptDescriptor;
      }
    | undefined;
};

export type QueueEngine = ReturnType<typeof createQueueEngine>;

/** An ad-hoc Run (outside the Queue): a script's, a Probe's or the app's own. */
type AdhocRun = {
  run: GameRun;
  scriptId: string;
  scriptName: string;
  probe: boolean;
  /** The app's own work (`runOwn`): a freeze does not cut it off. */
  own?: true;
  /** Resolves once the Run has ended. */
  ended: Promise<void>;
};

/** Thrown to whoever asks for an ad-hoc Run or an input Probe while the game
 *  is being restarted (#457). */
export class AdhocRefusedError extends Error {
  readonly code = "adhoc-refused";
  constructor() {
    super("no ad-hoc Run or input Probe until the game is back in play");
    this.name = "AdhocRefusedError";
  }
}

/** Why a Run was cut off: see `cutOff`. */
type CutOff = {
  readonly frozeAt: number;
  readonly isLast: boolean;
};

/** How a piece of work ended, kept until it is known what that counts for. */
type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

const settle = async <T>(work: () => Promise<T>): Promise<Settled<T>> => {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return { ok: false, error };
  }
};

/** An Auto's Queue item from before the app start. */
export type ReturnedItem = Pick<QueueItem, "itemId" | "args"> & {
  scriptId: string;
};

const howEnded = (
  outcome: Settled<unknown>
): "completed" | "failed" | "cancelled" => {
  if (outcome.ok) {
    return "completed";
  }
  return isCancellation(outcome.error) ? "cancelled" : "failed";
};

/** What `/status` lists for an ad-hoc Run. */
export type AdhocRunInfo = Pick<AdhocRun, "scriptId" | "scriptName"> & {
  itemId: string;
  probe: boolean;
};

/** Runs the exit cleanups a Run left registered, each on its own, until the
 *  Run is cut off; never throws. */
const runCleanups = async (
  scriptName: string,
  run: GameRun,
  cleanups: ReadonlySet<ExitCleanup>,
  isCutOff: () => boolean
): Promise<void> => {
  if (cleanups.size === 0 || isCutOff()) {
    return;
  }
  if (run.cleanup === null) {
    logger.warn(
      `queue: ${scriptName} left ${cleanups.size} exit cleanup(s) and its Game has no cleanup Game`
    );
    return;
  }
  for (const cleanup of cleanups) {
    if (isCutOff()) {
      return;
    }
    try {
      await cleanup(run.cleanup);
    } catch (error) {
      logger.error(
        `queue: ${scriptName} exit cleanup failed - ${errorMessage(error)}`
      );
    }
  }
};

/** Tells a Script something; what it throws is only logged. */
const tell = (
  { name }: ScriptDescriptor,
  what: string,
  call: () => void
): void => {
  try {
    call();
  } catch (error) {
    logger.error(`queue: ${name} did not ${what} - ${errorMessage(error)}`);
  }
};

export const createQueueEngine = (deps: QueueEngineDeps) => {
  let engineState: EngineState = "idle";
  let queue: QueueItem[] = [];
  let resolver: ScriptResolver | null = null;
  let currentRun: GameRun | null = null;
  /** Resolves once the Queue's Run in progress has its outcome. */
  let currentRunEnded: Promise<void> = Promise.resolve();
  /**
   * The Runs cut off because the game froze, with when it froze. This note
   * decides their outcome, not what the Script threw or returned (#457).
   */
  const cutOffs = new WeakMap<GameRun, CutOff>();
  /** The Runs whose Script has completed, while they are still ending. */
  const completed = new WeakSet<GameRun>();
  /** Those that `cutOff` spared: their own outcome counts, but the game may
   *  be frozen, so their exit cleanups send nothing. */
  const spared = new WeakSet<GameRun>();
  /** While the game is being restarted: no ad-hoc Run, no input Probe. */
  let adhocRefused = false;
  /** With what the game came back while the cut-off Run was still ending. */
  const backUntold: (BackInPlay | null)[] = [];
  /** Ad-hoc Runs by id, for status, cancel and panic. */
  const adhocRuns = new Map<string, AdhocRun>();
  /** Queue items whose next Run is recorded, with the Recording folder. */
  const recordTo = new Map<string, string>();
  /** Queue items whose last Run asked to come back (ADR 0012). */
  const comingBack = new Set<string>();
  /** Who asked for an item's next Run, and for which of its jobs (#671). */
  const asks = createRunAsks();
  let scriptRegistry: Map<string, ScriptDescriptor> = new Map();
  let tickScheduled = false;
  let tickTimer: NodeJS.Timeout | null = null;

  const buildSnapshot = (): QueueSnapshot => ({
    engineState,
    runningItem: queue.find((i) => i.status === "running") ?? null,
    queue: [...queue],
  });

  const emit = (): void => {
    deps.emit(buildSnapshot());
  };

  /** Whether a Queue item is an Auto's, which an app start brings back. */
  const isAuto = ({
    scriptId,
    args,
  }: {
    scriptId: string;
    args: unknown[];
  }): boolean => scriptRegistry.get(scriptId)?.isAuto?.(args) === true;

  /** Whether an item runs once its time has come. */
  const canStart = (i: QueueItem): boolean =>
    i.status === "queued" &&
    i.waitsForSave !== true &&
    (asks.isAsked(i.itemId) || deps.isHeld?.(i) !== true);

  /**
   * What comes between an item's Run in progress and its own next one at `at`;
   * null when nothing does. The item goes behind the others when it comes back,
   * so one that is due by then runs first. One that waits for a Save after an
   * app start has no turn yet.
   */
  const beforeNextRun = (
    item: QueueItem,
    isAskedFor: boolean,
    at: number
  ): string | null => {
    if (!queue.includes(item) || !isAuto(item)) {
      return "it does not run again by itself";
    }
    if (
      isAskedFor ||
      asks.isAsked(item.itemId) ||
      deps.isHeld?.(item) === true ||
      deps.isDayPlaying?.() === true
    ) {
      return "the Daily plan is not over";
    }
    const by = Math.max(at, Date.now());
    const other = queue.find(
      (i) => i !== item && i.waitsForSave !== true && i.nextRunAt <= by
    );
    return other === undefined
      ? null
      : `${other.scriptName} has its turn before it`;
  };

  const tellRemoved = (): void =>
    asks.tellRemoved((id) => queue.some((i) => i.itemId === id));

  /** Moves an item of the Queue to that place in line. */
  const moveTo = (item: QueueItem, place: number): void => {
    queue.splice(queue.indexOf(item), 1);
    queue.splice(place, 0, item);
  };

  const clearTickTimer = (): void => {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
  };

  const scheduleTick = (): void => {
    if (tickScheduled) {
      return;
    }
    tickScheduled = true;
    queueMicrotask(() => {
      tickScheduled = false;
      tick().catch((error) => {
        logger.error(`queue: tick error - ${errorMessage(error)}`);
      });
    });
  };

  /** Tells the app of an end; what it throws is only logged. */
  const tellEnded: NonNullable<QueueEngineDeps["onRunEnded"]> = (ended) => {
    try {
      deps.onRunEnded?.(ended);
    } catch (error) {
      logger.error(
        `queue: a Run's end was not taken in - ${errorMessage(error)}`
      );
    }
  };

  const tick = async (): Promise<void> => {
    clearTickTimer();
    // Also a Run that a pause cancelled is in progress until it has ended: a
    // second one beside it would play the game at the same time (#684).
    if (engineState === "paused" || currentRun !== null || deps.isBlocked()) {
      return;
    }

    const now = Date.now();
    const readyIndex = queue.findIndex(
      (i) => canStart(i) && i.nextRunAt <= now
    );

    if (readyIndex === -1) {
      const future = queue
        .filter(canStart)
        .map((i) => i.nextRunAt - now)
        .sort((a, b) => a - b)[0];
      if (future !== undefined && future > 0) {
        tickTimer = setTimeout(() => {
          tick().catch((error) => {
            logger.error(`queue: tick error - ${errorMessage(error)}`);
          });
        }, future);
      }
      return;
    }

    const item = queue[readyIndex]!;
    const descriptor = scriptRegistry.get(item.scriptId);
    if (!descriptor) {
      logger.error(`queue: no descriptor for ${item.scriptId}, dropping item`);
      queue.splice(readyIndex, 1);
      emit();
      tellRemoved();
      scheduleTick();
      return;
    }

    item.status = "running";
    engineState = "running";
    // One Game per Run, bound to the Queue item's id and cancellation. Only the
    // next Run of an item asked to record is recorded.
    const recordFolder = recordTo.get(item.itemId);
    recordTo.delete(item.itemId);
    const ask = asks.take(item.itemId);
    // New args given meanwhile are for the next Run.
    const { args } = item;
    const startedAt = Date.now();
    let end: RunEnd | null = null;
    const run = deps.openRun(
      { runId: item.itemId },
      recordFolder === undefined ? {} : { recordTo: recordFolder }
    );
    currentRun = run;
    const ended = Promise.withResolvers<void>();
    currentRunEnded = ended.promise;
    emit();
    logger.log(
      `queue: running ${item.scriptName}${ask?.jobs ? `, only ${ask.jobs.join(", ")}` : ""}`
    );
    asks.tellStarted(ask);

    try {
      const outcome = await settle(() =>
        executeRun(item, descriptor, run, {
          watchRun: deps.watchRun,
          jobs: ask?.jobs,
          beforeNextRun: (at) => beforeNextRun(item, ask !== null, at),
        })
      );
      const cut = cutOffs.get(run);
      const place = queue.indexOf(item);
      if (cut !== undefined) {
        finalizeCutOff(item, descriptor, cut);
        end = { how: "cut-off", startsOver: queue.includes(item) };
      } else if (outcome.ok) {
        logger.log(`queue: completed ${item.scriptName}`);
        finalizeItem(item, {
          cancelled: false,
          errorMessage: null,
          nextRunAt: nextRunAtOf(outcome.value),
        });
        end = { how: "completed", result: outcome.value };
      } else if (isCancellation(outcome.error)) {
        logger.log(`queue: cancelled ${item.scriptName}`);
        finalizeItem(item, { cancelled: true, errorMessage: null });
        end = { how: "cancelled", runsAgain: queue.includes(item) };
      } else {
        const message = errorMessage(outcome.error);
        logger.error(`queue: failed ${item.scriptName} - ${message}`);
        finalizeItem(item, { cancelled: false, errorMessage: message });
        end = { how: "failed", error: message };
        if (!queue.includes(item)) {
          deps.onFailedOut?.(item.itemId);
        }
      }
      asks.keep(item.itemId, ask, end);
      // It keeps the place it was given when it was asked for. After a freeze
      // it stands in its place already.
      if (
        cut === undefined &&
        queue.includes(item) &&
        asks.isAsked(item.itemId)
      ) {
        item.nextRunAt = Date.now();
        moveTo(item, place);
      }
    } finally {
      currentRun = null;
      for (const back of backUntold.splice(0)) {
        tellScripts(back);
      }
      if (engineState === "running") {
        engineState = "idle";
      }
      if (end !== null) {
        tellEnded({
          scriptId: item.scriptId,
          args,
          jobs: ask?.jobs,
          startedAt,
          end,
        });
      }
      emit();
      if (end !== null) {
        asks.tell(ask, end);
      }
      tellRemoved();
      scheduleTick();
      ended.resolve();
    }
  };

  /**
   * Runs a script on its Game inside the Run's context, writing the Run's
   * transcript; returns what the script returned and rethrows what it threw.
   * A Run that was cut off ends as cancelled, whatever its script did.
   * With `watchRun` it is under the Freeze check; `jobs` are the only ones
   * this Run was asked for, if it was.
   * A recorded Run's Recording is flushed before this returns.
   */
  const executeRun = async (
    item: Pick<QueueItem, "itemId" | "scriptId" | "scriptName" | "args">,
    descriptor: ScriptDescriptor,
    run: GameRun,
    {
      watchRun,
      jobs,
      beforeNextRun,
    }: Pick<QueueEngineDeps, "watchRun"> &
      Pick<RunAsk, "jobs"> &
      Pick<ScriptContext, "beforeNextRun"> = {}
  ): Promise<unknown> => {
    const cleanups = new Set<ExitCleanup>();
    try {
      return await inTranscript(item, async () => {
        const watched = watchRun?.(run);
        const outcome = await settle(() =>
          descriptor.run({
            token: run.token,
            game: watched?.game ?? run.game,
            save: run.save,
            args: item.args,
            jobs,
            beforeNextRun,
            onExit: (cleanup) => {
              cleanups.add(cleanup);
              return () => cleanups.delete(cleanup);
            },
          })
        );
        if (outcome.ok) {
          completed.add(run);
        }
        // What the end counts for, and whether the cleanups may send input, is
        // known only once no Freeze check is going on.
        await watched?.ended(howEnded(outcome));
        const isCutOff = () => cutOffs.has(run);
        await runCleanups(
          item.scriptName,
          run,
          cleanups,
          () => isCutOff() || spared.has(run)
        );
        if (isCutOff()) {
          throw new OperationCancelledError();
        }
        if (!outcome.ok) {
          throw outcome.error;
        }
        const { value } = outcome;
        tell(descriptor, "keep its result", () =>
          descriptor.onCompleted?.(value, { itemId: item.itemId })
        );
        return value;
      });
    } finally {
      if (run.recording !== undefined) {
        try {
          await run.saved();
          logger.log(`queue: recorded ${item.scriptName} to ${run.recording}`);
        } catch (error) {
          logger.error(
            `queue: recording ${item.scriptName} failed - ${errorMessage(error)}`
          );
        }
      }
    }
  };

  /** Runs work inside a Run's context, writing its transcript; rethrows. */
  const inTranscript = <T>(
    item: Pick<QueueItem, "itemId" | "scriptName" | "args"> & {
      scriptId: string;
    },
    work: () => Promise<T>
  ): Promise<T> => {
    const { keptFrameDir } = deps.transcript;
    const ctxStore: RunContextStore = {
      runId: item.itemId,
      scriptId: item.scriptId,
      scriptName: item.scriptName,
      startedAt: Date.now(),
      ...(keptFrameDir && { keptFrameDir: () => keptFrameDir(item.itemId) }),
    };
    return runContext.run(ctxStore, async () => {
      deps.transcript.begin(ctxStore, item.args);
      try {
        const result = await work();
        deps.transcript.end(ctxStore, "completed");
        return result;
      } catch (err) {
        const cancelled = isCancellation(err);
        deps.transcript.end(
          ctxStore,
          cancelled ? "cancelled" : "failed",
          cancelled ? undefined : errorMessage(err)
        );
        throw err;
      }
    });
  };

  /** The Run that is not a Probe in progress: the Queue's, else an ad-hoc one. */
  const nonProbeRunId = (): string | null =>
    queue.find((i) => i.status === "running")?.itemId ??
    [...adhocRuns].find(([, a]) => !a.probe)?.[0] ??
    null;

  type FinalizeOutcome = {
    cancelled: boolean;
    errorMessage: string | null;
    /** When the completed Run asked to run again (ADR 0012). */
    nextRunAt?: number;
  };

  const finalizeItem = (item: QueueItem, outcome: FinalizeOutcome): void => {
    const index = queue.indexOf(item);
    // Removed (or stopped by panic) while it ran: it does not come back.
    if (index === -1) {
      comingBack.delete(item.itemId);
      return;
    }
    if (outcome.nextRunAt !== undefined) {
      // The Run asked to come back: the same item (same id, same transcript)
      // waits until then, and other items run in between.
      // It goes behind the other items, so one that came due while it ran
      // runs before it, even when it comes back at once (#267, ADR 0012).
      comingBack.add(item.itemId);
      item.status = "queued";
      item.nextRunAt = outcome.nextRunAt;
      item.lastError = undefined;
      queue.splice(index, 1);
      queue.push(item);
    } else if (
      outcome.cancelled &&
      (comingBack.has(item.itemId) || isAuto(item))
    ) {
      // Cancelled by pause mid-Run, an Auto or after an earlier Run asked to
      // come back: run again once the Queue resumes.
      item.status = "queued";
      item.nextRunAt = Date.now();
    } else if (item.recurring && item.intervalMs !== undefined) {
      item.status = "queued";
      // Cancelled (via remove or pause): re-run ASAP on next tick.
      // Natural completion or error: schedule next cycle at now + interval.
      item.nextRunAt = outcome.cancelled
        ? Date.now()
        : Date.now() + item.intervalMs;
      item.lastError = outcome.errorMessage ?? undefined;
    } else {
      comingBack.delete(item.itemId);
      queue.splice(index, 1);
    }
  };

  const tellIfEmptied = (): void => {
    if (queue.length === 0) {
      deps.onEmptied?.();
    }
  };

  /** Notes a Run as cut off and cancels it; a second note changes nothing. */
  const cutOffRun = (run: GameRun, cut: CutOff): void => {
    if (!cutOffs.has(run)) {
      cutOffs.set(run, cut);
      run.cancel();
    }
  };

  /**
   * The outcome of a Queue item whose Run was cut off: the same item first in
   * line when its Script starts over, or the last with `isLast`; else out of
   * the Queue with a notice.
   */
  const finalizeCutOff = (
    item: QueueItem,
    descriptor: ScriptDescriptor,
    { frozeAt, isLast }: CutOff
  ): void => {
    logger.log(`queue: cut off ${item.scriptName}, the game froze`);
    const index = queue.indexOf(item);
    const startsOver =
      index !== -1 && descriptor.startsOver?.(item.args) === true;
    tell(descriptor, "clear its state", () =>
      descriptor.onCutOff?.(item.args, { itemId: item.itemId, startsOver })
    );
    if (index === -1) {
      // The player stopped it meanwhile.
      comingBack.delete(item.itemId);
      return;
    }
    queue.splice(index, 1);
    if (startsOver) {
      item.status = "queued";
      item.nextRunAt = Date.now();
      item.lastError = undefined;
      if (isLast) {
        queue.push(item);
      } else {
        queue.unshift(item);
      }
      logger.log(
        `queue: ${item.scriptName} starts over, ${isLast ? "last" : "first"} in line`
      );
      return;
    }
    comingBack.delete(item.itemId);
    logger.warn(
      `queue: ${item.scriptName} ended because the game froze; it does not start over`
    );
    deps.addNotice({
      kind: "ended",
      scriptName: item.scriptName,
      frozeAt,
      ...(descriptor.cutOffNote === undefined
        ? {}
        : { note: descriptor.cutOffNote }),
    });
  };

  /**
   * Tells every Script with what the game came back. When it is not known
   * whether it is another start of the game, it counts as one: a fact dropped
   * for nothing is read again, a wrong one kept would be acted on.
   */
  const tellScripts = (back: BackInPlay | null): void => {
    for (const script of scriptRegistry.values()) {
      if (back?.isRestarted !== false) {
        tell(script, "forget the game", () => script.onGameRestarted?.());
      }
      tell(script, "take the character", () =>
        script.onCharacterBack?.(back?.character ?? "unknown")
      );
    }
  };

  return {
    registerScripts: (scripts: ScriptDescriptor[]): void => {
      scriptRegistry = new Map(scripts.map((s) => [s.id, s]));
      resolver = {
        resolve: (scriptId) => {
          const descriptor = scriptRegistry.get(scriptId);
          if (!descriptor) {
            return undefined;
          }
          return {
            name: descriptor.name,
            recurring: descriptor.recurring,
            intervalFromArgs: descriptor.intervalFromArgs,
            descriptor,
          };
        },
      };
    },

    isAuto,

    /**
     * An app start (#673, ADR 0091): puts the Autos that were on back into the
     * Queue as the same items, and pauses it if it was paused. Each waits until
     * `releaseReturned`, also when it is asked to run next. Returns the ids of
     * those that this build has no Auto for.
     */
    restore: (
      items: readonly ReturnedItem[],
      { isPaused }: { isPaused: boolean }
    ): string[] => {
      const unknown: string[] = [];
      if (isPaused) {
        engineState = "paused";
        logger.log("queue: paused, as it was before the app start");
      }
      for (const { itemId, scriptId, args } of items) {
        const descriptor = scriptRegistry.get(scriptId);
        if (
          !descriptor ||
          !isAuto({ scriptId, args }) ||
          queue.some((i) => i.itemId === itemId)
        ) {
          logger.warn(`queue: ${scriptId} (${itemId}) cannot be brought back`);
          unknown.push(itemId);
          continue;
        }
        const now = Date.now();
        queue.push({
          itemId,
          scriptId: descriptor.id as keyof ScriptMap,
          scriptName: descriptor.name,
          args,
          enqueuedAt: now,
          nextRunAt: now,
          recurring: false,
          status: "queued",
          waitsForSave: true,
        });
        logger.log(
          `queue: ${descriptor.name} is back (${itemId}); it waits for a new Save`
        );
      }
      emit();
      return unknown;
    },

    /** A Save that the game wrote after the app start is there: what `restore`
     *  brought back may run. */
    releaseReturned: (): void => {
      const returned = queue.filter((i) => i.waitsForSave);
      if (returned.length === 0) {
        return;
      }
      for (const item of returned) {
        delete item.waitsForSave;
      }
      logger.log("queue: a new Save is there, the returned Autos may run");
      emit();
      scheduleTick();
    },

    /** `options.recordTo` records the item's next Run into that folder;
     *  `options.itemId` is a new id by the caller, who has to know it first. */
    enqueue: (
      scriptId: keyof ScriptMap,
      args: unknown[],
      options: { recordTo?: string; itemId?: string } = {}
    ): { itemId: string } => {
      if (!resolver) {
        throw new Error("Queue engine: script resolver not configured");
      }
      const meta = resolver.resolve(scriptId);
      if (!meta) {
        throw new Error(`Queue engine: unknown scriptId "${String(scriptId)}"`);
      }

      const now = Date.now();
      const recurring = meta.recurring;
      const intervalMs =
        recurring && meta.intervalFromArgs
          ? meta.intervalFromArgs(args)
          : undefined;

      const item: QueueItem = {
        itemId: options.itemId ?? crypto.randomUUID(),
        scriptId,
        scriptName: meta.name,
        args,
        enqueuedAt: now,
        nextRunAt: now,
        recurring,
        intervalMs,
        status: "queued",
      };

      if (options.recordTo !== undefined) {
        recordTo.set(item.itemId, options.recordTo);
      }
      queue.push(item);
      logger.log(`queue: enqueued ${meta.name} (${item.itemId})`);
      emit();
      scheduleTick();
      return { itemId: item.itemId };
    },

    /**
     * Runs a script at once outside the Queue (dev command server, authoring
     * bench), with its own Game. It does not wait for or block the Queue, so
     * its input may interleave with a running Queue item's. Cancel it with
     * `remove(itemId)`. Throws `AdhocRefusedError` while the game restarts.
     */
    runAdhoc: (
      scriptId: keyof ScriptMap,
      args: unknown[],
      options: { recordTo?: string } = {}
    ): { itemId: string } => {
      const descriptor = scriptRegistry.get(scriptId);
      if (!descriptor) {
        throw new Error(`Queue engine: unknown scriptId "${String(scriptId)}"`);
      }
      if (adhocRefused) {
        throw new AdhocRefusedError();
      }
      const run = deps.openRun(undefined, options);
      const ended = Promise.withResolvers<void>();
      adhocRuns.set(run.runId, {
        ended: ended.promise,
        run,
        scriptId,
        scriptName: descriptor.name,
        probe: false,
      });
      logger.log(`queue: running ${descriptor.name} ad hoc (${run.runId})`);
      const item = {
        itemId: run.runId,
        scriptId,
        scriptName: descriptor.name,
        args,
      };
      const startedAt = Date.now();
      let end: RunEnd;
      executeRun(item, descriptor, run)
        .then((result) => {
          end = { how: "completed", result };
          logger.log(`queue: completed ad-hoc ${descriptor.name}`);
        })
        .catch((error: unknown) => {
          end = isCancellation(error)
            ? { how: "cancelled", runsAgain: false }
            : { how: "failed", error: errorMessage(error) };
          logger.error(
            `queue: ad-hoc ${descriptor.name} ended - ${errorMessage(error)}`
          );
        })
        .finally(() => {
          if (cutOffs.has(run)) {
            tell(descriptor, "clear its state", () =>
              descriptor.onCutOff?.(args, {
                itemId: run.runId,
                startsOver: false,
              })
            );
          }
          adhocRuns.delete(run.runId);
          tellEnded({ scriptId, args, startedAt, end });
          ended.resolve();
        });
      return { itemId: run.runId };
    },

    /**
     * Runs one Probe (ADR 0006) as its own ad-hoc Run, seen by status, cancel
     * and panic, with its log lines in its transcript. An input Probe is
     * refused, with that Run's id, while a Run that is not a Probe is in
     * progress, and with `AdhocRefusedError` while the game restarts;
     * read-only Probes always run. `options.frame` makes the read
     * Probes work on that saved Frame file.
     */
    runProbe: async (
      op: ProbeOp,
      args: unknown[],
      options: ProbeOptions = {}
    ): Promise<{ runId: string; result: unknown } | { refusedBy: string }> => {
      if (adhocRefused && isInputProbe(op)) {
        throw new AdhocRefusedError();
      }
      const busy = isInputProbe(op) ? nonProbeRunId() : null;
      if (busy !== null) {
        return { refusedBy: busy };
      }
      const run = deps.openProbeRun(options);
      const item = {
        itemId: run.runId,
        scriptId: `probe:${op}`,
        scriptName: `Probe ${op}`,
        args,
      };
      const ended = Promise.withResolvers<void>();
      adhocRuns.set(run.runId, {
        ...item,
        run,
        probe: true,
        ended: ended.promise,
      });
      try {
        const result = await inTranscript(item, () =>
          callProbe(run.probe, op, args)
        );
        return { runId: run.runId, result };
      } finally {
        adhocRuns.delete(run.runId);
        ended.resolve();
      }
    },

    /**
     * Runs the app's own work on the game as a Run of its own (the Game
     * restart, #460): seen by status, cancel and panic, with a transcript,
     * never recorded, and input Probes are refused meanwhile. `ended` settles
     * as the work does, once the Run is over.
     */
    runOwn: <T>(
      { id, name }: { id: string; name: string },
      work: (run: GameRun) => Promise<T>
    ): { itemId: string; cancel: () => void; ended: Promise<T> } => {
      const run = deps.openRun();
      const over = Promise.withResolvers<void>();
      const itemId = run.runId;
      adhocRuns.set(itemId, {
        run,
        scriptId: id,
        scriptName: name,
        probe: false,
        own: true,
        ended: over.promise,
      });
      logger.log(`queue: running ${name} (${itemId})`);
      const item = { itemId, scriptId: id, scriptName: name, args: [] };
      const ended = inTranscript(item, () => work(run)).finally(() => {
        adhocRuns.delete(itemId);
        over.resolve();
      });
      return { itemId, cancel: run.cancel, ended };
    },

    /** The ad-hoc Runs in progress, Probes included. */
    adhoc: (): AdhocRunInfo[] =>
      [...adhocRuns].map(([itemId, a]) => ({
        itemId,
        scriptId: a.scriptId,
        scriptName: a.scriptName,
        probe: a.probe,
      })),

    isAdhocRunning: (itemId: string): boolean => adhocRuns.has(itemId),

    remove: (
      itemId: string,
      /** The app takes out what it put in: a Queue that this empties was not
       *  emptied by the player. */
      { isByApp = false }: { isByApp?: boolean } = {}
    ): void => {
      const adhoc = adhocRuns.get(itemId);
      if (adhoc) {
        adhoc.run.cancel();
        logger.log(`queue: cancelled ad-hoc run ${itemId}`);
        return;
      }
      recordTo.delete(itemId);
      comingBack.delete(itemId);
      const index = queue.findIndex((i) => i.itemId === itemId);
      if (index === -1) {
        return;
      }
      const item = queue[index]!;
      const wasRunning = item.status === "running";
      // Splice first so tick's finalizeItem sees the item is gone and does not
      // re-schedule recurring items. The user clicked X - they mean remove.
      queue.splice(index, 1);
      if (wasRunning && currentRun) {
        currentRun.cancel();
        logger.log(`queue: cancelled and removed running ${item.scriptName}`);
      } else {
        logger.log(`queue: removed ${item.scriptName} (${itemId})`);
      }
      if (!isByApp) {
        deps.onRemoved?.(item);
      }
      emit();
      if (!isByApp) {
        tellIfEmptied();
      }
      tellRemoved();
      scheduleTick();
    },

    /**
     * Gives a Queue item new args (a setting changed on a page, ADR 0012):
     * the same item, id and transcript, waits for its own time and its next
     * Run takes them; a Run in progress keeps the args it started with.
     * False when the item is not in the Queue.
     */
    updateArgs: (itemId: string, args: unknown[]): boolean => {
      const item = queue.find((i) => i.itemId === itemId);
      if (item === undefined) {
        return false;
      }
      item.args = args;
      logger.log(`queue: new args for ${item.scriptName} (${itemId})`);
      emit();
      return true;
    },

    /**
     * Runs a Queue item next (#671, ADR 0090): it becomes due and goes first
     * in line. The Run in progress is not cut off, and a paused or Blocked
     * Queue starts nothing but keeps the place. When the item itself is
     * running, it runs once more after that, if it is still in the Queue
     * then. Of two items asked for, the one asked for last goes first. The
     * item's args do not change;
     * `ask.jobs` counts for that Run only, and `ask.onEnded` hears how it
     * ended. False when the item is not in the Queue: nobody is told then.
     */
    runNext: (itemId: string, ask: RunAsk = {}): boolean => {
      const item = queue.find((i) => i.itemId === itemId);
      if (item === undefined) {
        return false;
      }
      asks.add(itemId, ask);
      // First also before the items that only come due during a Run.
      moveTo(item, 0);
      if (item.status === "queued") {
        item.nextRunAt = Date.now();
      }
      logger.log(`queue: ${item.scriptName} runs next (${itemId})`);
      emit();
      scheduleTick();
      return true;
    },

    /**
     * Takes back what `runNext` was asked for and that is not in progress. The
     * item stays; `nextRunAt` gives it its own time again, null leaves it.
     */
    withdraw: (itemId: string, ask: RunAsk, nextRunAt: number | null): void => {
      asks.drop(itemId, ask);
      const item = queue.find((i) => i.itemId === itemId);
      if (item?.status === "queued" && nextRunAt !== null) {
        item.nextRunAt = nextRunAt;
      }
      emit();
      scheduleTick();
    },

    /**
     * The player ends an Auto, and its item stays for one more Run with `args`
     * (#753, ADR 0117): told as if they took it out, also to who asked for a
     * Run of it that has not started. False, with nothing done, for an item
     * that is no Auto or not in the Queue.
     */
    endAuto: (itemId: string, args: unknown[]): boolean => {
      const item = queue.find((i) => i.itemId === itemId);
      if (item === undefined || !isAuto(item)) {
        return false;
      }
      // While it still has the args of an Auto.
      deps.onRemoved?.(item);
      item.args = args;
      logger.log(`queue: ${item.scriptName} ends with a last Run (${itemId})`);
      emit();
      asks.tellRemoved((id) => id !== itemId);
      return true;
    },

    /**
     * The game froze: cuts off the Queue's Run in progress, as a cancellation
     * with no exit cleanup (#457). Its item then starts over, first in line,
     * or leaves the Queue with a notice, as its Script says.
     * - `isLast`: it goes behind the others, so that one Script under which the
     *   game keeps freezing does not hold them all up.
     * - `adhoc`: the ad-hoc Runs are cut off too, and new ones refused until
     *   `allowAdhoc`.
     * - `sparesCompleted`: a Run whose Script has completed keeps that outcome,
     *   because it is not known that the game froze. It gets no exit cleanup.
     *
     * Resolves once every Run it cut off has ended. It does not hold the
     * Queue: block it first, or the next Run may start at once.
     */
    cutOff: async (options: {
      /** Since when the picture stood still; epoch ms. */
      frozeAt: number;
      isLast?: boolean;
      adhoc?: boolean;
      sparesCompleted?: boolean;
    }): Promise<void> => {
      const { frozeAt, isLast = false } = options;
      const cut: CutOff = { frozeAt, isLast };
      const ending: Promise<void>[] = [];
      if (currentRun && options.sparesCompleted && completed.has(currentRun)) {
        // It waits for whoever asks, so it is not waited for.
        spared.add(currentRun);
      } else if (currentRun) {
        cutOffRun(currentRun, cut);
        ending.push(currentRunEnded);
      }
      if (options.adhoc) {
        adhocRefused = true;
        for (const { run, ended, own } of adhocRuns.values()) {
          if (!own) {
            cutOffRun(run, cut);
            ending.push(ended);
          }
        }
      }
      await Promise.all(ending);
    },

    /** The character is in play again: ad-hoc Runs and input Probes may run. */
    allowAdhoc: (): void => {
      adhocRefused = false;
    },

    /**
     * The game is in play again after a block of the Queue, whoever restarted
     * it if anybody did; null when nothing is known of it. Call it before
     * `goOn`. A Run that is still ending would write down old facts after it,
     * so the Scripts are told once that Run has ended, before the next.
     */
    gameIsBack: (back: BackInPlay | null): void => {
      if (currentRun === null) {
        tellScripts(back);
      } else {
        backUntold.push(back);
      }
    },

    /** The Queue is no longer blocked: runs what is due, unless it is paused. */
    goOn: scheduleTick,

    /** Cancels the Run in progress and starts none until `resume`. The Run may
     *  still take a moment to end. */
    pause: (): void => {
      if (engineState === "paused") {
        return;
      }
      engineState = "paused";
      currentRun?.cancel();
      clearTickTimer();
      logger.log("queue: paused");
      emit();
      deps.onPause?.();
    },

    /** Lets the Queue go on; a Run that the pause cancelled ends first. */
    resume: (): void => {
      if (engineState !== "paused") {
        return;
      }
      engineState = currentRun === null ? "idle" : "running";
      logger.log("queue: resumed");
      emit();
      deps.onResume?.();
      scheduleTick();
    },

    /** Empties the Queue but for the Run in progress. One that a pause
     *  cancelled goes too, or its item would come back when it ends. */
    clear: (): void => {
      const before = queue.length;
      const isStopping =
        currentRun !== null &&
        currentRun.token.isCancelled() &&
        !cutOffs.has(currentRun);
      queue = queue.filter((i) => i.status === "running" && !isStopping);
      for (const id of comingBack) {
        if (!queue.some((i) => i.itemId === id)) {
          comingBack.delete(id);
        }
      }
      logger.log(`queue: cleared ${before - queue.length} item(s)`);
      emit();
      deps.onCleared?.();
      tellIfEmptied();
      // Also a Run that was asked for after the one in progress.
      asks.tellRemoved(() => false);
      scheduleTick();
    },

    /**
     * Panic: cancels the running Run and every ad-hoc Run and empties the
     * Queue, so no item comes back, recurring or not. Returns the ids stopped.
     */
    stopAll: (): string[] => {
      deps.onPanic?.();
      const ids = [...queue.map((i) => i.itemId), ...adhocRuns.keys()];
      for (const { run } of adhocRuns.values()) {
        run.cancel();
      }
      queue = [];
      recordTo.clear();
      comingBack.clear();
      currentRun?.cancel();
      clearTickTimer();
      logger.log(`queue: stopped ${ids.length} item(s)`);
      emit();
      tellIfEmptied();
      tellRemoved();
      return ids;
    },

    get: (): QueueSnapshot => buildSnapshot(),
  } as const;
};
