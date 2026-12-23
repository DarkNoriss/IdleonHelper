import type { Game, HsvMatcher, Point } from "../../game/game";
import { logger } from "../../utils/logger";

const AUTO_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const AUTO_THRESHOLD = 0.85;

type AutoSeen = { state: "on" | "off"; at: Point };

const seeAuto = async (game: Pick<Game, "look">): Promise<AutoSeen> => {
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

  const [on] = visible.on;
  const [off] = visible.off;
  if (on) {
    return { state: "on", at: on.point };
  }
  if (off) {
    return { state: "off", at: off.point };
  }
  throw new Error(
    "auto button not visible - neither auto_on nor auto_off found"
  );
};

/** Whether AUTO is on; throws when its button is not visible. */
export const readAuto = async (
  game: Pick<Game, "look">
): Promise<"on" | "off"> => (await seeAuto(game)).state;

export const setAuto = async (
  target: "on" | "off",
  game: Game
): Promise<void> => {
  const { state, at } = await seeAuto(game);
  if (state === target) {
    logger.log(`Auto already ${target}`);
    return;
  }
  await game.click(at);
  logger.log(`Auto toggled to ${target}`);
};
