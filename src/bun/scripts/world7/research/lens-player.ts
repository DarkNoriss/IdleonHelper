// Plays Lens drags on the open Research screen and checks each on the panel
// of its Observation (#411). The game can lose a drag (#292), and it can lose
// only its end: then the Lens is off its place and not at its target.

import {
  agrees,
  type CheckedStep,
  type LineCheck,
} from "../../../../shared/research/lens-job";
import {
  dropPoint,
  grabPoint,
  lensAt,
  observationPoint,
  played,
} from "../../../../shared/research/lens-moves";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import type { Lens } from "../../../../types/research";
import type { Game, Point } from "../../../game/game";
import type { AwayLog } from "./away";
import {
  EMPTY_SPOT,
  type LineRead,
  type RateLine,
  readLine,
} from "./research-screen";

export type PlayerDeps = {
  game: Game;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
};

const CLICK_SETTLE_MS = 300;
const POLL_MS = 150;
/** How long a line may take to say what is expected. */
const LINE_SHOWS_MS = 1500;
/** The game can lose a mouse move, and then shows no panel (seen live). */
const HOVERS = 3;
/** A drag that did nothing is sent once more. */
const DRAGS = 2;

const nameOf = (observation: number): string =>
  OBSERVATIONS[observation]?.name ?? `Observation ${observation + 1}`;

const KIND_NAMES = {
  magnifyingGlass: "Magnifying Glass",
  opticalMonocle: "Optical Monocle",
  kaleidoscope: "Kaleidoscope",
} as const;

const placeOf = (observation: number | null): string =>
  observation === null ? "the clipboard" : nameOf(observation);

export const stepText = ({ kind, from, to }: CheckedStep): string =>
  `${KIND_NAMES[kind]} from ${placeOf(from)} to ${placeOf(to)}`;

const LINE_TEXT: Record<RateLine, string> = {
  total: "the total rate",
  research: "the Research rate",
  insight: "the Insight rate",
};

const lineText = ({ line, observation }: LineCheck): string =>
  observation === null
    ? LINE_TEXT[line]
    : `${LINE_TEXT[line]} of ${nameOf(observation)}`;

const digits = (value: number | null): string =>
  value === null ? "no number" : value.toLocaleString("en-US");

/** Puts the mouse on an Observation, or off all of them, and reads a line
 *  until it is `expected` or its time is over. */
export const readRate = async (
  { game, wait }: PlayerDeps,
  line: RateLine,
  observation: number | null,
  expected: number | null
): Promise<LineRead> => {
  const readOnce = async (): Promise<LineRead> => {
    // The game takes a mouse move only after a click (#394).
    await game.click(EMPTY_SPOT);
    await wait(CLICK_SETTLE_MS);
    if (observation !== null) {
      await game.hover(observationPoint(observation));
    }
    for (let waited = 0; ; waited += POLL_MS) {
      const read = await readLine(game, line);
      const isIt =
        read.value !== null &&
        (expected === null || agrees(read.value, expected));
      if (isIt || waited >= LINE_SHOWS_MS) {
        return read;
      }
      await wait(POLL_MS);
    }
  };
  let read = await readOnce();
  for (
    let hovers = 1;
    observation !== null &&
    read.value === null &&
    !read.short &&
    hovers < HOVERS;
    hovers++
  ) {
    read = await readOnce();
  }
  return read;
};

/** What the lines say of a drag. */
type Outcome =
  | "arrived"
  /** The Lens is where it was. */
  | "unchanged"
  /** It is off its place and not at its target. */
  | "gone"
  /** A line says something else, or does not read. */
  | "differs"
  /** No line could tell. */
  | "untold";

/** With the line that said so, as predicted and as read; "" when none did. */
type Told = { outcome: Outcome; line: string };

export type StepResult =
  | { ok: true; lenses: Lens[]; told: boolean }
  | StepFailure;

export type StepFailure = {
  ok: false;
  reason: string;
  /** The Lenses should the drag have worked all the same. */
  expected: Lens[];
  /** Every Frame since the drag was byte-identical to the one before. */
  sameFrames: boolean;
};

export const createPlayer = (
  deps: PlayerDeps,
  /** Called before each drag, `sure` false, and once it is known what it did. */
  onDrag: (lenses: Lens[], sure: boolean) => void
) => {
  const { game, log } = deps;
  /** Where a Lens on the clipboard was before: a drag onto the empty clipboard
   *  can leave it there. */
  const before = new Map<number, Point>();

  const play = async (
    lenses: Lens[],
    step: CheckedStep
  ): Promise<StepResult> => {
    const after = played(lenses, step);
    const frames = new Set<string | undefined>();
    const read = async (check: LineCheck, expected: number) => {
      const line = await readRate(
        deps,
        check.line,
        check.observation,
        expected
      );
      frames.add(line.frame);
      return line.value;
    };

    const tell = async (): Promise<Told> => {
      const { arrives, leaves } = step;
      if (arrives === null) {
        return { outcome: "untold", line: "" };
      }
      const value = await read(arrives, arrives.after);
      const told = (
        outcome: Outcome,
        check: LineCheck,
        now: number | null
      ): Told => ({
        outcome,
        line: `${lineText(check)}: predicted ${digits(check === arrives ? check.after : check.before)}, read ${digits(now)}`,
      });
      if (value !== null && agrees(value, arrives.after)) {
        return told("arrived", arrives, value);
      }
      if (value === null || !agrees(value, arrives.before)) {
        const isGone = value !== null && agrees(value, arrives.gone);
        return told(isGone ? "gone" : "differs", arrives, value);
      }
      if (leaves === null) {
        return told("unchanged", arrives, value);
      }
      const left = await read(leaves, leaves.before);
      if (left !== null && agrees(left, leaves.before)) {
        return told("unchanged", arrives, value);
      }
      const isGone = left !== null && agrees(left, leaves.gone);
      return told(isGone ? "gone" : "differs", leaves, left);
    };

    const fail = (reason: string): StepResult => ({
      ok: false,
      reason,
      expected: after,
      sameFrames: frames.size === 1 && !frames.has(undefined),
    });

    frames.add((await readRate(deps, "total", null, null)).frame);
    const grab = grabPoint(lenses, step.slot);
    for (let drags = 1; ; drags++) {
      // A press at its old place must not take a Lens that lies there now.
      const old = before.get(step.slot);
      const start =
        drags > 1 && old && lensAt(lenses, old) === null ? old : grab;
      onDrag(lenses, false);
      await game.drag(start, dropPoint(lenses, step), { instant: true });
      const { outcome, line } = await tell();
      if (outcome === "arrived" || outcome === "untold") {
        onDrag(after, outcome === "arrived");
        if (step.to === null) {
          before.set(step.slot, grab);
        } else {
          before.delete(step.slot);
        }
        return { ok: true, lenses: after, told: outcome === "arrived" };
      }
      if (outcome !== "unchanged") {
        return fail(
          outcome === "gone"
            ? `the ${stepText(step)} is off its place and not at its target (${line})`
            : `what became of the ${stepText(step)} does not read (${line})`
        );
      }
      onDrag(lenses, true);
      if (drags === DRAGS) {
        return fail(
          `the game took none of ${DRAGS} drags of the ${stepText(step)} (${line})`
        );
      }
      log(
        "warn",
        `the drag of the ${stepText(step)} did nothing (${line}): once more`
      );
    }
  };

  return { play };
};
