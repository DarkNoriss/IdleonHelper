import { delay, logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";

export default defineScript<[string]>({
  id: "general.candy.run",
  name: "Candy",
  run: async ({ token, game, args: [candyType] }) => {
    token.throwIfCancelled();
    logger.log(`Candy clicker: starting for candy_${candyType}...`);

    const candy = { image: `items/candy_${candyType}`, threshold: 0.96 };

    while (true) {
      token.throwIfCancelled();

      const itemsOpen = await navigation.ui.toItems(token);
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
  },
});
