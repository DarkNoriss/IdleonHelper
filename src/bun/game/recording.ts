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

import type {
  Classification,
  ClassifyRequest,
  ClickOptions,
  DragForOptions,
  DragOptions,
  KeyOptions,
  Matcher,
  Point,
  ScrollOptions,
  Sighting,
  Target,
  Targets,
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
 */
export type RecordedLook =
  | { op: "look" | "waitFor"; target: Target; sightings: Sighting[] }
  | {
      op: "look" | "waitFor";
      targets: Targets;
      sightings: Record<string, Sighting[]>;
    }
  | { op: "classify"; request: ClassifyRequest; result: Classification[] }
  | { op: "snapshot"; matcher?: Matcher; path: string };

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

export type Recording = {
  version: typeof RECORDING_VERSION;
  steps: RecordingStep[];
};
