// The old verbs as a thin shim over the Game (#194), so scripts not yet on
// `ctx.game` keep working while they migrate (spec #192). Each call borrows a
// Game bound to the current Run (from the run context) and the caller's
// token. Delete once no script imports `backendCommand`.

import type { Game, Matcher, Rect, Sighting, Target } from "../game/game";
import { cancelRun, gameFor } from "../game/index";
import type { CancellationToken } from "../utils/cancellation-token";
import { logger } from "../utils/logger";
import { runContext } from "../utils/run-context";
import { backendConfig } from "./backend-config";
import type {
  CaptureHsvScreenResponse,
  ClickManyResponse,
  ClickResponse,
  DragRepeatResponse,
  DragResponse,
  FindWithDebugResponse,
  HsvColor,
  KeyPressResponse,
  Point,
  ReadRegionsResponse,
  ScreenOffset,
  ScrollResponse,
  StopResponse,
} from "./backend-types";

const game = (token: CancellationToken): Game =>
  gameFor({
    runId: runContext.getStore()?.runId ?? `adhoc-${crypto.randomUUID()}`,
    token,
  });

/** Far past any window edge: an offset side of 0 meant "unbounded". */
const UNBOUNDED = 100_000;

/** The old offset margins (0 = unbounded) as a region in window coordinates. */
const offsetToRegion = (offset: ScreenOffset | undefined): Rect | undefined => {
  if (offset === undefined) {
    return undefined;
  }
  const left = offset.left || 0;
  const top = offset.top || 0;
  const right = offset.right || UNBOUNDED;
  const bottom = offset.bottom || UNBOUNDED;
  return { x: left, y: top, width: right - left, height: bottom - top };
};

type FindOptions = {
  timeoutMs?: number;
  intervalMs?: number;
  threshold?: number;
  offset?: ScreenOffset;
  debug?: boolean;
};

const target = (
  image: string,
  options: { threshold?: number; offset?: ScreenOffset } | undefined,
  matcher?: Matcher
): Target => ({
  image,
  matcher,
  region: offsetToRegion(options?.offset),
  threshold: options?.threshold ?? backendConfig.find.threshold,
});

const hsv = (lower: HsvColor, upper: HsvColor): Matcher => ({
  kind: "hsv",
  lower,
  upper,
});

const points = (sightings: Sighting[]): Point[] => sightings.map((s) => s.point);

const logScores = (verb: string, image: string, sightings: Sighting[]): void => {
  const pairs = sightings.map(
    (s) => `(${s.point.x},${s.point.y})=${s.score.toFixed(4)}`
  );
  logger.log(
    `${verb} debug - ${image} matches=${sightings.length} ${pairs.join(" ")}`
  );
};

const wait = (
  token: CancellationToken,
  t: Target,
  options: FindOptions | undefined
): Promise<Sighting[]> =>
  game(token).waitFor(t, {
    timeoutMs: options?.timeoutMs ?? backendConfig.find.timeoutMs,
    intervalMs: options?.intervalMs ?? backendConfig.find.intervalMs,
    debug: options?.debug ?? false,
  });

const named = (
  images: Record<string, string>,
  options: FindOptions | undefined,
  matcher?: Matcher
): Record<string, Target> =>
  Object.fromEntries(
    Object.entries(images).map(([name, image]) => [
      name,
      target(image, options, matcher),
    ])
  );

const waitMany = (
  token: CancellationToken,
  images: Record<string, string>,
  options: FindOptions | undefined,
  matcher?: Matcher
): Promise<Record<string, Point[]>> =>
  game(token)
    .waitFor(named(images, options, matcher), {
      timeoutMs: options?.timeoutMs ?? backendConfig.find.timeoutMs,
      intervalMs: options?.intervalMs ?? backendConfig.find.intervalMs,
      debug: options?.debug ?? false,
    })
    .then((result) =>
      Object.fromEntries(
        Object.entries(result).map(([name, s]) => [name, points(s)])
      )
    );

const lookMany = (
  token: CancellationToken,
  images: Record<string, string>,
  options: FindOptions | undefined,
  matcher?: Matcher
): Promise<Record<string, Point[]>> =>
  game(token)
    .look(named(images, options, matcher), { debug: options?.debug ?? false })
    .then((result) =>
      Object.fromEntries(
        Object.entries(result).map(([name, s]) => [name, points(s)])
      )
    );

const done = { success: true } as const;

export const backendCommand = {
  click: async (
    point: Point,
    options: { times?: number; interval?: number; holdTime?: number } | undefined,
    token: CancellationToken
  ): Promise<ClickResponse> => {
    await game(token).click(point, options);
    return done;
  },

  clickMany: async (
    pointList: Point[],
    options: { interval?: number; holdTime?: number } | undefined,
    token: CancellationToken
  ): Promise<ClickManyResponse> => {
    await game(token).clickAll(pointList, options);
    return done;
  },

  find: async (
    imagePath: string,
    options: FindOptions | undefined,
    token: CancellationToken
  ): Promise<Point[]> => {
    const sightings = await wait(token, target(imagePath, options), options);
    if (options?.debug) {
      logScores("find", imagePath, sightings);
    }
    return points(sightings);
  },

  isVisible: async (
    imagePath: string,
    options:
      | { offset?: ScreenOffset; threshold?: number; debug?: boolean }
      | undefined,
    token: CancellationToken
  ): Promise<Point[]> => {
    const sightings = await game(token).look(target(imagePath, options), {
      debug: options?.debug ?? false,
    });
    if (options?.debug) {
      logScores("isVisible", imagePath, sightings);
    }
    return points(sightings);
  },

  findAndClick: async (
    imagePath: string,
    options:
      | (FindOptions & {
          clickTimes?: number;
          clickInterval?: number;
          clickHoldTime?: number;
        })
      | undefined,
    token: CancellationToken
  ): Promise<boolean> => {
    const seen = await game(token).clickWhenSeen(target(imagePath, options), {
      timeoutMs: options?.timeoutMs ?? backendConfig.find.timeoutMs,
      intervalMs: options?.intervalMs ?? backendConfig.find.intervalMs,
      debug: options?.debug ?? false,
      click: {
        times: options?.clickTimes,
        interval: options?.clickInterval,
        holdTime: options?.clickHoldTime,
      },
    });
    return seen !== null;
  },

  /** The annotated Frame's path is logged to the Run, not returned. */
  findWithDebug: async (
    imagePath: string,
    options:
      | {
          timeoutMs?: number;
          intervalMs?: number;
          threshold?: number;
          offset?: ScreenOffset;
        }
      | undefined,
    token: CancellationToken
  ): Promise<FindWithDebugResponse> => {
    const sightings = await wait(token, target(imagePath, options), {
      ...options,
      debug: true,
    });
    return {
      matches: sightings.map((s) => ({ point: s.point, similarity: s.score })),
      debugImagePath: null,
    };
  },

  drag: async (
    start: Point,
    end: Point,
    options:
      | {
          interval?: number;
          stepSize?: number;
          stepDelay?: number;
          holdTime?: number;
          instant?: boolean;
        }
      | undefined,
    token: CancellationToken
  ): Promise<DragResponse> => {
    await game(token).drag(start, end, options);
    return done;
  },

  dragRepeat: async (
    start: Point,
    end: Point,
    durationSeconds: number,
    options:
      | { stepSize?: number; stepDelay?: number; holdTime?: number }
      | undefined,
    token: CancellationToken
  ): Promise<DragRepeatResponse> => {
    await game(token).dragFor(start, end, durationSeconds * 1000, options);
    return done;
  },

  keyPress: async (
    key: number,
    options: { holdTime?: number } | undefined,
    token: CancellationToken
  ): Promise<KeyPressResponse> => {
    await game(token).key(key, options);
    return done;
  },

  scroll: async (
    point: Point,
    delta: number,
    options: { times?: number; interval?: number } | undefined,
    token: CancellationToken
  ): Promise<ScrollResponse> => {
    await game(token).scroll(point, delta, options);
    return done;
  },

  findParallel: (
    images: Record<string, string>,
    options: FindOptions | undefined,
    token: CancellationToken
  ): Promise<Record<string, Point[]>> => waitMany(token, images, options),

  isVisibleParallel: (
    images: Record<string, string>,
    options:
      | { offset?: ScreenOffset; threshold?: number; debug?: boolean }
      | undefined,
    token: CancellationToken
  ): Promise<Record<string, Point[]>> => lookMany(token, images, options),

  readRegions: async (
    regions: Rect[],
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    templates: string[],
    options: { threshold?: number; debug?: boolean } | undefined,
    token: CancellationToken
  ): Promise<ReadRegionsResponse> => {
    const results = await game(token).classify(
      {
        regions,
        templates,
        matcher: { kind: "hsv", lower: hsvLower, upper: hsvUpper },
        threshold: options?.threshold ?? backendConfig.find.threshold,
      },
      { debug: options?.debug ?? false }
    );
    return {
      results: results.map((r, regionIndex) => ({
        regionIndex,
        match: r.match,
        similarity: r.score,
        nonZeroPixels: r.nonZeroPixels,
        debugImagePath: r.debugPath ?? null,
      })),
    };
  },

  captureHsvScreen: async (
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    _options: Record<string, never> | undefined,
    token: CancellationToken
  ): Promise<CaptureHsvScreenResponse> => {
    const { path } = await game(token).snapshot({
      matcher: hsv(hsvLower, hsvUpper),
    });
    return { savedPath: path };
  },

  findHSV: async (
    imagePath: string,
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    options: FindOptions | undefined,
    token: CancellationToken
  ): Promise<Point[]> => {
    const sightings = await wait(
      token,
      target(imagePath, options, hsv(hsvLower, hsvUpper)),
      options
    );
    if (options?.debug) {
      logScores("findHSV", imagePath, sightings);
    }
    return points(sightings);
  },

  isVisibleHSV: async (
    imagePath: string,
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    options:
      | { offset?: ScreenOffset; threshold?: number; debug?: boolean }
      | undefined,
    token: CancellationToken
  ): Promise<Point[]> => {
    const sightings = await game(token).look(
      target(imagePath, options, hsv(hsvLower, hsvUpper)),
      { debug: options?.debug ?? false }
    );
    if (options?.debug) {
      logScores("isVisibleHSV", imagePath, sightings);
    }
    return points(sightings);
  },

  findHSVParallel: (
    images: Record<string, string>,
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    options: FindOptions | undefined,
    token: CancellationToken
  ): Promise<Record<string, Point[]>> =>
    waitMany(token, images, options, hsv(hsvLower, hsvUpper)),

  isVisibleHSVParallel: (
    images: Record<string, string>,
    hsvLower: HsvColor,
    hsvUpper: HsvColor,
    options:
      | { offset?: ScreenOffset; threshold?: number; debug?: boolean }
      | undefined,
    token: CancellationToken
  ): Promise<Record<string, Point[]>> =>
    lookMany(token, images, options, hsv(hsvLower, hsvUpper)),

  /** Cancels the current Run's backend work; outside a Run it does nothing. */
  stop: async (): Promise<StopResponse> => {
    const runId = runContext.getStore()?.runId;
    if (runId) {
      cancelRun(runId);
    }
    return done;
  },
};
