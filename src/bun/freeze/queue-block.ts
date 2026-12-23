// A Blocked Queue (CONTEXT.md, #457, #460): while it is blocked no Run of the
// Queue starts, no item is lost, and the app looks at the game now and then.
// The engine only asks `isBlocked`; why, for how long and what the player
// reads is here.

import { errorMessage } from "../../shared/error-message";
import type { BlockedQueue, BlockReason } from "../../shared/freeze";
import type { StillPicture } from "../game/game-control";
import { logger } from "../utils/logger";
import type { InPlayLook } from "./in-play";

const MINUTE_MS = 60_000;
const FIRST_LOOK_MS = MINUTE_MS;
const LONGEST_WAIT_MS = 10 * MINUTE_MS;

export type QueueBlockDeps = {
  /**
   * Whether a character is in play; it must send no input. `frozen` is the
   * game of the proof as it was last seen, null without a proof.
   */
  look: (frozen: StillPicture | null) => Promise<InPlayLook>;
  /** Shows the block to the player; null when it ended. */
  publish: (blocked: BlockedQueue | null) => void;
  /** Lets the Queue run again. */
  goOn: () => void;
};

export type QueueBlock = ReturnType<typeof createQueueBlock>;

export const createQueueBlock = (deps: QueueBlockDeps) => {
  /** The block in force; a new reason makes a new one, so an old look's
   *  answer is told apart. */
  let current: {
    reason: BlockReason;
    frozen: StillPicture | null;
    waitMs: number;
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
      buttons: ["look-now"],
    });

  const end = (): void => {
    if (current === null) {
      return;
    }
    clearTimer();
    current = null;
    looking = false;
    logger.log("queue: no longer blocked");
    deps.publish(null);
    deps.goOn();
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
    let result: InPlayLook;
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
    if (result.inPlay) {
      logger.log("queue: a character is in play");
      end();
      return;
    }
    logger.log(
      `queue: still blocked, ${result.because}${result.because === "no-look" ? ` (${result.error})` : ""}; next look in ${asked.waitMs / MINUTE_MS} min`
    );
    planLook();
  };

  return {
    isBlocked: (): boolean => current !== null,

    /**
     * Blocks the Queue, or gives the block a new reason; the looks start anew.
     * A Run in progress is not touched: block first, then cut it off.
     * `frozen` is the last look of a proof, so the looks know the same game.
     */
    block: (reason: BlockReason, frozen: StillPicture | null = null): void => {
      clearTimer();
      looking = false;
      current = { reason, frozen, waitMs: FIRST_LOOK_MS };
      logger.warn(`queue: blocked, ${reason.kind}`);
      planLook();
    },

    /**
     * The planned look, sooner. The next one counts from it and does not wait
     * longer for it. Nothing when not blocked or while a look is under way.
     */
    lookNow: (): void => {
      if (!looking) {
        void look();
      }
    },

    /** Ends the block without a look: the Queue goes on. */
    end,
  } as const;
};
