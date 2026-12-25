import type { ClickOptions, Game, Point } from "../../game/game";

/**
 * What the screen says in the end: the wanted state is there, it still reads
 * as before the click (the game lost it), or it cannot be told.
 */
export type StateAnswer = "there" | "unchanged" | "unknown";

export type ReachState<S extends string | number> = {
  /** Reads the state; null when it cannot be told. It must look anew on each
   *  call, and never take "cannot tell" for one of the states. */
  read: () => Promise<S | null>;
  isThere: (state: S) => boolean;
  /** The only state to click on, where a click on another one does something
   *  else. */
  from?: S;
  click: Point;
  options?: ClickOptions;
  /** How long a click gets to show. */
  showsMs?: number;
  intervalMs?: number;
  /** The most clicks, the first one included. */
  maxClicks?: number;
};

export type ReachedState<S> = {
  answer: StateAnswer;
  /** The last read. */
  state: S | null;
  clicks: number;
};

export type ReachDeps = {
  game: Pick<Game, "click">;
  /** Throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
};

/** For what moves at the first look, such as a switch that slides. */
const SETTLES_MS = 1500;
/** The longest stall measured is about 1 s (#292), and then 2 s more: a slow
 *  game showed a click after more than 1.5 s (#314). */
const SHOWS_MS = 3500;
const INTERVAL_MS = 50;
const MAX_CLICKS = 3;

/**
 * Brings a state of the screen about with clicks on one point (ADR 0064). It
 * clicks only on a state it can read, waits for the change, and clicks again
 * only while the state still reads as before (docs/game-input.md).
 */
export const reachState = async <S extends string | number>(
  { game, wait, now }: ReachDeps,
  step: ReachState<S>
): Promise<ReachedState<S>> => {
  const until = async (
    ms: number,
    isDone: (state: S | null) => boolean
  ): Promise<S | null> => {
    const deadline = now() + ms;
    for (;;) {
      // Asked before the read, so the last read is never an early one.
      const isLast = now() >= deadline;
      const state = await step.read();
      if (isDone(state) || isLast) {
        return state;
      }
      await wait(step.intervalMs ?? INTERVAL_MS);
    }
  };
  const isThere = (state: S | null) => state !== null && step.isThere(state);

  const before = await until(SETTLES_MS, (state) => state !== null);
  if (before === null) {
    return { answer: "unknown", state: null, clicks: 0 };
  }
  if (step.isThere(before)) {
    return { answer: "there", state: before, clicks: 0 };
  }
  if (step.from !== undefined && before !== step.from) {
    return { answer: "unknown", state: before, clicks: 0 };
  }
  for (let clicks = 1; ; clicks++) {
    await game.click(step.click, step.options);
    const state = await until(step.showsMs ?? SHOWS_MS, isThere);
    if (isThere(state)) {
      return { answer: "there", state, clicks };
    }
    if (state !== before) {
      return { answer: "unknown", state, clicks };
    }
    if (clicks >= (step.maxClicks ?? MAX_CLICKS)) {
      return { answer: "unchanged", state, clicks };
    }
  }
};

/** Brings a state of the screen about, or ends the job with the step's name. */
export const reachOrStop = async <S extends string | number>(
  deps: ReachDeps,
  step: string,
  state: ReachState<S>
): Promise<void> => {
  const { answer, clicks, state: last } = await reachState(deps, state);
  if (answer === "there") {
    return;
  }
  const sent = `${clicks} click${clicks === 1 ? "" : "s"}`;
  if (answer === "unchanged") {
    throw new Error(`${step}: nothing changed after ${sent}`);
  }
  throw new Error(
    clicks === 0
      ? `${step}: the screen reads ${last ?? "nothing known"}, so nothing was clicked`
      : `${step}: what came of ${sent} cannot be told, the screen reads ${last ?? "nothing known"}`
  );
};
