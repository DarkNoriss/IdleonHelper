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

/**
 * A digit glyph of a number label: its value and its mask image (an asset
 * path, as a Target image). The image is gray: 255 must be fill, 0 must be
 * dark, anything else is ignored, with a one-pixel margin round the fill box.
 */
export type Glyph = { value: number; image: string };

/** A glyph is accepted at `maxDistance` or less when the next-best is at least `margin` worse. */
export type GlyphAccept = { maxDistance: number; margin: number };

/**
 * How a right-aligned number label is read: a pixel is fill when its V is at
 * least `fillV`; `anchor` is the offset from a position to the right-most
 * glyph's last fill column (x) and first fill row (y); glyphs sit `gap`
 * columns apart. `last` accepts the right-most glyph, `more` each one to its
 * left (a leading 0 is never read), at most `maxGlyphs` in all.
 */
export type LabelRule = {
  glyphs: Glyph[];
  fillV: number;
  anchor: Point;
  gap: number;
  last: GlyphAccept;
  more: GlyphAccept;
  maxGlyphs: number;
};

/**
 * What one Frame is read for at each position (ADR 0008): its number label,
 * the HSV at `sample` (an offset from the position), and the pixels at V >=
 * `brightV` in the region of that size centred on it.
 */
export type ReadSlotsRequest = {
  positions: Point[];
  label: LabelRule;
  sample: Point;
  region: { width: number; height: number; brightV: number };
  /**
   * Wait instead of reading once: poll Frames until a watched position (an
   * index into `positions`) reads differently from `previous`, or
   * `timeoutMs` passes. `compare` "label" (the default): its number, or
   * whether its region has bright pixels; "pixels": which pixels of its
   * region are bright (`mask`), for text that is no Tier label.
   */
  until?: {
    previous: SlotRead[];
    watch: number[];
    timeoutMs: number;
    intervalMs?: number;
    compare?: "label" | "pixels";
  };
};

/**
 * One position's read: the number on its label, null when none was accepted;
 * the right-most glyph place's best and next-best distances and the best
 * glyph's value there (`nearest`, even when rejected); the HSV at the sample
 * point; and the bright pixels in its region.
 */
export type SlotRead = {
  value: number | null;
  best: number;
  nextBest: number;
  nearest: number;
  hsv: Hsv;
  bright: number;
  /** A hash of which pixels of the region are bright; 0 when none (absent in older Recordings). */
  mask?: number;
};

/**
 * Every position's read, in request order; `timedOut` when an `until` ran out
 * unchanged. `frame` is a hash of the whole Frame the read answered on: two
 * reads with the same hash saw byte-identical Frames, which a live game never
 * shows for long (a Frozen Frame). Absent in older Recordings.
 */
export type SlotsRead = {
  slots: SlotRead[];
  timedOut: boolean;
  frame?: string;
};

/** A glyph of a text read: the text it stands for and its mask image (an asset path, as a Target image). */
export type TextGlyph = { text: string; image: string };

/**
 * One line of text read off one Frame (ADR 0041): a pixel is fill when its V
 * is at least `fillV`; every run of columns with a fill pixel in `region`'s
 * rows is one glyph place, matched with its first fill column on the run's
 * first and its top row on `region`'s top. A glyph image is gray like a
 * label glyph's, with a one-pixel margin left and right of its fill.
 */
export type ReadTextRequest = {
  region: Rect;
  glyphs: TextGlyph[];
  fillV: number;
  accept: GlyphAccept;
};

/**
 * One glyph place: its first column and width, the glyph accepted there
 * (`text`, null when none was), the best glyph even when rejected
 * (`nearest`), and the best and next-best distances.
 */
export type TextPlace = {
  x: number;
  width: number;
  text: string | null;
  nearest: string;
  best: number;
  nextBest: number;
};

/**
 * A text read: `text` joins every place's glyph, "?" where none was
 * accepted; `places` lists them left to right. `frame` as in `SlotsRead`.
 */
export type TextRead = { text: string; places: TextPlace[]; frame?: string };

/** Many regions of one Frame, each read as `readText` reads its one. */
export type ReadTextsRequest = Omit<ReadTextRequest, "region"> & {
  regions: Rect[];
};

/** The text of each region, in request order, all off the Frame with this
 *  hash (as in `SlotsRead`). */
export type TextsRead = { texts: string[]; frame?: string };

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
  /** Read number labels, a sample colour and bright pixels at positions of one Frame. */
  readSlots(
    request: ReadSlotsRequest,
    options?: LookOptions
  ): Promise<SlotsRead>;
  /** Read one line of text in a region of one Frame (ADR 0041). */
  readText(request: ReadTextRequest, options?: LookOptions): Promise<TextRead>;
  /** Read many regions of one Frame, one line of text in each (ADR 0081). */
  readTexts(
    request: ReadTextsRequest,
    options?: LookOptions
  ): Promise<TextsRead>;
  /**
   * Returns when the click is sent, not when it landed: a stalled game can
   * show it late or lose it. Read the result (docs/game-input.md).
   */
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
  /**
   * Returns when the drag is sent, not when it landed: the game loses drags
   * when it stalls. Read the result and send again what did not land
   * (docs/game-input.md, ADR 0070).
   */
  drag(start: Point, end: Point, options?: DragOptions): Promise<void>;
  /** Drag back and forth between two points for a duration. */
  dragFor(
    start: Point,
    end: Point,
    durationMs: number,
    options?: DragForOptions
  ): Promise<void>;
  scroll(point: Point, delta: number, options?: ScrollOptions): Promise<void>;
  /**
   * Put the mouse over a point; no button is pressed or released. The game
   * goes by the move before the last one (seen live, #411): send one to a
   * point a pixel beside it first, or the panel there opens only by chance.
   * The same point twice does not count.
   */
  hover(point: Point): Promise<void>;
  /** Press a key by its virtual-key code. */
  key(key: number, options?: KeyOptions): Promise<void>;
  /** Take a Frame of the Game window, optionally colour-filtered. */
  snapshot(options?: SnapshotOptions): Promise<Snapshot>;
  /**
   * Whether the Windows session is locked or its RDP client disconnected. For
   * the log: Frames come from PrintWindow and stay fresh either way, so it
   * does not end a Cycle (ADR 0016). Cheap: no Frame is taken.
   */
  sessionLocked(): Promise<boolean>;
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
