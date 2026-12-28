// Plays Lens drags on the open Research screen and checks each on the panel
// of its Observation (#411). The game can lose a drag (#292), and it can lose
// only its end: then the Lens is off its place and not at its target, and is
// dropped again from where it can lie (#757, ADR 0112).

import {
  agrees,
  type CheckedStep,
  type LineCheck,
} from "../../../../shared/research/lens-job";
import {
  dropPoint,
  grabPoint,
  isOnLensPanel,
  lensAt,
  lyingAt,
  middleOf,
  observationPoint,
  placesAfterLoss,
  played,
  sureGrabPoint,
  withPlaces,
} from "../../../../shared/research/lens-moves";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import type { Lens } from "../../../../types/research";
import type { Game, Point } from "../../../game/game";
import type { AwayLog } from "../../_shared/away/away";
import type { KeepFrame } from "../../_shared/frame-keeper";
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
  keepFrame: KeepFrame;
};

const CLICK_SETTLE_MS = 300;
const POLL_MS = 150;
/** How long a line may take to say what is expected. */
const LINE_SHOWS_MS = 1500;
/** A drag that did nothing, from an Observation, is sent once more. */
const DRAGS = 2;
/** The game drops a Lens by where the mouse is when it gets to the release
 *  (game code), so the mouse stays there past most stalls (#292, #757). */
const DROP_SETTLE_MS = 300;
/** How often a Lens that left its place is dropped again from each place it
 *  can lie at, and from all of them. */
const DROPS_AGAIN = 2;
const MOST_DROPS_AGAIN = 8;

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

const pointText = ({ x, y }: Point): string =>
  `${Math.round(x)}, ${Math.round(y)}`;

const digits = (value: number | null): string =>
  value === null ? "no number" : value.toLocaleString("en-US");

/** Puts the mouse on an Observation, or off all of them, and reads a line
 *  until it is `expected` or its time is over. */
export const readRate = async (
  { game, wait }: Pick<PlayerDeps, "game" | "wait">,
  line: RateLine,
  observation: number | null,
  expected: number | null
): Promise<LineRead> => {
  // The game takes a mouse move only after a click (#394).
  await game.click(EMPTY_SPOT);
  await wait(CLICK_SETTLE_MS);
  if (observation !== null) {
    // The game goes by the move before the last one, and a second move to the
    // same point does not count: one move alone opened the panel 2 times of
    // 24, with one a pixel beside it first 72 of 72 (seen live, 2026-12-23).
    const at = observationPoint(observation);
    await game.hover({ x: at.x - 1, y: at.y - 1 });
    await game.hover(at);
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

/** With the line that said so, in plain words; "" when none did. */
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
  const { game, log, wait, keepFrame } = deps;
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

    /** `isOff`: the Lens lies on no Observation already. */
    const tell = async (isOff: boolean): Promise<Told> => {
      const { arrives, leaves } = step;
      if (arrives === null) {
        return { outcome: "untold", line: "" };
      }
      const was = isOff ? arrives.gone : arrives.before;
      const value = await read(arrives, arrives.after);
      if (value !== null && agrees(value, arrives.after)) {
        return { outcome: "arrived", line: "" };
      }
      const still: Told = {
        outcome: "unchanged",
        line: `${lineText(arrives)} still reads ${digits(value)}, and would read ${digits(arrives.after)} with it there`,
      };
      const changed = (
        check: LineCheck,
        was: number,
        now: number | null
      ): Told => ({
        outcome: now !== null && agrees(now, check.gone) ? "gone" : "differs",
        line:
          now === null
            ? `${lineText(check)} does not read, and was ${digits(was)}`
            : `${lineText(check)} went from ${digits(was)} to ${digits(now)}`,
      });
      if (value === null || !agrees(value, was)) {
        return changed(arrives, was, value);
      }
      if (leaves === null || isOff) {
        return still;
      }
      const left = await read(leaves, leaves.before);
      return left !== null && agrees(left, leaves.before)
        ? still
        : changed(leaves, leaves.before, left);
    };

    const fail = (reason: string): StepResult => ({
      ok: false,
      reason,
      expected: after,
      sameFrames: frames.size === 1 && !frames.has(undefined),
    });
    const { slot } = step;
    const text = stepText(step);
    const drop = dropPoint(lenses, step);
    /** The one way a Lens drag is sent. */
    const drag = async (start: Point, isOff: boolean): Promise<Told> => {
      if (!isOnLensPanel(start) || !isOnLensPanel(drop)) {
        throw new Error(
          `a Lens drag from ${pointText(start)} to ${pointText(drop)} is outside the Lens panel, so it is not sent`
        );
      }
      onDrag(lenses, false);
      await game.drag(start, drop, { instant: true });
      await wait(DROP_SETTLE_MS);
      const told = await tell(isOff);
      if (told.outcome !== "arrived" && told.outcome !== "untold") {
        await keepFrame(`lens-${told.outcome}`);
      }
      return told;
    };
    const done = (outcome: Outcome, start: Point): StepResult => {
      onDrag(after, outcome === "arrived");
      if (step.to === null) {
        before.set(slot, start);
      } else {
        before.delete(slot);
      }
      return { ok: true, lenses: after, told: outcome === "arrived" };
    };

    /** Whether a press that may take another Lens can be sent: only an alike
     *  one of the target, which goes back there, or of the old place, which
     *  two lines then tell. */
    const isSeen = (at: Point, places: readonly Lens[][]): boolean =>
      places.every((place) => {
        const taken = lensAt(place, at);
        if (taken === null || taken === slot) {
          return true;
        }
        const { kind, observation } = place[taken]!;
        return (
          kind === step.kind &&
          observation !== null &&
          (observation === step.to ||
            (observation === step.from &&
              step.leaves !== null &&
              step.twin !== null))
        );
      });

    /** Whether the alike Lens of the old place is still there. */
    const isTwinThere = async (outcome: Outcome): Promise<boolean> => {
      const { arrives, leaves, twin } = step;
      const check = outcome === "arrived" ? twin : leaves;
      if (check === null) {
        return true;
      }
      // The line that said it arrived said this too.
      if (
        outcome === "arrived" &&
        check.line === arrives?.line &&
        check.observation === arrives.observation
      ) {
        return true;
      }
      const there = outcome === "arrived" ? check.after : check.gone;
      const value = await read(check, there);
      if (value !== null && agrees(value, there)) {
        return true;
      }
      await keepFrame("lens-old-place");
      log(
        "warn",
        `another Lens may have come in its place: ${lineText(check)} reads ${digits(value)}, and would read ${digits(there)}`
      );
      return false;
    };

    /** The Lens is on no Observation: drops it on its target from where it can
     *  lie. Null when it still did not arrive. */
    const dropAgain = async (
      couldLie: readonly Lens[][]
    ): Promise<StepResult | null> => {
      let places = couldLie.filter(
        (place) => place[slot]!.observation === null
      );
      /** Presses sent that would have taken it from there. */
      const tried = new Map<Lens[], number>();
      const triesAt = (place: Lens[]): number => tried.get(place) ?? 0;
      const refused = new Set<Lens[]>();
      const refuse = (place: Lens[], why: string): void => {
        refused.add(place);
        log(
          "warn",
          `the ${KIND_NAMES[step.kind]} is not taken from ${pointText(middleOf(place, slot))}, where it can lie: ${why}`
        );
      };
      for (let presses = 0; presses < MOST_DROPS_AGAIN;) {
        const [place] = places
          .filter((one) => !refused.has(one) && triesAt(one) < DROPS_AGAIN)
          .sort((a, b) => triesAt(a) - triesAt(b));
        if (place === undefined) {
          return null;
        }
        const sure = sureGrabPoint(place, slot, places);
        const start = sure ?? grabPoint(place, slot);
        if (start === null) {
          refuse(
            place,
            isOnLensPanel(middleOf(place, slot))
              ? "every press there takes another Lens"
              : "that is outside the Lens panel"
          );
          continue;
        }
        if (sure === null && !isSeen(start, places)) {
          refuse(place, "a press there could take another Lens unseen");
          continue;
        }
        presses++;
        for (const one of places) {
          if (lensAt(one, start) === slot) {
            tried.set(one, triesAt(one) + 1);
          }
        }
        const { outcome, line } = await drag(start, true);
        if (sure === null && !(await isTwinThere(outcome))) {
          return null;
        }
        if (outcome === "arrived") {
          return done(outcome, start);
        }
        log("warn", `it did not arrive: ${line}`);
        if (outcome !== "unchanged") {
          return null;
        }
        // A drop lost again leaves it at yet another place.
        places = withPlaces(
          places,
          placesAfterLoss(places, slot, start, drop),
          slot
        );
      }
      return null;
    };

    frames.add((await readRate(deps, "total", null, null)).frame);
    const grab = grabPoint(lenses, slot);
    if (grab === null) {
      const middle = middleOf(lenses, slot);
      const why = isOnLensPanel(middle)
        ? "another Lens lies over it"
        : "that is outside the Lens panel";
      log("warn", `the ${text} is not sent, from ${pointText(middle)}: ${why}`);
      return fail(
        `no press takes the Lens of the ${text}, at ${pointText(middle)}: ${why}`
      );
    }
    const old = before.get(slot);
    // Where it can lie, by every press sent: a drag onto the empty clipboard can
    // have left it at its old place.
    let places = old
      ? withPlaces([lenses], [lyingAt(lenses, slot, old)], slot)
      : [lenses];
    for (let drags = 1; ; drags++) {
      const { outcome, line } = await drag(grab, false);
      if (outcome === "arrived" || outcome === "untold") {
        return done(outcome, grab);
      }
      const lost = placesAfterLoss(places, slot, grab, drop);
      const isLast = drags === DRAGS;
      const isLoose = step.from === null;
      // From the clipboard no line tells a lost drop from a lost drag, so the
      // next press must be safe for both.
      if (outcome === "gone" || (outcome === "unchanged" && isLoose)) {
        places = isLoose
          ? withPlaces(places, lost, slot)
          : withPlaces(lost, places, slot);
        const what =
          outcome === "gone"
            ? `the ${KIND_NAMES[step.kind]} left ${placeOf(step.from)} and did not arrive on ${placeOf(step.to)} (${line})`
            : `the ${text} did not arrive (${line})`;
        log("warn", `${what}: drop it again from where it can lie`);
        return (await dropAgain(places)) ?? fail(what);
      }
      if (outcome === "differs") {
        return fail(`what became of the ${text} is not clear (${line})`);
      }
      // It is still on its Observation.
      onDrag(lenses, true);
      if (isLast) {
        return fail(
          `the game took none of ${DRAGS} drags of the ${text} (${line})`
        );
      }
      log("warn", `the drag of the ${text} did nothing (${line}): once more`);
    }
  };

  return { play };
};
