// Frozen Frames (#243, ADR 0012, ADR 0016): Frames that stay as they were
// though the game keeps running and taking input. Auto sends no input on
// them: it ends the Cycle and comes back after 1 min, doubling to 10 min
// while the Frames stay frozen.
//
// Frames come from PrintWindow (ADR 0016), fresh while the Windows session is
// locked or disconnected, so the session is not a sign. The one sign: after
// an action, a timed-out wait whose Frame is byte-identical to the one before
// it. That one is read again once; still identical, a Save newer than the
// action that shows it changed the watched Slots means the game took the
// input the Frame does not show (frozen), and otherwise the input was dropped
// (the caller replans).

import type { SlotsRead } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import { slotState, sushiSaveOf } from "./board-reader";

/** The first wait after Frozen Frames, and the most it doubles to. */
export const FROZEN_FIRST_MINUTES = 1;
export const FROZEN_MAX_MINUTES = 10;

/** Ends the Cycle: no more input. `why` finishes "Frozen Frames: ...". */
export class FrozenFrames extends Error {
  constructor(readonly why: string) {
    super(`Frozen Frames: ${why}`);
    this.name = "FrozenFrames";
  }
}

/** Kept across Cycles: the last wait while frozen, null when the Frames are live. */
export type FrozenState = { waitMinutes: number | null };

export const createFrozenState = (): FrozenState => ({ waitMinutes: null });

/** The app's state, kept across Runs (one Cycle is one Run). */
export const frozenState: FrozenState = createFrozenState();

/** Records one more frozen Cycle; returns its wait in minutes. */
export const frozenWait = (state: FrozenState): number => {
  state.waitMinutes =
    state.waitMinutes === null
      ? FROZEN_FIRST_MINUTES
      : Math.min(FROZEN_MAX_MINUTES, state.waitMinutes * 2);
  return state.waitMinutes;
};

/** A Board wait that ran out with no watched Slot changed. */
export type TimedOutWait = {
  /** The read the wait compared with (before the action). */
  previous: SlotsRead;
  /** What the wait answered. */
  result: SlotsRead;
  watch: readonly number[];
  /** When the Script last acted on a watched Slot (epoch ms). */
  actedAt: number | undefined;
  /** The same wait again. */
  retry: () => Promise<SlotsRead>;
};

const sameFrame = (a: SlotsRead, b: SlotsRead): boolean =>
  a.frame !== undefined && a.frame === b.frame;

/**
 * Whether a Save newer than the action shows a watched Slot other than the
 * Frame before it did: the game took the input the Frame does not show.
 */
const saveShowsAction = (save: RunSave, wait: TimedOutWait): boolean => {
  const sushi = sushiSaveOf(save.latest());
  if (
    sushi === null ||
    wait.actedAt === undefined ||
    sushi.receivedAt <= wait.actedAt
  ) {
    return false;
  }
  return wait.watch.some((at) => {
    const read = wait.previous.slots[at];
    if (read === undefined) {
      return false;
    }
    const state = slotState(read);
    if (state.kind !== "tier" && state.kind !== "empty") {
      return false;
    }
    const shown = state.kind === "tier" ? state.tier : null;
    const tier = sushi.tiers[at] ?? -1;
    return (tier < 0 ? null : tier + 1) !== shown;
  });
};

/**
 * Judges a timed-out Board wait: throws `FrozenFrames` on a Frozen Frame,
 * else answers the read to go on with (the retry's, when the Frame was
 * byte-identical and was read again).
 */
export const judgeTimedOutWait = async (
  save: RunSave,
  wait: TimedOutWait
): Promise<SlotsRead> => {
  if (!sameFrame(wait.previous, wait.result)) {
    return wait.result;
  }
  const again = await wait.retry();
  if (!again.timedOut || !sameFrame(wait.previous, again)) {
    return again;
  }
  if (saveShowsAction(save, wait)) {
    throw new FrozenFrames(
      "the Frame stays byte-identical after an action a newer Save shows"
    );
  }
  return again;
};
