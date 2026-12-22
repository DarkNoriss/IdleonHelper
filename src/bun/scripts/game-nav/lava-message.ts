// The "A MESSAGE FROM LAVA" box (#393): the game puts it at the top of the
// Game window, over whatever is there, until its X is clicked. Escape does
// not close it; with no panel open it opens the game menu.

import type { Game, Point } from "../../game/game";
import { type CancellationToken, delay } from "../../utils/cancellation-token";

/**
 * The end of the message's title and its X, as one image: when anything is
 * drawn over the X, like the world map's own buttons, the Target is not seen
 * and nothing is clicked through it.
 */
export const LAVA_MESSAGE = { image: "ui/message/lava_message" } as const;

/** The X, from a Sighting of `LAVA_MESSAGE` (the image's centre). */
export const lavaMessageX = (seen: Point): Point => ({
  x: seen.x + 61,
  y: seen.y,
});

const CLOSE_CLICKS = 3;
/** Wait after a click on the X before the next look. */
const CLOSE_SETTLE_MS = 300;

/** Closes the message from Lava if it is in view, confirmed by a look. */
export const closeLavaMessage = async (
  game: Game,
  token: CancellationToken,
  log: (level: "info" | "warn", msg: string) => void
): Promise<void> => {
  for (let clicks = 0; ; clicks++) {
    const [seen] = await game.look(LAVA_MESSAGE);
    if (seen === undefined) {
      return;
    }
    if (clicks === CLOSE_CLICKS) {
      log(
        "warn",
        `the message from Lava is still there after ${CLOSE_CLICKS} clicks on its X`
      );
      return;
    }
    if (clicks === 0) {
      log(
        "info",
        "close the message from Lava — it covers what is under it, and stays until its X is clicked"
      );
    }
    await game.click(lavaMessageX(seen.point));
    await delay(CLOSE_SETTLE_MS, token);
  }
};
