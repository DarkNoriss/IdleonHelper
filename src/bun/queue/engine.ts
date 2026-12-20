import { errorMessage } from "../../shared/error-message";
import type {
  EngineState,
  QueueItem,
  QueueSnapshot,
  ScriptMap,
} from "../../types/scripts";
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
  type ScriptDescriptor,
} from "../scripts/define-script";
import { logger } from "../utils/logger";
import { type RunContextStore, runContext } from "../utils/run-context";

/** What the engine needs from the app: Games for Runs, the view, transcripts. */
export type QueueEngineDeps = {
  /** Opens the Game of one Run (Queue or ad hoc). */
  openRun: (run?: Partial<RunBinding>, options?: GameRunOptions) => GameRun;
  /** Opens the Game of one Probe's ad-hoc Run (ADR 0006), maybe on a saved Frame. */
  openProbeRun: (options: ProbeOptions) => ProbeRun;
  /** Publishes the Queue to the view. */
  emit: (snapshot: QueueSnapshot) => void;
  /** Writes a Run's start and end into its Queue item's transcript. */
  transcript: {
    begin: (ctx: RunContextStore, args: unknown[]) => void;
    end: (
      ctx: RunContextStore,
      outcome: "completed" | "failed" | "cancelled",
      error?: string
    ) => void;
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

/** An ad-hoc Run (outside the Queue): a script's, or a Probe's. */
type AdhocRun = {
  run: GameRun;
  scriptId: string;
  scriptName: string;
  probe: boolean;
};

/** What `/status` lists for an ad-hoc Run. */
export type AdhocRunInfo = Pick<AdhocRun, "scriptId" | "scriptName"> & {
  itemId: string;
  probe: boolean;
};

/** Runs the exit cleanups a Run left registered, each on its own; never throws. */
const runCleanups = async (
  scriptName: string,
  run: GameRun,
  cleanups: ReadonlySet<ExitCleanup>
): Promise<void> => {
  if (cleanups.size === 0) {
    return;
  }
  if (run.cleanup === null) {
    logger.warn(
      `queue: ${scriptName} left ${cleanups.size} exit cleanup(s) and its Game has no cleanup Game`
    );
    return;
  }
  for (const cleanup of cleanups) {
    try {
      await cleanup(run.cleanup);
    } catch (error) {
      logger.error(
        `queue: ${scriptName} exit cleanup failed - ${errorMessage(error)}`
      );
    }
  }
};

export const createQueueEngine = (deps: QueueEngineDeps) => {
  let engineState: EngineState = "idle";
  let queue: QueueItem[] = [];
  let resolver: ScriptResolver | null = null;
  let currentRun: GameRun | null = null;
  /** Ad-hoc Runs by id, for status, cancel and panic. */
  const adhocRuns = new Map<string, AdhocRun>();
  /** Queue items whose next Run is recorded, with the Recording folder. */
  const recordTo = new Map<string, string>();
  /** Queue items whose last Run asked to come back (ADR 0012). */
  const comingBack = new Set<string>();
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

  const tick = async (): Promise<void> => {
    clearTickTimer();
    if (engineState === "paused" || engineState === "running") {
      return;
    }

    const now = Date.now();
    const readyIndex = queue.findIndex(
      (i) => i.status === "queued" && i.nextRunAt <= now
    );

    if (readyIndex === -1) {
      const future = queue
        .filter((i) => i.status === "queued")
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
      scheduleTick();
      return;
    }

    item.status = "running";
    engineState = "running";
    // One Game per Run, bound to the Queue item's id and cancellation. Only the
    // next Run of an item asked to record is recorded.
    const recordFolder = recordTo.get(item.itemId);
    recordTo.delete(item.itemId);
    const run = deps.openRun(
      { runId: item.itemId },
      recordFolder === undefined ? {} : { recordTo: recordFolder }
    );
    currentRun = run;
    emit();
    logger.log(`queue: running ${item.scriptName}`);

    try {
      const result = await executeRun(item, descriptor, run);
      logger.log(`queue: completed ${item.scriptName}`);
      finalizeItem(item, readyIndex, {
        cancelled: false,
        errorMessage: null,
        nextRunAt: nextRunAtOf(result),
      });
    } catch (error) {
      if (isCancellation(error)) {
        logger.log(`queue: cancelled ${item.scriptName}`);
        finalizeItem(item, readyIndex, { cancelled: true, errorMessage: null });
      } else {
        const message = errorMessage(error);
        logger.error(`queue: failed ${item.scriptName} - ${message}`);
        finalizeItem(item, readyIndex, {
          cancelled: false,
          errorMessage: message,
        });
      }
    } finally {
      currentRun = null;
      if (engineState === "running") {
        engineState = "idle";
      }
      emit();
      scheduleTick();
    }
  };

  /**
   * Runs a script on its Game inside the Run's context, writing the Run's
   * transcript; returns what the script returned and rethrows what it threw.
   * A recorded Run's Recording is flushed before this returns.
   */
  const executeRun = async (
    item: Pick<QueueItem, "itemId" | "scriptId" | "scriptName" | "args">,
    descriptor: ScriptDescriptor,
    run: GameRun
  ): Promise<unknown> => {
    const cleanups = new Set<ExitCleanup>();
    try {
      return await inTranscript(item, async () => {
        try {
          return await descriptor.run({
            token: run.token,
            game: run.game,
            save: run.save,
            args: item.args,
            onExit: (cleanup) => {
              cleanups.add(cleanup);
              return () => cleanups.delete(cleanup);
            },
          });
        } finally {
          await runCleanups(item.scriptName, run, cleanups);
        }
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
    const ctxStore: RunContextStore = {
      runId: item.itemId,
      scriptId: item.scriptId,
      scriptName: item.scriptName,
      startedAt: Date.now(),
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

  const finalizeItem = (
    item: QueueItem,
    index: number,
    outcome: FinalizeOutcome
  ): void => {
    // Removed (or stopped by panic) while it ran: it does not come back.
    const stillInQueue = queue[index] === item;
    if (!stillInQueue) {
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
    } else if (outcome.cancelled && comingBack.has(item.itemId)) {
      // Cancelled by pause mid-Run, after an earlier Run asked to come back:
      // run again once the Queue resumes.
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

    /** `options.recordTo` records the item's next Run into that folder. */
    enqueue: (
      scriptId: keyof ScriptMap,
      args: unknown[],
      options: { recordTo?: string } = {}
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
        itemId: crypto.randomUUID(),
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
     * `remove(itemId)`.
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
      const run = deps.openRun(undefined, options);
      adhocRuns.set(run.runId, {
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
      executeRun(item, descriptor, run)
        .then(() => logger.log(`queue: completed ad-hoc ${descriptor.name}`))
        .catch((error: unknown) =>
          logger.error(
            `queue: ad-hoc ${descriptor.name} ended - ${errorMessage(error)}`
          )
        )
        .finally(() => adhocRuns.delete(run.runId));
      return { itemId: run.runId };
    },

    /**
     * Runs one Probe (ADR 0006) as its own ad-hoc Run, seen by status, cancel
     * and panic, with its log lines in its transcript. An input Probe is
     * refused, with that Run's id, while a Run that is not a Probe is in
     * progress; read-only Probes always run. `options.frame` makes the read
     * Probes work on that saved Frame file.
     */
    runProbe: async (
      op: ProbeOp,
      args: unknown[],
      options: ProbeOptions = {}
    ): Promise<{ runId: string; result: unknown } | { refusedBy: string }> => {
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
      adhocRuns.set(run.runId, { ...item, run, probe: true });
      try {
        const result = await inTranscript(item, () =>
          callProbe(run.probe, op, args)
        );
        return { runId: run.runId, result };
      } finally {
        adhocRuns.delete(run.runId);
      }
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

    remove: (itemId: string): void => {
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
      emit();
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

    pause: (): void => {
      if (engineState === "paused") {
        return;
      }
      engineState = "paused";
      currentRun?.cancel();
      clearTickTimer();
      logger.log("queue: paused");
      emit();
    },

    resume: (): void => {
      if (engineState !== "paused") {
        return;
      }
      engineState = "idle";
      logger.log("queue: resumed");
      emit();
      scheduleTick();
    },

    clear: (): void => {
      const before = queue.length;
      queue = queue.filter((i) => i.status === "running");
      for (const id of comingBack) {
        if (!queue.some((i) => i.itemId === id)) {
          comingBack.delete(id);
        }
      }
      logger.log(`queue: cleared ${before - queue.length} item(s)`);
      emit();
      scheduleTick();
    },

    /**
     * Panic: cancels the running Run and every ad-hoc Run and empties the
     * Queue, so no item comes back, recurring or not. Returns the ids stopped.
     */
    stopAll: (): string[] => {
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
      return ids;
    },

    get: (): QueueSnapshot => buildSnapshot(),
  } as const;
};
