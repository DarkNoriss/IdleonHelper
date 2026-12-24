// Quitting the app while it closes the game (#460): a close that has begun is
// finished, because half a close leaves a process without a window behind. The backend does the
// closing in its own process, so the app only has to stay until it is done.

import type { GameProcess } from "../game/game-control";
import { logger } from "../utils/logger";

/** The ask, the force and the forced children of CloseLimits (GameSteps.cs), and a second to spare. */
const CLOSED_WITHIN_MS = (10 + 5 + 5 + 1) * 1000;
const LOOK_MS = 100;
/** Once the game itself is gone: the 1.5 s its child processes have (Children
 *  of CloseLimits), and a second in which the backend ends the ones left. */
const CHILDREN_MS = 2500;

const isProcessThere = (id: number): boolean => {
  try {
    process.kill(id, 0);
    return true;
  } catch (error) {
    return (error as { code?: string }).code !== "ESRCH";
  }
};

/**
 * Blocks until the game being closed is gone, 24 s at most. For `before-quit`
 * only: nothing after that handler runs, so there is nothing to await.
 */
export const waitForClose = (
  closing: GameProcess | null,
  {
    isThere = isProcessThere,
    sleep = Bun.sleepSync,
  }: {
    isThere?: (processId: number) => boolean;
    sleep?: (ms: number) => void;
  } = {}
): void => {
  if (closing === null) {
    return;
  }
  logger.log("The game is being closed; the app quits after that");
  for (let waited = 0; isThere(closing.id); waited += LOOK_MS) {
    if (waited >= CLOSED_WITHIN_MS) {
      logger.warn("The game is still there; the app quits anyway");
      return;
    }
    sleep(LOOK_MS);
  }
  sleep(CHILDREN_MS);
};
