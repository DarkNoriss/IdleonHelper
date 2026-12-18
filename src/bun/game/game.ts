// The Game: everything a Script can do to the Game window (see CONTEXT.md and
// ADR 0003). Every adapter (live over stdio, replay from a Recording)
// implements this one interface. A Game is bound to
// a Run, so no call takes a cancellation token.

import type { HsvColor } from "../../types/hsv";

export type Hsv = HsvColor;

export type Point = { x: number; y: number };

/** A rectangle in Game window coordinates. */
export type Rect = { x: number; y: number; width: number; height: number };

export type GrayMatcher = { kind: "gray" };
export type HsvMatcher = { kind: "hsv"; lower: Hsv; upper: Hsv };
export type Matcher = GrayMatcher | HsvMatcher;

/**
 * Something to look for on a Frame. `image` is an asset path relative to the
 * assets folder (".png" optional) or an absolute path. `matcher` defaults to
 * gray, `threshold` to the default in game-defaults, `region` to the whole
 * window.
 */
export type Target = {
  image: string;
  matcher?: Matcher;
  region?: Rect;
  threshold?: number;
};

/** Where a Target was found and how closely it matched (0 to 1). */
export type Sighting = { point: Point; score: number };

/** The named multi-Target form: Targets keyed by a caller-chosen name. */
export type Targets = Record<string, Target>;

/** Sightings by the same names as the Targets they answer. */
export type SightingsOf<T extends Targets> = { [K in keyof T]: Sighting[] };

export type LookOptions = {
  /** Save an annotated Frame; its path is logged to the Run. */
  debug?: boolean;
  /**
   * Save the Frame the look answered on as a PNG at this absolute path (record
   * mode, #196). Off by default: no Frame is written.
   */
  saveFrameTo?: string;
};

export type WaitOptions = LookOptions & {
  timeoutMs?: number;
  intervalMs?: number;
};

export type ClickOptions = {
  times?: number;
  interval?: number;
  holdTime?: number;
};

export type ClickWhenSeenOptions = WaitOptions & { click?: ClickOptions };

export type DragOptions = {
  interval?: number;
  stepSize?: number;
  stepDelay?: number;
  holdTime?: number;
  instant?: boolean;
};

export type DragForOptions = {
  stepSize?: number;
  stepDelay?: number;
  holdTime?: number;
};

export type ScrollOptions = { times?: number; interval?: number };

export type KeyOptions = { holdTime?: number };

export type ClassifyRequest = {
  regions: Rect[];
  /** Template images, as Target images. */
  templates: string[];
  matcher: HsvMatcher;
  threshold?: number;
};

/** One entry per requested region, in the same order. */
export type Classification = {
  /** The best template's name (file name without extension), or null. */
  image: string | null;
  score: number;
  nonZeroPixels: number;
  /** The colour-filtered crop saved when `debug` was set, if any. */
  debugPath?: string;
};

export type SnapshotOptions = { matcher?: Matcher };

export type Snapshot = { path: string };

export type Game = {
  /** Look once at the current Frame, no waiting. */
  look(target: Target, options?: LookOptions): Promise<Sighting[]>;
  look<T extends Targets>(
    targets: T,
    options?: LookOptions
  ): Promise<SightingsOf<T>>;
  /** Look until any Target has a Sighting or the timeout passes. */
  waitFor(target: Target, options?: WaitOptions): Promise<Sighting[]>;
  waitFor<T extends Targets>(
    targets: T,
    options?: WaitOptions
  ): Promise<SightingsOf<T>>;
  classify(
    request: ClassifyRequest,
    options?: LookOptions
  ): Promise<Classification[]>;
  click(point: Point, options?: ClickOptions): Promise<void>;
  clickAll(
    points: Point[],
    options?: Omit<ClickOptions, "times">
  ): Promise<void>;
  /** Wait for the Target, then click its first Sighting. */
  clickWhenSeen(
    target: Target,
    options?: ClickWhenSeenOptions
  ): Promise<Sighting | null>;
  drag(start: Point, end: Point, options?: DragOptions): Promise<void>;
  /** Drag back and forth between two points for a duration. */
  dragFor(
    start: Point,
    end: Point,
    durationMs: number,
    options?: DragForOptions
  ): Promise<void>;
  scroll(point: Point, delta: number, options?: ScrollOptions): Promise<void>;
  /** Press a key by its virtual-key code. */
  key(key: number, options?: KeyOptions): Promise<void>;
  /** Take a Frame of the Game window, optionally colour-filtered. */
  snapshot(options?: SnapshotOptions): Promise<Snapshot>;
};

/** Tells the single-Target form from the named multi-Target form. */
export const isTarget = (value: Target | Targets): value is Target =>
  typeof (value as Target).image === "string";

/** The name a single Target goes by in the named form. */
export const SINGLE_TARGET = "target";

/**
 * Answers either Target form from one per-name function: a single Target is
 * handled as the name `target` and answered unwrapped, named Targets are
 * answered by the same names.
 */
export const perTarget = <R>(
  target: Target | Targets,
  answer: (target: Target, name: string) => R
): R | Record<string, R> =>
  isTarget(target)
    ? answer(target, SINGLE_TARGET)
    : Object.fromEntries(
        Object.entries(target).map(([name, t]) => [name, answer(t, name)])
      );

/** Both Target forms as named Targets; a single Target is named `target`. */
export const namedTargets = (target: Target | Targets): Targets =>
  isTarget(target) ? { [SINGLE_TARGET]: target } : target;
