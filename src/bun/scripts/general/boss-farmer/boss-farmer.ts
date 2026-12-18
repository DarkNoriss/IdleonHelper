import type { Game } from "../../../game/game";
import { setState } from "../../../state-hub";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { delay, logger } from "../../../utils/index";
import { defineScript } from "../../define-script";

const INITIAL_STATE = {
  avgIterationMs: 0,
  estimatedRemainingMs: 0,
};

export const runBossFarmerLoop = async ({
  token,
  game,
  total,
  logPrefix,
}: {
  token: CancellationToken;
  game: Game;
  total: number;
  logPrefix: string;
}): Promise<void> => {
  logger.log(`${logPrefix}: starting ${total} iterations...`);
  setState("bossFarmer", {
    iteration: 0,
    total,
    running: true,
    ...INITIAL_STATE,
  });

  let lastClickTime = 0;
  let totalTimedMs = 0;
  let timedIterations = 0;

  try {
    for (let i = 0; i < total; i++) {
      token.throwIfCancelled();

      logger.log(`Iteration ${i + 1}/${total}: waiting for repeat image...`);
      const result = await game.waitFor(
        { image: "general/repeat" },
        { timeoutMs: 120_000, intervalMs: 225 }
      );

      if (result.length === 0) {
        logger.error("Repeat image not found within timeout. Stopping.");
        return;
      }

      const matchPoint = result[0]!.point;
      logger.log("Found repeat image. Waiting 5s for loot...");

      token.throwIfCancelled();
      await delay(5000, token);

      if (i < total - 1) {
        logger.log(`Clicking to start fight ${i + 2}...`);
        token.throwIfCancelled();
        await game.click(matchPoint);
        await delay(500, token);

        const now = Date.now();
        if (lastClickTime > 0) {
          totalTimedMs += now - lastClickTime;
          timedIterations++;
        }
        lastClickTime = now;
      } else {
        logger.log("Last iteration complete. Skipping click.");
      }

      const remaining = total - (i + 1);
      let timing = INITIAL_STATE;

      if (timedIterations > 0) {
        const avgIterationMs = totalTimedMs / timedIterations;
        timing = {
          avgIterationMs,
          estimatedRemainingMs: avgIterationMs * remaining,
        };
      }

      setState("bossFarmer", {
        iteration: i + 1,
        total,
        running: true,
        ...timing,
      });
    }

    logger.log(`${logPrefix}: all ${total} iterations complete.`);
  } finally {
    setState("bossFarmer", {
      iteration: 0,
      total: 0,
      running: false,
      ...INITIAL_STATE,
    });
  }
};

export default defineScript<[number]>({
  id: "general.bossFarmer.run",
  name: "Boss Farmer",
  run: ({ token, game, args: [totalIterations] }) =>
    runBossFarmerLoop({
      token,
      game,
      total: totalIterations,
      logPrefix: "Boss Farmer",
    }),
});
