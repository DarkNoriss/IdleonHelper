// A Blocked Queue (CONTEXT.md, #457, #460, #461): while it is blocked no Run of
// the Queue starts, no item is lost, and the app looks at the game now and
// then. The engine only asks `isBlocked`; why, for how long, who has to be in
// play again and what the player reads is here.

import { errorMessage } from "../../shared/error-message";
import type {
  BlockButton,
  BlockedQueue,
  BlockReason,
} from "../../shared/freeze";
import type { GameProcess } from "../game/game-control";
import { logger } from "../utils/logger";
import type { BlockedLook, FrozenGame } from "./blocked-look";
import { isSameStart } from "./false-proof";
import type { KeptCharacter } from "./kept-character";

const MINUTE_MS = 60_000;
const FIRST_LOOK_MS = MINUTE_MS;
const LONGEST_WAIT_MS = 10 * MINUTE_MS;

/** With what the Queue goes on, as the look that ended the block saw it. */
export type BackInPlay = {
  readonly process: GameProcess;
  /** Whether this is another start of the game than the one that blocked the
   *  Queue; null when that one is not known. */
  readonly isRestarted: boolean | null;
  /** `other`: the player said to go on with another character. `unknown`: no
   *  name was kept to compare. */
  readonly character: "same" | "other" | "unknown";
};

export type QueueBlockDeps = {
  /**
   * Whether the character the game froze with is in play, or any when none is
   * known; it must send no input. Null: nothing is known of the game.
   */
  look: (frozen: FrozenGame | null) => Promise<BlockedLook>;
  /** Shows the block to the player; null when it ended. */
  publish: (blocked: BlockedQueue | null) => void;
  /** Lets the Queue run again; null when the block ended without a look. */
  goOn: (back: BackInPlay | null) => void;
  /** Whether a Game restart could go on now, if the player said so; without it
   *  none can. */
  canTry?: () => boolean;
  /**
   * The right character is in play in this start of the game. True: the Game
   * restart takes over from here and ends the block itself.
   */
  arrives?: (process: GameProcess, takesAnyone: boolean) => boolean;
};

export type QueueBlock = ReturnType<typeof createQueueBlock>;

const buttonsFor = (
  reason: BlockReason,
  canTry: boolean
): readonly BlockButton[] => {
  switch (reason.kind) {
    case "other-character":
      return ["go-on", "look-now"];
    case "frozen":
    case "stopped":
      if (!reason.canRestart) {
        return ["look-now"];
      }
      // While it is off the switch is the button.
      return canTry ? ["try-now"] : [];
    case "frozen-again":
    case "step-failed":
    case "tries-used":
    case "closes-used":
      return [canTry ? "try-now" : "look-now"];
    default:
      return ["look-now"];
  }
};

/** The same, for a restart that can no longer be. */
const withoutRestart = (reason: BlockReason): BlockReason => {
  if (reason.kind === "frozen-again") {
    return { kind: "frozen", since: reason.since, canRestart: false };
  }
  return "canRestart" in reason ? { ...reason, canRestart: false } : reason;
};

export const createQueueBlock = (deps: QueueBlockDeps) => {
  /** The block in force; a new `block` makes a new one, so an old look's
   *  answer is told apart. */
  let current: {
    reason: BlockReason;
    /** While another character is in play: what counts again without one. */
    before: { reason: BlockReason; nextTryAt: number | null } | null;
    frozen: FrozenGame | null;
    waitMs: number;
    /** The Queue was emptied since: no character is kept any more. */
    isEmptied: boolean;
    /** The look under way, or the next, takes whoever is in play. */
    takesAnyone: boolean;
    /** When the next look is; null while there is one. */
    nextLookAt: number | null;
    /** When the Game restart goes on by itself; its timer is not here. */
    nextTryAt: number | null;
    /** A Game restart leads: no look, and nothing is published. */
    isHeld: boolean;
  } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let looking = false;

  const clearTimer = (): void => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const publish = (): void => {
    if (current !== null && !current.isHeld) {
      const { reason, nextLookAt, nextTryAt } = current;
      deps.publish({
        kind: "blocked",
        reason,
        nextLookAt,
        nextTryAt,
        buttons: buttonsFor(reason, deps.canTry?.() ?? false),
      });
    }
  };

  /** Ends the block; whether there was one. */
  const release = (): boolean => {
    if (current === null) {
      return false;
    }
    clearTimer();
    current = null;
    looking = false;
    logger.log("queue: no longer blocked");
    deps.publish(null);
    return true;
  };

  const end = (back: BackInPlay | null): void => {
    if (release()) {
      deps.goOn(back);
    }
  };

  const planLook = (): void => {
    if (current === null) {
      return;
    }
    const { waitMs } = current;
    timer = setTimeout(() => {
      if (current !== null) {
        current.waitMs = Math.min(waitMs * 2, LONGEST_WAIT_MS);
      }
      void look();
    }, waitMs);
    current.nextLookAt = Date.now() + waitMs;
    publish();
  };

  const look = async (): Promise<void> => {
    const asked = current;
    if (asked === null) {
      return;
    }
    clearTimer();
    looking = true;
    asked.nextLookAt = null;
    publish();
    let result: BlockedLook;
    try {
      result = await deps.look(asked.frozen);
    } catch (error) {
      result = {
        inPlay: false,
        because: "no-look",
        error: errorMessage(error),
      };
    }
    if (current !== asked) {
      return;
    }
    looking = false;
    const takesAnyone = asked.takesAnyone || asked.isEmptied;
    asked.takesAnyone = false;
    if (
      result.inPlay ||
      (result.because === "other-character" && takesAnyone)
    ) {
      const { process } = result.picture;
      if (result.inPlay && deps.arrives?.(process, takesAnyone)) {
        return;
      }
      const back: BackInPlay = {
        process,
        isRestarted:
          asked.frozen && !isSameStart(process, asked.frozen.process),
        character: result.inPlay ? result.character : "other",
      };
      logger.log(
        `queue: a character is in play (${back.character === "unknown" ? "not compared" : `the ${back.character} one`}), ${back.isRestarted === null ? "nothing is known of the game before" : `the game was ${back.isRestarted ? "" : "not "}restarted`}`
      );
      end(back);
      return;
    }
    if (result.because === "other-character") {
      asked.before ??= { reason: asked.reason, nextTryAt: asked.nextTryAt };
      asked.reason = {
        kind: "other-character",
        frozeWith: asked.frozen?.character?.calledInSave ?? null,
      };
      // From here on the player has the word.
      asked.nextTryAt = null;
    } else if (
      asked.before !== null &&
      (result.because === "main-menu" || result.because === "no-look")
    ) {
      const { reason, nextTryAt } = asked.before;
      asked.before = null;
      asked.reason = reason;
      asked.nextTryAt =
        nextTryAt !== null && nextTryAt > Date.now() ? nextTryAt : null;
    }
    logger.log(
      `queue: still blocked, ${result.because}${result.because === "no-look" ? ` (${result.error})` : ""}; next look in ${asked.waitMs / MINUTE_MS} min`
    );
    planLook();
  };

  const lookNow = (): void => {
    if (!looking && current?.isHeld !== true) {
      void look();
    }
  };

  /** Goes on with whoever is in play, if anybody is; it holds for one look. */
  const goOnWithAnyone = (): void => {
    if (current !== null && !current.isHeld) {
      current.takesAnyone = true;
      lookNow();
    }
  };

  return {
    isBlocked: (): boolean => current !== null,

    /** Why it is blocked; null when it is not. */
    reason: (): BlockReason | null => current?.reason ?? null,

    /** The game that blocked the Queue, with what is kept of its character. */
    frozen: (): FrozenGame | null => current?.frozen ?? null,

    /**
     * Blocks the Queue, or gives the block a new reason; the looks start anew.
     * A Run in progress is not touched: block first, then cut it off. What is
     * kept of the character goes with `frozen`, so hand on `frozen()` when
     * only the reason is new. `nextTryAt` is only shown. `before`: what an
     * `other-character` goes back to when nobody is in play any more.
     */
    block: (
      reason: BlockReason,
      frozen: FrozenGame | null = null,
      nextTryAt: number | null = null,
      before: BlockReason | null = null
    ): void => {
      clearTimer();
      looking = false;
      current = {
        reason,
        before: before && { reason: before, nextTryAt: null },
        frozen,
        waitMs: FIRST_LOOK_MS,
        isEmptied: false,
        takesAnyone: false,
        nextLookAt: null,
        nextTryAt,
        isHeld: false,
      };
      logger.warn(`queue: blocked, ${reason.kind}`);
      planLook();
    },

    /**
     * A Game restart takes over: the Queue stays blocked, but there is no look
     * and nothing is published, until `block` or `end`. A look under way is
     * dropped.
     */
    hold: (): void => {
      if (current !== null) {
        clearTimer();
        looking = false;
        current = {
          ...current,
          takesAnyone: false,
          nextTryAt: null,
          isHeld: true,
        };
      }
    },

    /** The Game restart does not go on by itself any more. */
    dropNextTry: (): void => {
      if (current !== null) {
        current.nextTryAt = null;
        if (current.before !== null) {
          current.before.nextTryAt = null;
        }
        publish();
      }
    },

    /**
     * The game was not frozen after all and the Run that was held goes on. No
     * Script hears of it.
     */
    release: (): void => void release(),

    /** Keeps who was in play; not when the Queue was emptied meanwhile. */
    keep: (character: KeptCharacter): void => {
      if (current !== null && current.frozen !== null && !current.isEmptied) {
        current.frozen = { ...current.frozen, character };
      }
    },

    /**
     * The Queue was emptied: nothing waits for the character any more, so it
     * is dropped and whoever is in play ends the block.
     */
    dropCharacter: (): void => {
      if (current === null || current.isEmptied) {
        return;
      }
      current.isEmptied = true;
      if (current.frozen !== null) {
        current.frozen = { ...current.frozen, character: null };
      }
      current.reason = withoutRestart(current.reason);
      if (current.before !== null) {
        const reason = withoutRestart(current.before.reason);
        current.before = { reason, nextTryAt: null };
      }
      current.nextTryAt = null;
      publish();
      if (current.reason.kind === "other-character") {
        lookNow();
      }
    },

    /**
     * The planned look, sooner. The next one counts from it and does not wait
     * longer for it. Nothing when not blocked or while a look is under way.
     */
    lookNow,

    /**
     * The player says to go on with the character in play, whoever it is. A
     * look first: with nobody in play the Queue stays blocked.
     */
    goOnWithAnyone,

    /** Ends the block without a look: the Queue goes on, with what the caller
     *  knows of the game and the character. */
    end: (back: BackInPlay | null = null): void => end(back),
  } as const;
};
