import type { Game } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { delay, logger } from "../../../utils/index";
import {
  EMPEROR,
  EMPEROR_DEAD_CONFIRMS,
  EMPEROR_POLL_MS,
  W6_BOSS_MATCHER,
} from "./constants";

export const waitForEmperorDead = async (
  game: Game,
  token: CancellationToken
): Promise<void> => {
  logger.log("Waiting for emperor to die...");

  const emperor = { image: EMPEROR, matcher: W6_BOSS_MATCHER };
  let consecutiveMisses = 0;
  while (consecutiveMisses < EMPEROR_DEAD_CONFIRMS) {
    token.throwIfCancelled();
    const visible = await game.look(emperor);
    if (visible.length > 0) {
      consecutiveMisses = 0;
    } else {
      consecutiveMisses += 1;
    }
    await delay(EMPEROR_POLL_MS, token);
  }

  logger.log(
    `Emperor confirmed dead after ${EMPEROR_DEAD_CONFIRMS} consecutive misses`
  );
};
