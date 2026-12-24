import { PRESET_CONFIGS } from "../../../../parsers/card-presets";
import type { Game, Point } from "../../../game/game";
import { getClickOptionsFromPreset } from "../../../game/game-defaults";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { always, defineScript } from "../../define-script";
import { codex } from "../../game-nav/codex";
import { closeMenu } from "../../keys";

export const selectCardPreset = async (
  slot: number,
  token: CancellationToken,
  game: Game
): Promise<void> => {
  const config = PRESET_CONFIGS.find((p) => p.slot === slot);
  if (!config) {
    throw new Error(`No preset config for slot ${slot}`);
  }
  if (!config.setImage) {
    throw new Error(`No set image defined for preset ${config.name}`);
  }
  logger.log(`Selecting card set for preset: ${config.name}`);

  // Step 1: Navigate to cards
  const navigated = await codex.toCards(game);
  if (!navigated) {
    throw new Error("Failed to navigate to Cards");
  }

  // Step 2: Click the preset slot
  const presetImage = `ui/codex/cards/card_preset_${config.slot}`;
  const presetClicked = await game.clickWhenSeen({ image: presetImage });
  if (presetClicked === null) {
    throw new Error(`Failed to find preset slot ${config.slot}`);
  }
  logger.log(`Clicked preset slot ${config.slot}`);

  // Step 3: Open card sets panel (it may already be open by default)
  const alreadyOpen = await game.look({
    image: "ui/codex/cards/card_set_equip",
  });
  if (alreadyOpen.length === 0) {
    const setsClicked = await game.clickWhenSeen({
      image: "ui/codex/cards/card_sets",
    });
    if (setsClicked === null) {
      throw new Error("Failed to click card sets tab");
    }
    const setsOpen = await game.waitFor({
      image: "ui/codex/cards/card_set_equip",
    });
    if (setsOpen.length === 0) {
      throw new Error("Card sets panel did not open");
    }
  }
  logger.log("Card sets panel open");

  // Step 4: Reset to page 1 with 10 fast clicks on prev
  const prevMatches = await game.look({
    image: "ui/codex/cards/cards_set_prev",
  });
  if (prevMatches.length > 0) {
    const extremeClick = getClickOptionsFromPreset("8x");
    for (let i = 0; i < 10; i++) {
      token.throwIfCancelled();
      await game.click(prevMatches[0]!.point, extremeClick);
    }
  }
  logger.log("Reset to page 1");

  // Step 5: Find the target set (loop up to 6 pages)
  let foundPoint: Point | undefined;
  for (let page = 0; page < 6; page++) {
    token.throwIfCancelled();
    const matches = await game.look({ image: config.setImage });
    if (matches.length > 0) {
      foundPoint = matches[0]!.point;
      logger.log(
        `Found set on page ${page + 1} at (${foundPoint.x}, ${foundPoint.y})`
      );
      break;
    }
    await game.clickWhenSeen({ image: "ui/codex/cards/cards_set_next" });
  }

  if (!foundPoint) {
    logger.log("Set not found after 6 pages - closing menu");
    await closeMenu(game, token);
    return;
  }

  // Step 6: Check if already active, activate if not
  const activatePoint = { x: foundPoint.x + 40, y: foundPoint.y };
  const activeMatches = await game.look({
    image: "ui/codex/cards/card_set_active",
  });
  const alreadyActive = activeMatches.some(
    (match) => Math.abs(match.point.x - activatePoint.x) < 30
  );

  if (alreadyActive) {
    logger.log("Set already active - skipping");
  } else {
    await game.click(activatePoint);
    logger.log("Activated card set");
  }

  // Step 7: Close menu
  await closeMenu(game, token);
  logger.log(`Card set for ${config.name} selected`);
};

export default defineScript<[number]>({
  id: "general.cardPresets.select",
  name: "Card Presets - Select Preset",
  startsOver: always,
  run: ({ token, game, args: [slot] }) => selectCardPreset(slot, token, game),
});
