import type { Game, HsvMatcher } from "../../game/game";
import { logger } from "../../utils/logger";

const AUTO_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const AUTO_THRESHOLD = 0.85;

export const setAuto = async (
  target: "on" | "off",
  game: Game
): Promise<void> => {
  const visible = await game.look({
    on: {
      image: "ui/auto/auto_on",
      matcher: AUTO_MATCHER,
      threshold: AUTO_THRESHOLD,
    },
    off: {
      image: "ui/auto/auto_off",
      matcher: AUTO_MATCHER,
      threshold: AUTO_THRESHOLD,
    },
  });

  const onVisible = visible.on.length > 0;
  const offVisible = visible.off.length > 0;

  if (!(onVisible || offVisible)) {
    throw new Error(
      "auto button not visible - neither auto_on nor auto_off found"
    );
  }

  const currentlyOn = onVisible;
  const desiredOn = target === "on";

  if (currentlyOn === desiredOn) {
    logger.log(`Auto already ${target}`);
    return;
  }

  const clickAt = onVisible ? visible.on[0]! : visible.off[0]!;
  await game.click(clickAt.point);
  logger.log(`Auto toggled to ${target}`);
};
