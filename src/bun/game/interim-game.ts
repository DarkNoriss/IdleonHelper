// Interim Game adapter (#193): implements the Game over today's backend verbs
// so scripts can move to `ctx.game` before the transport changes. #194
// replaces it with the live stdio adapter. Dependencies are injected so the
// adapter is testable without the backend or Electrobun.

import { isAbsolute, join } from "node:path";
import type {
  CommandRequestMap,
  CommandResponseMap,
  ScreenOffset,
} from "../backend/backend-types";
import type { CancellationToken } from "../utils/cancellation-token";
import {
  type Classification,
  type Game,
  type HsvMatcher,
  isTarget,
  type LookOptions,
  type Point,
  type Rect,
  type Sighting,
  type Target,
  type Targets,
  type WaitOptions,
} from "./game";
import { gameDefaults } from "./game-defaults";

export type InterimSend = <K extends keyof CommandRequestMap>(
  command: K,
  request: CommandRequestMap[K]
) => Promise<CommandResponseMap[K]>;

export type InterimGameDeps = {
  /** The Run's cancellation token. */
  token: CancellationToken;
  send: InterimSend;
  assetsDir: () => string;
  log: (message: string) => void;
};

/** Resolves a Target image to an absolute path under the assets folder. */
export const resolveImagePath = (image: string, assetsDir: string): string => {
  if (isAbsolute(image)) {
    return image;
  }
  const normalized = image.replace(/^[/\\]+|[/\\]+$/g, "");
  const withExtension = normalized.includes(".")
    ? normalized
    : `${normalized}.png`;
  return join(assetsDir, withExtension);
};

/**
 * The old verbs filter by offset margins in window coordinates, where 0 means
 * unbounded; a region maps onto them directly.
 */
const regionToOffset = (region: Rect | undefined): ScreenOffset | undefined =>
  region === undefined
    ? undefined
    : {
        left: region.x,
        right: region.x + region.width,
        top: region.y,
        bottom: region.y + region.height,
      };

const toSightings = (
  points: Point[],
  scores: number[] | undefined
): Sighting[] =>
  points.map((point, i) => ({ point, score: scores?.[i] ?? Number.NaN }));

/** The old verbs key results by path after lower-casing its first letter. */
const resultFor = <V>(
  results: Record<string, V>,
  path: string
): V | undefined =>
  results[path] ?? results[path.charAt(0).toLowerCase() + path.slice(1)];

const threshold = (target: Target): number =>
  target.threshold ?? gameDefaults.threshold;

/** Targets that one parallel verb can answer together. */
const groupKey = (target: Target): string =>
  JSON.stringify([
    target.matcher ?? null,
    target.region ?? null,
    threshold(target),
  ]);

type Timing = { timeoutMs: number; intervalMs: number };

export const createInterimGame = (deps: InterimGameDeps): Game => {
  const { token, send, log } = deps;
  const resolve = (image: string): string =>
    resolveImagePath(image, deps.assetsDir());

  const findOne = async (
    target: Target,
    timing: Timing,
    debug: boolean
  ): Promise<Sighting[]> => {
    token.throwIfCancelled();
    const imagePath = resolve(target.image);
    const offset = regionToOffset(target.region);
    const matcher = target.matcher ?? { kind: "gray" };

    if (matcher.kind === "hsv") {
      // findHSV returns scores when debug is set and logs nothing extra.
      const response = await send("findHSV", {
        imagePath,
        hsvLower: matcher.lower,
        hsvUpper: matcher.upper,
        ...timing,
        threshold: threshold(target),
        offset,
        debug: true,
      });
      return toSightings(response.matches, response.similarities);
    }

    if (debug) {
      const response = await send("findWithDebug", {
        imagePath,
        ...timing,
        threshold: threshold(target),
        offset,
      });
      if (response.debugImagePath) {
        log(
          `game: debug frame for ${target.image} - ${response.debugImagePath}`
        );
      }
      return response.matches.map((m) => ({
        point: m.point,
        score: m.similarity,
      }));
    }

    const response = await send("find", {
      imagePath,
      ...timing,
      threshold: threshold(target),
      offset,
      debug: false,
    });
    return toSightings(response.matches, response.similarities);
  };

  /** One look at several named Targets; scores are not available here. */
  const lookMany = async <T extends Targets>(
    targets: T,
    debug: boolean
  ): Promise<{ [K in keyof T]: Sighting[] }> => {
    token.throwIfCancelled();
    const groups = new Map<string, [string, Target][]>();
    for (const entry of Object.entries(targets)) {
      const key = groupKey(entry[1]);
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }

    const result: Record<string, Sighting[]> = {};
    for (const entries of groups.values()) {
      const first = entries[0]![1];
      const imagePaths = entries.map(([, t]) => resolve(t.image));
      const matcher = first.matcher ?? { kind: "gray" };
      const common = {
        imagePaths,
        threshold: threshold(first),
        offset: regionToOffset(first.region),
        debug,
      };
      const response =
        matcher.kind === "hsv"
          ? await send("findHSVParallel", {
              ...common,
              hsvLower: matcher.lower,
              hsvUpper: matcher.upper,
            })
          : await send("findParallel", common);
      entries.forEach(([name, target], i) => {
        const path = imagePaths[i]!;
        result[name] = toSightings(
          resultFor(response.results, path) ?? [],
          undefined
        );
        const debugPath = response.debugImagePaths
          ? resultFor(response.debugImagePaths, path)
          : undefined;
        if (debugPath) {
          log(`game: debug frame for ${target.image} - ${debugPath}`);
        }
      });
    }
    return result as { [K in keyof T]: Sighting[] };
  };

  const waitMany = async <T extends Targets>(
    targets: T,
    options: WaitOptions | undefined
  ): Promise<{ [K in keyof T]: Sighting[] }> => {
    const timeoutMs = options?.timeoutMs ?? gameDefaults.waitFor.timeoutMs;
    const intervalMs = options?.intervalMs ?? gameDefaults.waitFor.intervalMs;
    const start = Date.now();
    while (true) {
      const sightings = await lookMany(targets, options?.debug ?? false);
      const seen = Object.values(sightings).some((s) => s.length > 0);
      if (seen || Date.now() - start + intervalMs >= timeoutMs) {
        return sightings;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  };

  const look = (
    target: Target | Targets,
    options?: LookOptions
  ): Promise<Sighting[] | Record<string, Sighting[]>> =>
    isTarget(target)
      ? findOne(target, gameDefaults.look, options?.debug ?? false)
      : lookMany(target, options?.debug ?? false);

  const waitFor = (
    target: Target | Targets,
    options?: WaitOptions
  ): Promise<Sighting[] | Record<string, Sighting[]>> =>
    isTarget(target)
      ? findOne(
          target,
          {
            timeoutMs: options?.timeoutMs ?? gameDefaults.waitFor.timeoutMs,
            intervalMs: options?.intervalMs ?? gameDefaults.waitFor.intervalMs,
          },
          options?.debug ?? false
        )
      : waitMany(target, options);

  const game: Game = {
    look: look as Game["look"],
    waitFor: waitFor as Game["waitFor"],

    classify: async (request, options) => {
      token.throwIfCancelled();
      const matcher: HsvMatcher = request.matcher;
      const response = await send("readRegions", {
        regions: request.regions,
        hsvLower: matcher.lower,
        hsvUpper: matcher.upper,
        templates: request.templates.map(resolve),
        threshold: request.threshold ?? gameDefaults.threshold,
        debug: options?.debug ?? false,
      });
      const byIndex = new Map(response.results.map((r) => [r.regionIndex, r]));
      return request.regions.map((_, i): Classification => {
        const r = byIndex.get(i);
        if (r?.debugImagePath) {
          log(`game: debug frame for region ${i} - ${r.debugImagePath}`);
        }
        return {
          match: r?.match ?? null,
          score: r?.similarity ?? 0,
          nonZeroPixels: r?.nonZeroPixels ?? 0,
        };
      });
    },

    click: async (point, options) => {
      token.throwIfCancelled();
      await send("click", {
        point,
        times: options?.times ?? gameDefaults.click.times,
        interval: options?.interval ?? gameDefaults.click.interval,
        holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
      });
    },

    clickAll: async (points, options) => {
      token.throwIfCancelled();
      await send("clickMany", {
        points,
        interval: options?.interval ?? gameDefaults.click.interval,
        holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
      });
    },

    clickWhenSeen: async (target, options) => {
      const sightings = await game.waitFor(target, options);
      const first = sightings[0];
      if (first === undefined) {
        return null;
      }
      await game.click(first.point, options?.click);
      return first;
    },

    drag: async (start, end, options) => {
      token.throwIfCancelled();
      await send("drag", {
        start,
        end,
        interval: options?.interval ?? gameDefaults.click.interval,
        stepSize: options?.stepSize ?? gameDefaults.drag.stepSize,
        stepDelay: options?.stepDelay ?? gameDefaults.drag.stepDelay,
        holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
        instant: options?.instant ?? false,
      });
    },

    dragFor: async (start, end, durationMs, options) => {
      token.throwIfCancelled();
      await send("dragRepeat", {
        start,
        end,
        // The old verb counts whole seconds.
        durationSeconds: Math.ceil(durationMs / 1000),
        stepSize: options?.stepSize ?? gameDefaults.drag.stepSize,
        stepDelay: options?.stepDelay ?? gameDefaults.drag.stepDelay,
        holdTime: options?.holdTime ?? gameDefaults.click.holdTime,
      });
    },

    scroll: async (point, delta, options) => {
      token.throwIfCancelled();
      await send("scroll", {
        point,
        delta,
        times: options?.times ?? gameDefaults.scroll.times,
        interval: options?.interval ?? gameDefaults.scroll.interval,
      });
    },

    key: async (key, options) => {
      token.throwIfCancelled();
      await send("keyPress", {
        key,
        holdTime: options?.holdTime ?? gameDefaults.key.holdTime,
      });
    },

    snapshot: async (options) => {
      token.throwIfCancelled();
      const matcher = options?.matcher;
      if (matcher?.kind !== "hsv") {
        throw new Error(
          "game.snapshot: only a colour-filtered (hsv) snapshot is available until the stdio backend lands (#194)"
        );
      }
      const response = await send("captureHsvScreen", {
        hsvLower: matcher.lower,
        hsvUpper: matcher.upper,
      });
      return { path: response.savedPath };
    },
  };

  return game;
};
