import type { Game } from "../../../game/game";
import { logger } from "../../../utils/logger";
import { navigation } from "../../game-nav/index";
import { UPGRADER_UI_MATCHER } from "./upgrader-constants";

export type EnsureOpen = (game: Game) => Promise<boolean>;

// Existing skills (tesseract, grimoire): start from the attack-skill picker,
// then verify the panel header is visible.
export const attackSkillOpener = (
  attackIcon: string,
  headerImage: string,
  skillName: string,
  logPrefix: string
): EnsureOpen => {
  return async (game) => {
    const opened = await navigation.findAttackSkill(
      attackIcon,
      game,
      skillName
    );
    if (!opened) {
      logger.log(`${logPrefix} - ${skillName} skill not found - aborting`);
      return false;
    }
    const headerVisible = await game.waitFor({
      image: headerImage,
      matcher: UPGRADER_UI_MATCHER,
    });
    if (headerVisible.length === 0) {
      logger.log(`${logPrefix} - panel header not found - aborting`);
      return false;
    }
    return true;
  };
};

// Sushi: caller is already in the sushi-station UI but may be on a different
// inner tab. The image is the inactive-tab graphic - if visible, click it to
// switch to the upgrade tab; if absent, we're already on it. Uses
// a single look (no waiting) so the happy path is a fast no-op.
export const inactiveTabOpener = (
  inactiveTabImage: string,
  logPrefix: string
): EnsureOpen => {
  return async (game) => {
    const tabHits = await game.look({
      image: inactiveTabImage,
      matcher: UPGRADER_UI_MATCHER,
    });
    const tab = tabHits[0];
    if (tab) {
      logger.log(`${logPrefix} - inactive tab visible, clicking to activate`);
      await game.click(tab.point);
    }
    return true;
  };
};
