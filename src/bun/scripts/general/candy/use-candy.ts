// Candy's game-using loop, apart from game-nav so it runs under `bun test`
// against a Recording. Opening the Items screen is passed in: game-nav still
// reaches the game through the global `backendCommand` until it moves to the
// Game (#197). The utils are imported directly, not through the barrel, which
// pulls in Electrobun.

import type { Game } from "../../../game/game";
import {
  type CancellationToken,
  delay,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";

export type UseCandyDeps = {
  token: CancellationToken;
  game: Game;
  candyType: string;
  /** Opens the Items screen; false when it would not open. */
  openItems: (token: CancellationToken) => Promise<boolean>;
};

export const useCandy = async ({
  token,
  game,
  candyType,
  openItems,
}: UseCandyDeps): Promise<void> => {
  token.throwIfCancelled();
  logger.log(`Candy clicker: starting for candy_${candyType}...`);

  const candy = { image: `items/candy_${candyType}`, threshold: 0.96 };

  while (true) {
    token.throwIfCancelled();

    const itemsOpen = await openItems(token);
    if (!itemsOpen) {
      logger.error("Failed to navigate to Items screen");
      return;
    }

    // Holding the candy for 300ms uses it.
    const used = await game.clickWhenSeen(candy, {
      click: { holdTime: 300 },
    });

    if (used === null) {
      logger.log(`No more candy_${candyType} found. Done.`);
      return;
    }

    logger.log("Candy used. Waiting for Items to close...");
    await delay(200, token);
  }
};
