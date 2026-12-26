// Who asked the Queue to run an item next, for which jobs, and what they are
// told of how that Run ended (#671, ADR 0090).

import { errorMessage } from "../../shared/error-message";
import { logger } from "../utils/logger";

/** How a Run that somebody asked for ended. */
export type RunEnd =
  /** `result` is what the Script returned. It does not say that the work was
   *  done: see ADR 0093. */
  | { how: "completed"; result: unknown }
  | { how: "failed"; error: string }
  /** Stopped by the player: for good with × and panic; after a pause an item
   *  that has come back before, or that recurs, runs again. */
  | { how: "cancelled"; runsAgain: boolean }
  /** The game froze. */
  | { how: "cut-off"; startsOver: boolean }
  /** The Run will not come: its item left the Queue first, or "clear all"
   *  dropped it while an earlier Run of the item was in progress. */
  | { how: "removed" };

/** Whether the same Run comes again, so that its asker hears of it again. */
export const comesAgain = (end: RunEnd): boolean =>
  (end.how === "cancelled" && end.runsAgain) ||
  (end.how === "cut-off" && end.startsOver);

export type RunAsk = {
  /** The Script's jobs to do; all of them when left out. */
  jobs?: readonly string[];
  /** Told when the Run starts, before it can send input; also of each one that
   *  comes again. */
  onStarted?: () => void;
  /**
   * Told once of each end. The first end is the last, unless it says that the
   * Run comes again: then that Run keeps the jobs and its end is told too.
   * What it asks of the Queue at once comes before the next Run starts.
   */
  onEnded?: (end: RunEnd) => void;
};

const tellStarted = (ask: RunAsk | null): void => {
  try {
    ask?.onStarted?.();
  } catch (error) {
    logger.error(
      `queue: whoever asked for a Run failed on its start - ${errorMessage(error)}`
    );
  }
};

const tellAsker = (ask: RunAsk | null, end: RunEnd): void => {
  try {
    ask?.onEnded?.(end);
  } catch (error) {
    logger.error(
      `queue: whoever asked for a Run failed on its end - ${errorMessage(error)}`
    );
  }
};

/** The asks of each Queue item, for its next Runs in order. Null is a Run that
 *  nobody asked for and that comes again before one that somebody did. */
export const createRunAsks = () => {
  const asks = new Map<string, (RunAsk | null)[]>();

  return {
    add: (itemId: string, ask: RunAsk): void => {
      asks.set(itemId, [...(asks.get(itemId) ?? []), ask]);
    },

    /** Forgets one ask that has not started; nobody is told. */
    drop: (itemId: string, ask: RunAsk): void => {
      const left = (asks.get(itemId) ?? []).filter((one) => one !== ask);
      if (left.some((one) => one !== null)) {
        asks.set(itemId, left);
      } else {
        asks.delete(itemId);
      }
    },

    isAsked: (itemId: string): boolean => asks.has(itemId),

    /** The item's Run starts: the ask it answers, null when nobody asked. */
    take: (itemId: string): RunAsk | null => {
      const [ask = null, ...rest] = asks.get(itemId) ?? [];
      if (rest.length === 0) {
        asks.delete(itemId);
      } else {
        asks.set(itemId, rest);
      }
      return ask;
    },

    /** Puts the ask of a Run that comes again before the item's others. */
    keep: (itemId: string, ask: RunAsk | null, end: RunEnd): void => {
      const others = asks.get(itemId) ?? [];
      if (comesAgain(end) && (ask !== null || others.length > 0)) {
        asks.set(itemId, [ask, ...others]);
      }
    },

    tellStarted,
    tell: tellAsker,

    /** Drops the asks of all items but those to keep, and tells their askers. */
    tellRemoved: (isKept: (itemId: string) => boolean): void => {
      const gone = [...asks].filter(([itemId]) => !isKept(itemId));
      // All are forgotten first: an asker may ask the Queue for more.
      for (const [itemId] of gone) {
        asks.delete(itemId);
      }
      for (const ask of gone.flatMap(([, removed]) => removed)) {
        tellAsker(ask, { how: "removed" });
      }
    },
  } as const;
};
