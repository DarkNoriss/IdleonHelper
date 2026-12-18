import type { OptimalStep } from "../../../../types/construction";
import { backendCommand } from "../../../backend/index";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";
import { navigation } from "../../game-nav/index";
import {
  BOARD_FIRST_COORDS,
  COGS_STEP,
  SPARE_FIRST_COORDS,
  SPARE_ROWS,
} from "./construction-constants";

export const getSparePage = (y: number): number => {
  return Math.floor(y / SPARE_ROWS) + 1;
};

export const getSpareRowInPage = (y: number): number => {
  return y % SPARE_ROWS;
};

export const getSpareLocationAfterPageChange = (
  location: { x: number; y: number },
  targetPage: number
): { x: number; y: number } => {
  const rowInPage = getSpareRowInPage(location.y);
  const pageIndex = targetPage - 1;
  const newY = pageIndex * SPARE_ROWS + rowInPage;
  return {
    x: location.x,
    y: newY,
  };
};

const calculateBoardCoords = (
  x: number,
  y: number
): { x: number; y: number } => {
  return {
    x: BOARD_FIRST_COORDS.x + x * COGS_STEP,
    y: BOARD_FIRST_COORDS.y + y * COGS_STEP,
  };
};

const calculateSpareCoords = (
  x: number,
  y: number
): { x: number; y: number } => {
  const rowInPage = getSpareRowInPage(y);

  return {
    x: SPARE_FIRST_COORDS.x + x * COGS_STEP,
    y: SPARE_FIRST_COORDS.y + rowInPage * COGS_STEP,
  };
};

export default defineScript<[OptimalStep[]]>({
  id: "world3.construction.apply",
  name: "Apply Construction",
  run: async ({ args: [steps], token, game }) => {
    logger.log("Navigating to construction screen...");
    const navigationSuccess = await navigation.construction.toCogsTab(game);
    if (!navigationSuccess) {
      logger.log("Failed to navigate to cogs tab, stopping script");
      return;
    }

    logger.log("Ensuring cog shelf is off...");
    await navigation.construction.ensureCogShelfOff(game);

    logger.log("Ensuring trash is off...");
    await navigation.construction.ensureTrashOff(game);

    logger.log("Ensuring first page...");
    await navigation.construction.ensureFirstPage(game);

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      logger.log(`Processing step ${i + 1}/${steps.length}`);

      let fromCoords: { x: number; y: number };
      let toCoords: { x: number; y: number };

      if (step.from.location === "board") {
        fromCoords = calculateBoardCoords(step.from.x, step.from.y);
      } else {
        const fromPage = getSparePage(step.from.y);
        await navigation.construction.navigateToPage(fromPage, game, token);
        fromCoords = calculateSpareCoords(step.from.x, step.from.y);
      }

      if (step.to.location === "board") {
        toCoords = calculateBoardCoords(step.to.x, step.to.y);
      } else {
        const toPage = getSparePage(step.to.y);
        await navigation.construction.navigateToPage(toPage, game, token);
        toCoords = calculateSpareCoords(step.to.x, step.to.y);
      }

      logger.log(
        `Dragging from (${fromCoords.x}, ${fromCoords.y}) to (${toCoords.x}, ${toCoords.y})`
      );
      await backendCommand.drag(fromCoords, toCoords, { instant: true }, token);
    }

    logger.log("Optimized board applied successfully");
  },
});
