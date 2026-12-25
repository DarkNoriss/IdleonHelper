// The Recording format (CONTEXT.md, spec #192): what a Run saw and sent,
// saved so the Run can be replayed under `bun test` without the Game window.
//
// On disk a Recording is a folder: a JSON manifest (`recording.json`) beside
// its Frames as PNGs (`frames/000.png`, ...). Frame paths in the manifest are
// relative to the manifest's folder. The live adapter's record mode (#196)
// writes this shape; the replay adapter (replay-game.ts) reads it.
//
// A Recording is a list of steps. A step is one Frame in view: the looks the
// Run made while it was showing, and the one input that ended it. The next
// step starts after that input. The last step may have no input.

import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type {
  Classification,
  ClassifyRequest,
  ClickOptions,
  DragForOptions,
  DragOptions,
  KeyOptions,
  Matcher,
  Point,
  ReadSlotsRequest,
  ReadTextRequest,
  ReadTextsRequest,
  ScrollOptions,
  Sighting,
  SlotsRead,
  Target,
  Targets,
  TextRead,
  TextsRead,
} from "./game";

export const RECORDING_VERSION = 1;

/** The manifest's file name inside a Recording folder. */
export const RECORDING_MANIFEST = "recording.json";

/**
 * One look and what the Game answered. `look` and `waitFor` record either one
 * Target with its Sightings or named Targets with Sightings by name.
 * `clickWhenSeen` records its wait as a `waitFor` look and its click as a
 * `click` input. A Target is compared as data, so a changed threshold or
 * region no longer matches the Recording.
 *
 * `sessionLocked` records the answer of the Game's session check (#243); a
 * step that recorded none answers unlocked in replay (older Recordings).
 *
 * `searched` (live Runs, #230) is the same Target(s) as the backend searched
 * for them: image as an absolute path, every default filled in. With the
 * look's `frame` it repeats the search offline: `POST /game/look` with
 * `{ args: [searched], frame }`. Replay never reads it.
 */
export type RecordedLook = (
  | {
      op: "look" | "waitFor";
      target: Target;
      searched?: Target;
      sightings: Sighting[];
    }
  | {
      op: "look" | "waitFor";
      targets: Targets;
      searched?: Targets;
      sightings: Record<string, Sighting[]>;
    }
  | { op: "classify"; request: ClassifyRequest; result: Classification[] }
  | { op: "readSlots"; request: ReadSlotsRequest; result: SlotsRead }
  | { op: "readText"; request: ReadTextRequest; result: TextRead }
  | { op: "readTexts"; request: ReadTextsRequest; result: TextsRead }
  | { op: "snapshot"; matcher?: Matcher; path: string }
  | { op: "sessionLocked"; locked: boolean }
) & {
  /**
   * The Frame this look answered on, a PNG path relative to the manifest's
   * folder. Record mode saves one per look; the step's `frame` is its first.
   */
  frame?: string;
};

/** The input a Run sent, as it called the Game. */
export type RecordedInput =
  | { op: "click"; point: Point; options?: ClickOptions }
  | {
      op: "clickAll";
      points: Point[];
      options?: Omit<ClickOptions, "times">;
    }
  | { op: "drag"; start: Point; end: Point; options?: DragOptions }
  | {
      op: "dragFor";
      start: Point;
      end: Point;
      durationMs: number;
      options?: DragForOptions;
    }
  | { op: "scroll"; point: Point; delta: number; options?: ScrollOptions }
  | { op: "hover"; point: Point }
  | { op: "key"; key: number; options?: KeyOptions };

export type RecordingStep = {
  /** The Frame in view, a PNG path relative to the manifest's folder. */
  frame?: string;
  /**
   * Looks made on this Frame, in order. The same look made more times than
   * recorded keeps getting its last recorded answer.
   */
  looks: RecordedLook[];
  /** The input that ended this step; the next step's Frame follows it. */
  input?: RecordedInput;
};

/**
 * A Save as a Run got it, without the Save itself: `file` is the JSON file
 * holding the Save, relative to the manifest's folder.
 */
export type RecordedSaveAnswer = {
  file: string;
  lastUpdated: number | null;
  receivedAt: number;
  fromCache: boolean;
};

/**
 * One read of the Save (`ctx.save`, ADR 0007) and its answer, null when there
 * was no Save or a wait timed out. The Save is not part of the Game seam, so
 * its reads are kept in their own list, in the order the Run made them.
 */
export type RecordedSave = RecordedSaveRead & {
  answer: RecordedSaveAnswer | null;
};

/** A Save read as the Run called it. */
export type RecordedSaveRead =
  | { op: "latest" }
  | { op: "waitForNewer"; after: number; timeoutMs: number };

export type Recording = {
  version: typeof RECORDING_VERSION;
  steps: RecordingStep[];
  /** The Save reads the Run made; absent when it read none. */
  saves?: RecordedSave[];
};

/** Drops undefined options so recorded input reads like the call. */
export const withOptions = <I extends RecordedInput>(
  input: I,
  options: object | undefined
): I => (options === undefined ? input : { ...input, options });

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Checks a parsed manifest's outline (version, steps, looks, input ops); the
 * Targets and answers inside are trusted as written. Throws naming `source`.
 */
export const parseRecording = (value: unknown, source: string): Recording => {
  const fail = (why: string): never => {
    throw new Error(`Recording ${source}: ${why}`);
  };
  if (!isObject(value)) {
    return fail("not a JSON object");
  }
  if (value.version !== RECORDING_VERSION) {
    return fail(
      `version ${String(value.version)}, expected ${RECORDING_VERSION}`
    );
  }
  if (!Array.isArray(value.steps)) {
    return fail("steps is not a list");
  }
  value.steps.forEach((step: unknown, i) => {
    if (
      !isObject(step) ||
      !Array.isArray(step.looks) ||
      !step.looks.every((look) => isObject(look) && typeof look.op === "string")
    ) {
      fail(`step ${i} needs a list of looks, each with an op`);
    }
    const { frame, input } = step as Record<string, unknown>;
    if (frame !== undefined && typeof frame !== "string") {
      fail(`step ${i} frame is not a path`);
    }
    if (
      input !== undefined &&
      !(isObject(input) && typeof input.op === "string")
    ) {
      fail(`step ${i} input needs an op`);
    }
  });
  const { saves } = value;
  if (
    saves !== undefined &&
    !(
      Array.isArray(saves) &&
      saves.every((read) => isObject(read) && typeof read.op === "string")
    )
  ) {
    fail("saves needs a list of reads, each with an op");
  }
  return value as Recording;
};

/**
 * Reads a Recording folder's manifest. Frame, snapshot and Save paths come back
 * resolved against the folder, so they can be opened directly.
 */
export const loadRecording = async (folder: string): Promise<Recording> => {
  const manifest = join(folder, RECORDING_MANIFEST);
  const recording = parseRecording(
    JSON.parse(await readFile(manifest, "utf8")),
    manifest
  );
  // The manifest was just parsed, so its steps are ours to rewrite.
  for (const step of recording.steps) {
    if (step.frame !== undefined) {
      step.frame = resolve(folder, step.frame);
    }
    for (const look of step.looks) {
      if (look.frame !== undefined) {
        look.frame = resolve(folder, look.frame);
      }
      if (look.op === "snapshot") {
        look.path = resolve(folder, look.path);
      }
    }
  }
  for (const read of recording.saves ?? []) {
    if (read.answer !== null) {
      read.answer.file = resolve(folder, read.answer.file);
    }
  }
  return recording;
};
