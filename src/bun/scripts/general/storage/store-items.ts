import { logger } from "../../../utils/index";
import { always, defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";

const DEPOSIT_ALL = "ui/codex/quik-ref/storage/deposit_all";

export default defineScript({
  id: "general.storeItems.run",
  name: "Store Items",
  startsOver: always,
  run: async ({ token, game }) => {
    token.throwIfCancelled();
    logger.log("Store items script: navigating to Storage...");
    await navigation.quickRef.toStorage(game);

    // Check if deposit_all.png is visible (quick check with 100ms timeout)
    token.throwIfCancelled();
    logger.log("Checking if deposit_all button is visible...");
    const isDepositAllVisible = await game.look({ image: DEPOSIT_ALL });

    if (isDepositAllVisible.length > 0) {
      logger.log("deposit_all button is visible, clicking it...");
      const clicked =
        (await game.clickWhenSeen({ image: DEPOSIT_ALL })) !== null;
      if (!clicked) {
        logger.log("Failed to click deposit_all button");
      }
    } else {
      logger.log(
        "deposit_all button not visible, clicking info.png to open info screen..."
      );
      const infoClicked =
        (await game.clickWhenSeen({
          image: "ui/codex/quik-ref/storage/info",
        })) !== null;
      if (infoClicked) {
        logger.log("Info screen opened, now clicking deposit_all...");
        const depositAllClicked =
          (await game.clickWhenSeen({ image: DEPOSIT_ALL })) !== null;
        if (!depositAllClicked) {
          logger.log("Failed to click deposit_all button after opening info");
        }
      } else {
        logger.log("Failed to click info.png");
      }
    }

    // Click deposit_cash.png
    token.throwIfCancelled();
    logger.log("Clicking deposit_cash button...");
    const depositCashClicked =
      (await game.clickWhenSeen({
        image: "ui/codex/quik-ref/storage/deposit_cash",
      })) !== null;
    if (!depositCashClicked) {
      logger.log("Failed to click deposit_cash button");
    }

    // Click deposit_cash_max.png
    token.throwIfCancelled();
    logger.log("Clicking deposit_cash_max button...");
    const depositCashMaxClicked =
      (await game.clickWhenSeen({
        image: "ui/codex/quik-ref/storage/deposit_cash_max",
      })) !== null;
    if (!depositCashMaxClicked) {
      logger.log("Failed to click deposit_cash_max button");
    }

    // Click ui/items.png
    token.throwIfCancelled();
    logger.log("Clicking ui/items button...");
    const itemsClicked =
      (await game.clickWhenSeen({ image: "ui/items" })) !== null;
    if (!itemsClicked) {
      logger.log("Failed to click ui/items button");
    }
  },
});
