// Live Game adapter (#194): carries each Game call to the backend as one
// request over its stdio (ADR 0003) and resolves it from the reply with the
// same id. It owns pending replies and their deadlines, the per-Run cancel,
// and the backend's log events. The transport is injected as `send` (a line
// out) and `receive` (a line in), so tests drive it with an in-process fake
// stream; backend/backend-process.ts wires it to the real child process.

import { AsyncLocalStorage } from "node:async_hooks";
import {
  type CancellationToken,
  createCancellationToken,
} from "../utils/cancellation-token";
import {
  type Classification,
  type Game,
  type LookOptions,
  namedTargets,
  perTarget,
  type Point,
  type Sighting,
  SINGLE_TARGET,
  type Target,
  type Targets,
  type WaitOptions,
} from "./game";
import { gameDefaults } from "./game-defaults";
import type { GameAdapter, RunBinding } from "./game-run";
import type { Probe, ProbeLook, ProbeOptions } from "./probe";
import {
  decodeIncoming,
  encodeCancel,
  type FrameFile,
  encodeRequest,
  GameError,
  type LogEvent,
  type LookResult,
  type Op,
  type Ops,
  type PictureStillEvent,
  type Request,
  type WireClick,
  type WireTarget,
} from "./protocol";

/** Runs a callback in the async context captured when a request was sent. */
type ContextRunner = (fn: () => void) => void;

export type LiveConnectionDeps = {
  /** Writes one line to the backend's stdin. */
  send: (line: string) => void;
  /** Resolves a Target image to the absolute path the backend reads. */
  resolveImage: (image: string) => string;
  /**
   * Receives the backend's log events and the adapter's own notes. It is
   * called inside the async context of the Run's latest request, so the
   * logger tags the entry with the Run and it reaches the Run's transcript.
   */
  log: (event: LogEvent) => void;
  /** Captures the current async context; defaults to AsyncLocalStorage's. */
  captureContext?: () => ContextRunner;
  /** Deadline budgets; tests shrink them. */
  timing?: { baseMs?: number; graceMs?: number };
};

export type LiveConnection = {
  adapter: GameAdapter;
  /**
   * The Probe calls for a Run (ADR 0006): its Game's calls, with a look that
   * answers what the wire answers (best scores, debug Frame paths).
   */
  probe: (run: RunBinding, options?: ProbeOptions) => Probe;
  /**
   * One request outside the Game and the Probes, for the ops only the main
   * process may send (game-control.ts).
   */
  request: <K extends Op>(
    run: RunBinding,
    op: K,
    args: Ops[K]["args"],
    workMs?: number
  ) => Promise<Ops[K]["result"]>;
  /** Hears each still picture the backend reports; returns the unsubscribe. */
  onPictureStill: (listener: PictureStillListener) => () => void;
  /** Feeds one line the backend wrote to stdout. */
  receive: (line: string) => void;
  /** The backend went away: fails every pending request. */
  close: (reason: string) => void;
};

export type PictureStillListener = (event: PictureStillEvent) => void;

type Pending = {
  runId: string;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/** Windows timers tick at about 16 ms, so a short delay costs at least that. */
const tick = (ms: number): number => Math.max(ms, 16);

const clickArgs = (options: Partial<WireClick> | undefined): WireClick => ({
  times: options?.times ?? gameDefaults.click.times,
  interval: options?.interval ?? gameDefaults.click.interval,
  holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
});

const clickBudget = (click: WireClick): number =>
  click.times * (tick(click.holdTime) + tick(click.interval));

const dragSteps = (start: Point, end: Point, stepSize: number): number =>
  Math.max(
    5,
    Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / stepSize)
  );

/** The opt-in `saveFrameTo` field, left off the request when not recording. */
const saveFrame = (
  options: LookOptions | undefined
): { saveFrameTo?: string } =>
  options?.saveFrameTo === undefined
    ? {}
    : { saveFrameTo: options.saveFrameTo };

const defaultCapture = (): ContextRunner => {
  const snapshot = AsyncLocalStorage.snapshot();
  return (fn) => snapshot(fn);
};

export const createLiveConnection = (
  deps: LiveConnectionDeps
): LiveConnection => {
  const baseMs = deps.timing?.baseMs ?? gameDefaults.deadline.baseMs;
  const graceMs = deps.timing?.graceMs ?? gameDefaults.deadline.graceMs;
  const capture = deps.captureContext ?? defaultCapture;
  const pending = new Map<string, Pending>();
  /** The async context of each Run's latest request, for its log events. */
  const contexts = new Map<string, ContextRunner>();
  const stillListeners = new Set<PictureStillListener>();

  const logFor = (event: LogEvent): void => {
    const runner = event.runId ? contexts.get(event.runId) : undefined;
    if (runner) {
      runner(() => deps.log(event));
    } else {
      deps.log(event);
    }
  };

  /** Forgets a Run's captured context once it has nothing in flight. */
  const settle = (id: string, entry: Pending): void => {
    pending.delete(id);
    clearTimeout(entry.timer);
    if (![...pending.values()].some((p) => p.runId === entry.runId)) {
      contexts.delete(entry.runId);
    }
  };

  const request = <K extends Op>(
    runId: string,
    token: CancellationToken,
    op: K,
    args: Ops[K]["args"],
    workMs: number
  ): Promise<Ops[K]["result"]> => {
    token.throwIfCancelled();
    contexts.set(runId, capture());
    const id = crypto.randomUUID();
    const deadlineMs = Math.ceil(workMs + baseMs);
    const message = { id, runId, op, deadlineMs, ...args } as Request<K>;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const entry = pending.get(id);
        if (entry) {
          settle(id, entry);
        }
        reject(
          new GameError(
            "timeout",
            `game.${op}: no reply within ${deadlineMs + graceMs} ms`
          )
        );
      }, deadlineMs + graceMs);
      pending.set(id, {
        runId,
        resolve: resolve as (result: unknown) => void,
        reject,
        timer,
      });
      try {
        deps.send(encodeRequest(message as Request));
      } catch (error) {
        settle(id, pending.get(id)!);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  };

  const receive = (line: string): void => {
    if (line.trim() === "") {
      return;
    }
    let incoming: ReturnType<typeof decodeIncoming>;
    try {
      incoming = decodeIncoming(line);
    } catch {
      deps.log({
        event: "log",
        level: "warn",
        // A broken reply may hold the picture of a player's name.
        message: `[Backend] unexpected stdout line: ${line.includes('"name"') ? "(left out: it may show a name)" : line}`,
      });
      return;
    }
    if ("event" in incoming && incoming.event === "pictureStill") {
      for (const listener of stillListeners) {
        listener(incoming);
      }
      return;
    }
    if ("event" in incoming) {
      logFor(incoming);
      return;
    }
    const entry = pending.get(incoming.id);
    if (!entry) {
      return;
    }
    // The backend writes a request's log events before its reply, so once a
    // Run has nothing in flight its captured context can go.
    settle(incoming.id, entry);
    if (incoming.ok) {
      entry.resolve(incoming.result);
    } else {
      entry.reject(new GameError(incoming.error.code, incoming.error.message));
    }
  };

  const close = (reason: string): void => {
    for (const [id, entry] of pending) {
      settle(id, entry);
      entry.reject(new GameError("internal", reason));
    }
  };

  /**
   * A Target as the backend searches for it: image resolved to its absolute
   * path, every default filled in; the region stays off for the whole window.
   */
  const resolveTarget = (
    target: Target
  ): Required<Omit<Target, "region">> & Pick<Target, "region"> => ({
    image: deps.resolveImage(target.image),
    matcher: target.matcher ?? { kind: "gray" },
    ...(target.region === undefined ? {} : { region: target.region }),
    threshold: target.threshold ?? gameDefaults.threshold,
  });

  /** A Target as sent on the wire: the whole window is a null region. */
  const wireTarget = (target: Target): WireTarget => {
    const resolved = resolveTarget(target);
    return { ...resolved, region: resolved.region ?? null };
  };

  const wireTargets = (target: Target | Targets): Record<string, WireTarget> =>
    perTarget(namedTargets(target), wireTarget) as Record<string, WireTarget>;

  /**
   * A Run's Game, and its look as a Probe answers it. With a Frame file (only
   * Probes pass one), looks, classifies and snapshots read it instead of
   * capturing the Game window.
   */
  const bind = (
    { runId, token }: RunBinding,
    frameFile?: string
  ): { game: Game; probeLook: Probe["look"] } => {
    const frame: FrameFile =
      frameFile === undefined ? {} : { frame: frameFile };

    const send = <K extends Op>(
      op: K,
      args: Ops[K]["args"],
      workMs = 0
    ): Promise<Ops[K]["result"]> => request(runId, token, op, args, workMs);

    const logDebugPaths = (paths: Record<string, string> | null): void => {
      for (const [name, path] of Object.entries(paths ?? {})) {
        logFor({
          event: "log",
          runId,
          level: "log",
          message: `game: debug frame for ${name} - ${path}`,
        });
      }
    };

    const unwrap = (
      target: Target | Targets,
      result: LookResult
    ): Sighting[] | Record<string, Sighting[]> => {
      logDebugPaths(result.debugPaths);
      return perTarget(target, (_, name) => result.sightings[name] ?? []);
    };

    const sendLook = (
      target: Target | Targets,
      options?: LookOptions
    ): Promise<LookResult> =>
      send("look", {
        targets: wireTargets(target),
        debug: options?.debug ?? false,
        ...saveFrame(options),
        ...frame,
      });

    const look = async (
      target: Target | Targets,
      options?: LookOptions
    ): Promise<Sighting[] | Record<string, Sighting[]>> =>
      unwrap(target, await sendLook(target, options));

    const probeLook = async (
      target: Target | Targets,
      options?: LookOptions
    ): Promise<ProbeLook> => {
      const result = await sendLook(target, options);
      logDebugPaths(result.debugPaths);
      return {
        sightings: perTarget(target, (_, name) => result.sightings[name] ?? []),
        best: perTarget(target, (_, name) => result.best?.[name] ?? 0),
        debugPaths: result.debugPaths ?? null,
      };
    };

    const waitFor = async (
      target: Target | Targets,
      options?: WaitOptions
    ): Promise<Sighting[] | Record<string, Sighting[]>> => {
      const timeoutMs = options?.timeoutMs ?? gameDefaults.waitFor.timeoutMs;
      return unwrap(
        target,
        await send(
          "waitFor",
          {
            targets: wireTargets(target),
            timeoutMs,
            intervalMs: options?.intervalMs ?? gameDefaults.waitFor.intervalMs,
            debug: options?.debug ?? false,
            ...saveFrame(options),
          },
          timeoutMs
        )
      );
    };

    const game: Game = {
      look: look as Game["look"],
      waitFor: waitFor as Game["waitFor"],

      classify: async (req, options) => {
        const { results } = await send("classify", {
          regions: req.regions,
          templates: req.templates.map(deps.resolveImage),
          matcher: req.matcher,
          threshold: req.threshold ?? gameDefaults.threshold,
          debug: options?.debug ?? false,
          ...saveFrame(options),
          ...frame,
        });
        return results.map((r): Classification => ({
          image: r.image,
          score: r.score,
          nonZeroPixels: r.nonZeroPixels,
          ...(r.debugPath ? { debugPath: r.debugPath } : {}),
        }));
      },

      readSlots: async (req, options) => {
        const until =
          req.until === undefined
            ? {}
            : {
                until: {
                  ...req.until,
                  intervalMs:
                    req.until.intervalMs ?? gameDefaults.waitFor.intervalMs,
                },
              };
        return send(
          "readSlots",
          {
            positions: req.positions,
            label: {
              ...req.label,
              glyphs: req.label.glyphs.map((g) => ({
                value: g.value,
                image: deps.resolveImage(g.image),
              })),
            },
            sample: req.sample,
            region: req.region,
            ...until,
            ...saveFrame(options),
            ...frame,
          },
          req.until?.timeoutMs ?? 0
        );
      },

      readText: async (req, options) =>
        send("readText", {
          region: req.region,
          glyphs: req.glyphs.map((g) => ({
            text: g.text,
            image: deps.resolveImage(g.image),
          })),
          fillV: req.fillV,
          accept: req.accept,
          ...saveFrame(options),
          ...frame,
        }),

      readTexts: async (req, options) =>
        send("readTexts", {
          regions: req.regions,
          glyphs: req.glyphs.map((g) => ({
            text: g.text,
            image: deps.resolveImage(g.image),
          })),
          fillV: req.fillV,
          accept: req.accept,
          ...saveFrame(options),
          ...frame,
        }),

      click: async (point, options) => {
        const click = clickArgs(options);
        await send("click", { point, ...click }, clickBudget(click));
      },

      clickAll: async (points, options) => {
        const click = clickArgs({ ...options, times: points.length });
        await send(
          "clickAll",
          { points, interval: click.interval, holdTime: click.holdTime },
          clickBudget(click)
        );
      },

      clickWhenSeen: async (target, options) => {
        const timeoutMs = options?.timeoutMs ?? gameDefaults.waitFor.timeoutMs;
        const click = clickArgs(options?.click);
        const result = await send(
          "clickWhenSeen",
          {
            target: wireTarget(target),
            timeoutMs,
            intervalMs: options?.intervalMs ?? gameDefaults.waitFor.intervalMs,
            debug: options?.debug ?? false,
            click,
            ...saveFrame(options),
          },
          timeoutMs + clickBudget(click)
        );
        logDebugPaths(
          result.debugPath ? { [SINGLE_TARGET]: result.debugPath } : null
        );
        return result.sighting;
      },

      drag: async (start, end, options) => {
        const args = {
          start,
          end,
          interval: options?.interval ?? gameDefaults.click.interval,
          stepSize: options?.stepSize ?? gameDefaults.drag.stepSize,
          stepDelay: options?.stepDelay ?? gameDefaults.drag.stepDelay,
          holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
          instant: options?.instant ?? false,
        };
        await send(
          "drag",
          args,
          2 * tick(args.holdTime) +
            tick(args.interval) +
            dragSteps(start, end, args.stepSize) * tick(args.stepDelay)
        );
      },

      dragFor: async (start, end, durationMs, options) => {
        const args = {
          start,
          end,
          durationMs,
          stepSize: options?.stepSize ?? gameDefaults.drag.stepSize,
          stepDelay: options?.stepDelay ?? gameDefaults.drag.stepDelay,
          holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
        };
        await send("dragFor", args, durationMs + 2 * tick(args.holdTime));
      },

      scroll: async (point, delta, options) => {
        const times = options?.times ?? gameDefaults.scroll.times;
        const interval = options?.interval ?? gameDefaults.scroll.interval;
        await send(
          "scroll",
          { point, delta, times, interval },
          times * tick(interval)
        );
      },

      hover: async (point) => {
        await send("hover", { point });
      },

      key: async (key, options) => {
        const holdTime = options?.holdTime ?? gameDefaults.key.holdTime;
        await send("key", { key, holdTime }, tick(holdTime));
      },

      snapshot: async (options) =>
        send("snapshot", { matcher: options?.matcher ?? null, ...frame }),

      sessionLocked: async () => (await send("sessionLocked", {})).locked,
    };
    return { game, probeLook };
  };

  const create: GameAdapter["create"] = (run) => bind(run).game;

  /**
   * A Run's cleanup Game: its own Run id and a token nothing cancels, so the
   * Run's cancel (and the grace that rejects the Run's requests) leaves it be.
   */
  const cleanup: NonNullable<GameAdapter["cleanup"]> = (run) => {
    const { game } = bind({
      runId: `${run.runId}:cleanup`,
      token: createCancellationToken(),
    });
    return {
      click: game.click,
      readSlots: game.readSlots,
    };
  };

  const probe = (run: RunBinding, options?: ProbeOptions): Probe => {
    const { game, probeLook } = bind(run, options?.frame);
    const frame: FrameFile =
      options?.frame === undefined ? {} : { frame: options.frame };
    return {
      snapshot: game.snapshot,
      classify: game.classify,
      readSlots: game.readSlots,
      readText: game.readText,
      readTexts: game.readTexts,
      click: game.click,
      drag: game.drag,
      key: game.key,
      scroll: game.scroll,
      hover: game.hover,
      look: probeLook,
      template: (cut) =>
        request(
          run.runId,
          run.token,
          "template",
          {
            region: cut.region,
            saveTo: cut.saveTo,
            ...(cut.matcher === undefined ? {} : { matcher: cut.matcher }),
            overwrite: cut.overwrite ?? false,
            ...frame,
          },
          0
        ),
    };
  };

  /**
   * Asks the backend to stop the Run. Requests it has not answered within
   * the grace fail as cancelled here, so a cancelled Run never waits out a
   * long deadline; a late reply is then ignored.
   */
  const cancel = (runId: string): void => {
    deps.send(encodeCancel(runId));
    setTimeout(() => {
      for (const [id, entry] of pending) {
        if (entry.runId === runId) {
          settle(id, entry);
          entry.reject(
            new GameError(
              "cancelled",
              `game: cancelled, no reply within ${graceMs} ms`
            )
          );
        }
      }
    }, graceMs);
  };

  return {
    adapter: { create, cancel, resolveTarget, cleanup },
    probe,
    request: async (run, op, args, workMs = 0) =>
      request(run.runId, run.token, op, args, workMs),
    onPictureStill: (listener) => {
      stillListeners.add(listener);
      return () => stillListeners.delete(listener);
    },
    receive,
    close,
  };
};
