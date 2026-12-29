import type { Game, HsvMatcher, Point } from "../../game/game";
import { logger } from "../../utils/logger";
import type { Teleporter } from "./teleport";
import { GAME_MENU, GameMenuOpen, keepMenuFrame } from "./world-map";

const AUTO_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const AUTO_THRESHOLD = 0.85;

const AUTO_CLICKS = 3;
/** How long the button may take to show a click. Seen live (#411): two clicks
 *  did not show within half a second. */
const AUTO_SHOWS_MS = 2000;
const AUTO_POLL_MS = 150;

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
    menu: GAME_MENU,
  });

  // Whether the menu covers or dims the button is unknown (docs/game-input.md)
  if (visible.menu.length > 0) {
    await keepMenuFrame(game, "over-auto", visible.menu, (level, msg) =>
      logger[level](msg)
    );
    throw new GameMenuOpen("AUTO cannot be told: the game menu is open");
  }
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

/** Whether AUTO is on; throws when its button is not visible, and while the
 *  game menu is open. */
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

/** Sets AUTO and looks that it is so. A click switches AUTO over, and the
 *  button may show it late: another click too soon would undo the first. */
export const keepAuto = async (
  { game, wait, now }: Pick<Teleporter, "game" | "wait" | "now">,
  state: "on" | "off",
  maxClicks = AUTO_CLICKS
): Promise<void> => {
  if ((await readAuto(game)) === state) {
    return;
  }
  for (let clicks = 0; clicks < maxClicks; clicks++) {
    await setAuto(state, game);
    const end = now() + AUTO_SHOWS_MS;
    do {
      await wait(AUTO_POLL_MS);
      if ((await readAuto(game)) === state) {
        return;
      }
    } while (now() < end);
  }
  throw new Error(
    `AUTO could not be turned ${state}: ${maxClicks} ${maxClicks === 1 ? "click" : "clicks"} did not show`
  );
};
