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
import { type BlockedLook, type FrozenGame, isSameStart } from "./blocked-look";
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
};

export type QueueBlock = ReturnType<typeof createQueueBlock>;

const buttonsFor = (reason: BlockReason): readonly BlockButton[] =>
  reason.kind === "other-character" ? ["go-on", "look-now"] : ["look-now"];

export const createQueueBlock = (deps: QueueBlockDeps) => {
  /** The block in force; a new `block` makes a new one, so an old look's
   *  answer is told apart. */
  let current: {
    reason: BlockReason;
    frozen: FrozenGame | null;
    waitMs: number;
    /** The Queue was emptied since: no character is kept any more. */
    isEmptied: boolean;
    /** The look under way, or the next, takes whoever is in play. */
    takesAnyone: boolean;
  } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let looking = false;

  const clearTimer = (): void => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const publish = (reason: BlockReason, nextLookAt: number | null): void =>
    deps.publish({
      kind: "blocked",
      reason,
      nextLookAt,
      buttons: buttonsFor(reason),
    });

  const end = (back: BackInPlay | null): void => {
    if (current === null) {
      return;
    }
    clearTimer();
    current = null;
    looking = false;
    logger.log("queue: no longer blocked");
    deps.publish(null);
    deps.goOn(back);
  };

  const planLook = (): void => {
    if (current === null) {
      return;
    }
    const { reason, waitMs } = current;
    timer = setTimeout(() => {
      if (current !== null) {
        current.waitMs = Math.min(waitMs * 2, LONGEST_WAIT_MS);
      }
      void look();
    }, waitMs);
    publish(reason, Date.now() + waitMs);
  };

  const look = async (): Promise<void> => {
    const asked = current;
    if (asked === null) {
      return;
    }
    clearTimer();
    looking = true;
    publish(asked.reason, null);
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
      asked.reason = {
        kind: "other-character",
        frozeWith: asked.frozen?.character?.calledInSave ?? null,
      };
    }
    logger.log(
      `queue: still blocked, ${result.because}${result.because === "no-look" ? ` (${result.error})` : ""}; next look in ${asked.waitMs / MINUTE_MS} min`
    );
    planLook();
  };

  const lookNow = (): void => {
    if (!looking) {
      void look();
    }
  };

  /** Goes on with whoever is in play, if anybody is; it holds for one look. */
  const goOnWithAnyone = (): void => {
    if (current !== null) {
      current.takesAnyone = true;
      lookNow();
    }
  };

  return {
    isBlocked: (): boolean => current !== null,

    /** The game that blocked the Queue, with what is kept of its character. */
    frozen: (): FrozenGame | null => current?.frozen ?? null,

    /**
     * Blocks the Queue, or gives the block a new reason; the looks start anew.
     * A Run in progress is not touched: block first, then cut it off. What is
     * kept of the character goes with `frozen`, so hand on `frozen()` when
     * only the reason is new.
     */
    block: (reason: BlockReason, frozen: FrozenGame | null = null): void => {
      clearTimer();
      looking = false;
      current = {
        reason,
        frozen,
        waitMs: FIRST_LOOK_MS,
        isEmptied: false,
        takesAnyone: false,
      };
      logger.warn(`queue: blocked, ${reason.kind}`);
      planLook();
    },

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
