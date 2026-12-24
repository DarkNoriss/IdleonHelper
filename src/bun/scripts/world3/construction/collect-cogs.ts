import type { Rect } from "../../../game/game";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import { logger } from "../../../utils/logger";
import { always, defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import {
  COGS_STEP,
  COLLECT_ULTIMATE_COGS,
  SPARE_COLUMNS,
  SPARE_FIRST_COORDS,
  SPARE_ROWS,
} from "./construction-constants";

export default defineScript({
  id: "world3.construction.collectCogs",
  name: "Collect Cogs",
  startsOver: always,
  run: async ({ token, game }) => {
    logger.log("Navigating to cogs tab...");
    const navigationSuccess = await navigation.construction.toCogsTab(game);
    if (!navigationSuccess) {
      logger.log("Failed to navigate to cogs tab, stopping script");
      return;
    }

    logger.log("Ensuring cog shelf is open...");
    await navigation.construction.ensureCogShelfOn(game);

    logger.log("Ensuring last page...");
    await navigation.construction.ensureLastPage(game);

    logger.log("Ensuring trash is closed...");
    await navigation.construction.ensureTrashOff(game);

    // Calculate spare area bounds with 4px padding
    const PADDING = 4;
    const lastSpareX = SPARE_FIRST_COORDS.x + (SPARE_COLUMNS - 1) * COGS_STEP;
    const lastSpareY = SPARE_FIRST_COORDS.y + (SPARE_ROWS - 1) * COGS_STEP;
    const left = SPARE_FIRST_COORDS.x - PADDING;
    const top = SPARE_FIRST_COORDS.y - PADDING;
    const spareArea: Rect = {
      x: left,
      y: top,
      width: lastSpareX + COGS_STEP + PADDING - left,
      height: lastSpareY + COGS_STEP + PADDING - top,
    };

    const MAX_ITERATIONS = 250;
    let iteration = 0;

    while (iteration < MAX_ITERATIONS) {
      token.throwIfCancelled();

      logger.log("Checking if board is empty (within spare area)...");
      const isBoardEmpty = await game.look({
        image: "ui/codex/quik-ref/construction/board_empty",
        region: spareArea,
      });

      if (isBoardEmpty.length === 0) {
        logger.log("Board is not empty (spare is full), collection complete");
        break;
      }

      iteration++;
      logger.log(
        `Board is empty, clicking collect ultimate cogs button 10 times (iteration ${iteration}/${MAX_ITERATIONS})...`
      );

      const presetOptions = getClickOptionsFromPreset("4x");

      await game.click(COLLECT_ULTIMATE_COGS, { times: 10, ...presetOptions });
    }

    if (iteration >= MAX_ITERATIONS) {
      logger.log(`Reached maximum iterations (${MAX_ITERATIONS}), stopping`);
    }

    logger.log("Closing cog shelf...");
    await navigation.construction.ensureCogShelfOff(game);

    logger.log("Collect cogs completed successfully");
  },
});
