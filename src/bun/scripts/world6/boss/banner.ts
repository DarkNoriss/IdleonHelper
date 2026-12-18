import type { Game } from "../../../game/game";
import { logger } from "../../../utils/logger";
import {
  BANNER,
  BANNER_HEADER,
  BANNER_RESET,
  W6_BOSS_MATCHER,
} from "./constants";

const header = { image: BANNER_HEADER, matcher: W6_BOSS_MATCHER };
const banner = { image: BANNER, matcher: W6_BOSS_MATCHER };
const reset = { image: BANNER_RESET, matcher: W6_BOSS_MATCHER };

export const openBossBanner = async (game: Game): Promise<boolean> => {
  logger.log("Looking for W6 Boss Banner...");

  const initial = await game.look({ header, banner });

  if (initial.header.length > 0) {
    logger.log("W6 Boss Banner already open");
    return true;
  }

  if (initial.banner.length === 0) {
    logger.error("W6 Boss Banner button not found in mask");
    return false;
  }

  await game.click(initial.banner[0]!.point);
  logger.log("Clicked W6 Boss Banner");

  const confirmed = await game.waitFor(header);

  if (confirmed.length > 0) {
    logger.log("W6 Boss Banner opened");
    return true;
  }

  logger.error("W6 Boss Banner did not open after click");
  return false;
};

export const clickBannerReset = async (game: Game): Promise<boolean> => {
  const clicked = await game.clickWhenSeen(reset, { click: { times: 2 } });
  if (clicked === null) {
    logger.error("Banner reset button not found");
    return false;
  }
  logger.log("Double-clicked banner reset");
  return true;
};
