import { critters, trapConfigs } from "../../../../parsers/trapping";
import type { Game, Point } from "../../../game/game";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { defineScript } from "../../define-script";
import { closeMenu } from "../../keys";

const FAST_CLICK = { times: 10, interval: 30, holdTime: 15 };
const NAV_DELAY = 200;

const sortRowMajor = (points: Point[]): Point[] => {
  return [...points].sort((a, b) => {
    const rowThreshold = 30;
    const rowDiff = a.y - b.y;
    if (Math.abs(rowDiff) > rowThreshold) {
      return rowDiff;
    }
    return a.x - b.x;
  });
};

const clickFast = async (image: string, game: Game): Promise<void> => {
  const clicked = await game.clickWhenSeen({ image }, { click: FAST_CLICK });
  if (clicked === null) {
    throw new Error(`Could not find ${image}`);
  }
};

export default defineScript<[string, string, string]>({
  id: "world3.trapping.placeTraps",
  name: "Place Traps",
  // It deletes every trap before it places the first.
  cutOffNote: "Some characters may have no trap now.",
  run: async ({ token, game, args: [critter, trapType, timer] }) => {
    if (!critters.some((c) => c.value === critter)) {
      throw new Error(`Unknown critter: ${critter}`);
    }

    const trapIndex = trapConfigs.findIndex((t) => t.value === trapType);
    if (trapIndex === -1) {
      throw new Error(`Unknown trap type: ${trapType}`);
    }

    const selectedTrap = trapConfigs[trapIndex]!;
    const timerIndex = selectedTrap.timers.indexOf(timer);
    if (timerIndex === -1) {
      throw new Error(`Unknown timer ${timer} for trap type ${trapType}`);
    }

    const trapImage = `trapping/trapping_trap_${trapType}`;
    const critterImage = `trapping/trapping_critter_${critter}`;

    logger.log(
      `Place Traps: ${critter}, ${trapType} (page ${trapIndex + 1}), ${timer} (slot ${timerIndex})`
    );

    try {
      // Open trapping UI
      const isOpen = await game.look({
        image: "trapping/trapping_delete_trap",
      });
      if (isOpen.length === 0) {
        logger.log("Opening trapping UI...");
        await game.clickWhenSeen({ image: "trapping/trapping_drone" });
        await delay(250, token);
        const confirmed = await game.look({
          image: "trapping/trapping_delete_trap",
        });
        if (confirmed.length === 0) {
          throw new Error("Failed to open trapping UI");
        }
      }

      // Delete all existing traps
      logger.log("Deleting all traps...");
      await game.clickWhenSeen({ image: "trapping/trapping_delete_trap" });
      await delay(250, token);
      await game.clickWhenSeen({ image: "trapping/trapping_trash_all" });
      await closeMenu(game, token);

      // Reopen and select critter
      logger.log("Reopening UI, selecting critter...");
      await game.clickWhenSeen({ image: "trapping/trapping_drone" });
      await game.clickWhenSeen({ image: critterImage });

      // Navigate to first character
      const atFirstChar = await game.look({
        image: "trapping/trapping_char_back_off",
      });
      if (atFirstChar.length === 0) {
        logger.log("Navigating to first character...");
        await clickFast("trapping/trapping_char_back", game);
        await delay(NAV_DELAY, token);
      }

      // Character loop
      let characterNum = 1;
      let isFirstCharacter = true;
      let savedTimerCoords: Point | null = null;

      while (true) {
        token.throwIfCancelled();
        setState("placeTraps", { current: characterNum });
        logger.log(`Character ${characterNum}: placing trap...`);

        // Click place trap
        let placeTrapClicked = await game.clickWhenSeen({
          image: "trapping/trapping_place_trap",
        });

        if (placeTrapClicked === null) {
          const needsCritter = await game.look({
            image: "trapping/trapping_select_critter",
          });
          if (needsCritter.length > 0) {
            logger.log("Critter not selected, retrying...");
            await game.clickWhenSeen({ image: critterImage });
            placeTrapClicked = await game.clickWhenSeen({
              image: "trapping/trapping_place_trap",
            });
          }
          if (placeTrapClicked === null) {
            throw new Error(
              `Place Trap button not found for character ${characterNum}`
            );
          }
        }

        // Navigate to trap type page (first character only)
        if (isFirstCharacter) {
          const atFirstTrap = await game.look({
            image: "trapping/trapping_trap_back_off",
          });
          if (atFirstTrap.length === 0) {
            logger.log("Navigating to first trap page...");
            await clickFast("trapping/trapping_trap_back", game);
            await delay(NAV_DELAY, token);
          }

          if (trapIndex > 0) {
            logger.log(
              `Navigating to ${trapType} page (${trapIndex} clicks)...`
            );
            const nextBtn = await game.clickWhenSeen(
              { image: "trapping/trapping_trap_next" },
              { click: { times: trapIndex } }
            );
            if (nextBtn === null) {
              throw new Error("Trap next button not found");
            }
          }
        }

        // Verify trap type visible
        const trapVisible = await game.look({ image: trapImage });
        if (trapVisible.length === 0) {
          throw new Error(`Trap type ${trapType} not visible after navigation`);
        }

        // Select timer from grid
        if (isFirstCharacter || !savedTimerCoords) {
          const findResult = (await game.waitFor({ image: trapImage })).map(
            (s) => s.point
          );
          if (findResult.length === 0) {
            throw new Error(`No trap images found for ${trapType}`);
          }

          const sorted = sortRowMajor(findResult);
          if (timerIndex >= sorted.length) {
            throw new Error(
              `Timer index ${timerIndex} out of range (found ${sorted.length} positions)`
            );
          }

          savedTimerCoords = sorted[timerIndex]!;
          logger.log(
            `Timer grid: ${sorted.length} slots, picking ${timer} at (${savedTimerCoords.x}, ${savedTimerCoords.y})`
          );
        }

        await game.click(savedTimerCoords, FAST_CLICK);

        // Return to character select
        await game.clickWhenSeen({ image: "trapping/trapping_drone" });
        await delay(300, token);

        // Check for next character
        const noMoreCharacters = await game.look({
          image: "trapping/trapping_char_next_off",
        });
        if (noMoreCharacters.length > 0) {
          break;
        }

        await game.clickWhenSeen({ image: "trapping/trapping_char_next" });

        isFirstCharacter = false;
        characterNum++;
      }

      // Close
      await closeMenu(game, token);
      logger.log(`Done! Placed traps for ${characterNum} characters.`);
    } finally {
      setState("placeTraps", { current: null });
    }
  },
});
