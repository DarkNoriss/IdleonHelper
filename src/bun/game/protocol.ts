// The wire protocol between the Bun main process and the backend (ADR 0003):
// newline-delimited JSON over the backend's stdin (requests, cancel) and
// stdout (replies, events), camelCase on both sides. This is the one module
// on the TypeScript side that knows the wire shapes; its C# twin is
// backend/Protocol/Wire.cs. Shared fixtures live in protocol-fixtures/.

import { OperationCancelledError } from "../utils/cancellation-token";
import type {
  Matcher,
  Point,
  ReadSlotsRequest,
  ReadTextRequest,
  ReadTextsRequest,
  Rect,
  Sighting,
  SlotsRead,
  TextRead,
  TextsRead,
} from "./game";

/** A Target as sent: image resolved, every default filled in. */
export type WireTarget = {
  image: string;
  matcher: Matcher;
  /** Where a Sighting's point may lie, inclusive; null means the whole window. */
  region: Rect | null;
  threshold: number;
};

export type WireClick = { times: number; interval: number; holdTime: number };

/**
 * Opt-in on every look (look, waitFor, classify, clickWhenSeen): the absolute
 * path to write the Frame the look answered on, as a colour PNG. Omitted when
 * not recording, so a normal Run saves no Frame.
 */
export type SaveFrame = { saveFrameTo?: string };

/**
 * Dev tooling only (ADR 0006), on look, classify, the reads, snapshot and
 * template: the absolute path of a saved Frame PNG for the backend to read
 * instead of capturing the Game window. It is not on the Game interface; only Probes
 * send it.
 */
export type FrameFile = { frame?: string };

/** What `template` cuts: a region of a Frame, written as a PNG to `saveTo`. */
export type TemplateRequest = {
  region: Rect;
  /** Absolute path of the `.png` to write. */
  saveTo: string;
  /** Filter the crop as this matcher sees the Frame; colour when absent. */
  matcher?: Matcher;
  /** Replace an existing file; refused otherwise. */
  overwrite?: boolean;
};

/**
 * The template written, the source Frame it was cut from (the Frame file, or
 * the fresh Frame the backend saved), and a look for it on that Frame: its
 * best Sightings (at most ten) and best score, about 1.
 */
export type TemplateResult = {
  path: string;
  frame: string;
  check: { sightings: Sighting[]; best: number };
};

/** One start of the game: its process id and when it started, in Unix ms. */
export type GameProcess = { id: number; startedAt: number };

/**
 * A fresh Frame as the Freeze check needs it. `frame` is the hash of its
 * pixels, the same one a `readSlots` answers: equal for byte-identical Frames.
 * `since` is when that picture was first seen without a change after it, in
 * Unix ms.
 */
export type StillPicture = {
  frame: string;
  since: number;
  process: GameProcess;
};

/**
 * Where the game shows a character's name in the letters of the bar: the bar
 * at the bottom while it is in play, the panel at the top right of the main
 * menu once it is picked there.
 */
export type NamePlace = "bar" | "panel";

/** A place next to a kept name; `none` when the place is not on the Frame. */
export type NameSeen = "same" | "other" | "none";

/** What a proof of a Frozen game names: that start of the game, still showing that Frame's hash. */
export type ProvenFreeze = { process: GameProcess; frame: string };

/** How a close went. The game and its child processes are gone. */
export type ClosedGame = {
  /** How long the game had to go by itself after it was asked to close. */
  askMs: number;
  /** How long forcing it took after that; null when asking was enough. */
  forceMs: number | null;
  /** Child processes that had to be ended one by one. */
  forcedChildren: number;
  /** The wait for Steam to let go of the game. */
  steamMs: number;
  /** What Steam's `Running` said when that wait ended. */
  steamStillCounts: boolean;
};

/** A start of the game; the times count from the moment Steam was asked. */
export type StartedGame = {
  process: GameProcess;
  processMs: number;
  windowMs: number;
  /** Whether Steam ran before it was asked. */
  steamWasRunning: boolean;
  /** Whether Steam updated the game first. */
  steamUpdated: boolean;
  /** Whether the Windows session was connected when Steam was asked; a locked one is. */
  sessionConnected: boolean;
};

/** Every request op with its arguments and the result it replies with. */
export type Ops = {
  look: {
    args: { targets: Record<string, WireTarget>; debug: boolean } & SaveFrame &
      FrameFile;
    result: LookResult;
  };
  waitFor: {
    args: {
      targets: Record<string, WireTarget>;
      timeoutMs: number;
      intervalMs: number;
      debug: boolean;
    } & SaveFrame;
    result: LookResult;
  };
  classify: {
    args: {
      regions: Rect[];
      templates: string[];
      matcher: Matcher & { kind: "hsv" };
      threshold: number;
      debug: boolean;
    } & SaveFrame &
      FrameFile;
    result: { results: WireClassification[] };
  };
  readSlots: {
    args: Omit<ReadSlotsRequest, "until"> & {
      until?: Required<
        Omit<NonNullable<ReadSlotsRequest["until"]>, "compare">
      > &
        Pick<NonNullable<ReadSlotsRequest["until"]>, "compare">;
    } & SaveFrame &
      FrameFile;
    result: SlotsRead;
  };
  readText: {
    args: ReadTextRequest & SaveFrame & FrameFile;
    result: TextRead;
  };
  readTexts: {
    args: ReadTextsRequest & SaveFrame & FrameFile;
    result: TextsRead;
  };
  click: { args: { point: Point } & WireClick; result: null };
  clickAll: {
    args: { points: Point[]; interval: number; holdTime: number };
    result: null;
  };
  clickWhenSeen: {
    args: {
      target: WireTarget;
      timeoutMs: number;
      intervalMs: number;
      debug: boolean;
      click: WireClick;
    } & SaveFrame;
    result: { sighting: Sighting | null; debugPath: string | null };
  };
  drag: {
    args: {
      start: Point;
      end: Point;
      interval: number;
      stepSize: number;
      stepDelay: number;
      holdTime: number;
      instant: boolean;
    };
    result: null;
  };
  dragFor: {
    args: {
      start: Point;
      end: Point;
      durationMs: number;
      stepSize: number;
      stepDelay: number;
      holdTime: number;
    };
    result: null;
  };
  scroll: {
    args: { point: Point; delta: number; times: number; interval: number };
    result: null;
  };
  hover: { args: { point: Point }; result: null };
  key: { args: { key: number; holdTime: number }; result: null };
  snapshot: {
    args: { matcher: Matcher | null } & FrameFile;
    result: { path: string };
  };
  /** Whether the Windows session is locked or disconnected (#243; for the log, ADR 0016). */
  sessionLocked: { args: Record<string, never>; result: { locked: boolean } };
  /** A fresh Frame's hash and since when it is the same (game-control.ts). */
  stillPicture: { args: Record<string, never>; result: StillPicture };
  /** The picture of the name in the bar; it shows a player's name (game-control.ts). */
  keepName: { args: FrameFile; result: { name: string | null } };
  /** That name, or none, next to the one on a fresh Frame (game-control.ts). */
  compareName: {
    args: { name: string | null; place: NamePlace } & FrameFile;
    result: { seen: NameSeen };
  };
  /** The window a little larger, then back to its size (game-control.ts). */
  resizeWindow: { args: Record<string, never>; result: null };
  /** Closes the Frozen game of a proof (game-control.ts). */
  closeGame: { args: ProvenFreeze; result: ClosedGame };
  /** Starts the game through Steam (game-control.ts). */
  startGame: { args: Record<string, never>; result: StartedGame };
  template: {
    args: Omit<TemplateRequest, "overwrite"> & {
      overwrite: boolean;
    } & FrameFile;
    result: TemplateResult;
  };
};

export type Op = keyof Ops;

export type LookResult = {
  sightings: Record<string, Sighting[]>;
  /**
   * Each Target's best score on the Frame, even below its threshold
   * (additive: a backend without it answers 0 through the Probe).
   */
  best?: Record<string, number>;
  /** Annotated Frames saved for `debug`, by Target name. */
  debugPaths: Record<string, string> | null;
};

export type WireClassification = {
  image: string | null;
  score: number;
  nonZeroPixels: number;
  debugPath: string | null;
};

/**
 * `deadlineMs` is the request's time budget from when the backend starts its
 * work (an input step's wait for the input lane does not count); past it the
 * backend gives up and replies `timeout`.
 */
export type Request<K extends Op = Op> = {
  id: string;
  runId: string;
  op: K;
  deadlineMs: number;
} & Ops[K]["args"];

/** Stops every in-flight request of one Run. */
export type Cancel = { cancel: string };

/**
 * Why a request failed. From `steam-missing` on they are closeGame's and
 * startGame's own (game-control.ts says what each means).
 */
const ERROR_CODES = [
  "cancelled",
  "timeout",
  "bad-request",
  "not-found-file",
  "no-game-window",
  "internal",
  "steam-missing",
  "other-process",
  "other-frame",
  "no-rights",
  "not-closed",
  "already-running",
  "no-process",
  "no-window",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ReplyError = { code: ErrorCode; message: string };

export type Reply =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: ReplyError };

export type LogLevel = "log" | "info" | "warn" | "error";

export type LogEvent = {
  event: "log";
  runId?: string | null;
  level: LogLevel;
  message: string;
};

/**
 * The Frames the backend took have been byte-identical for 10 s, since `since`
 * (Unix ms). Sent once for each still picture.
 */
export type PictureStillEvent = {
  event: "pictureStill";
  frame: string;
  since: number;
};

/** Everything the backend writes to stdout. */
export type Incoming = Reply | LogEvent | PictureStillEvent;

const KNOWN_CODES: ReadonlySet<string> = new Set(ERROR_CODES);

const LOG_LEVELS: ReadonlySet<string> = new Set<LogLevel>([
  "log",
  "info",
  "warn",
  "error",
]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Parses one stdout line; throws on anything that is not a protocol message. */
export const decodeIncoming = (line: string): Incoming => {
  const value: unknown = JSON.parse(line);
  if (!isObject(value)) {
    throw new Error("protocol: message is not an object");
  }
  if (value.event === "log") {
    if (
      !LOG_LEVELS.has(value.level as string) ||
      typeof value.message !== "string" ||
      !(
        value.runId === undefined ||
        value.runId === null ||
        typeof value.runId === "string"
      )
    ) {
      throw new Error("protocol: malformed log event");
    }
    return value as LogEvent;
  }
  if (value.event === "pictureStill") {
    if (typeof value.frame !== "string" || typeof value.since !== "number") {
      throw new Error("protocol: malformed pictureStill event");
    }
    return value as PictureStillEvent;
  }
  if (typeof value.id !== "string") {
    throw new Error("protocol: reply without an id");
  }
  if (value.ok === true && "result" in value) {
    return value as Reply;
  }
  if (
    value.ok === false &&
    isObject(value.error) &&
    KNOWN_CODES.has(value.error.code as string) &&
    typeof value.error.message === "string"
  ) {
    return value as Reply;
  }
  throw new Error("protocol: malformed reply");
};

export const encodeRequest = (request: Request): string =>
  JSON.stringify(request);

export const encodeCancel = (runId: string): string =>
  JSON.stringify({ cancel: runId } satisfies Cancel);

/** A failed request, carrying the backend's (or the adapter's) error code. */
export class GameError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "GameError";
    this.code = code;
  }
}

/** True when a Run stopped because it was cancelled, here or in the backend. */
export const isCancellation = (error: unknown): boolean =>
  error instanceof OperationCancelledError ||
  (error instanceof GameError && error.code === "cancelled");
