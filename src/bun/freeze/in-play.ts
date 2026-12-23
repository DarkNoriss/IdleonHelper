// The look that says whether a character is in play (#460). It reads Frames
// and sends no input, so it may look at a game the player is using. It needs
// no Save and no Heartbeat, so it works on a game the player started too.

import { errorMessage } from "../../shared/error-message";
import type { Game, Target } from "../game/game";
import type { GameControl, StillPicture } from "../game/game-control";
import {
  HSV_PLAY_LOWER,
  HSV_PLAY_UPPER,
} from "../scripts/general/cloudsave/cloudsave-constants";
import { createCancellationToken, delay } from "../utils/cancellation-token";

/** A game that runs never shows the same Frame this long. */
export const MOVES_WITHIN_MS = 1000;

/** ITEMS, MAP and CODEX stand at the bottom of the Frame on every map; an open
 *  panel can hide some of them. Play is on the main menu only. */
const BUTTONS = {
  items: { image: "ui/items" },
  map: { image: "ui/map" },
  codex: { image: "ui/codex" },
  play: {
    image: "main-menu/play",
    matcher: { kind: "hsv", lower: HSV_PLAY_LOWER, upper: HSV_PLAY_UPPER },
  },
} satisfies Record<string, Target>;

/** Whether the Frame shows the main menu; fails when there is no Frame. */
export const showsMainMenu = async (
  game: Pick<Game, "look">
): Promise<boolean> => (await game.look(BUTTONS.play)).length > 0;

export type InPlayLook =
  | { inPlay: true; picture: StillPicture }
  | {
      inPlay: false;
      /** The buttons are there but the picture stands still, as in a Frozen
       *  game; or the main menu; or neither (loading). */
      because: "still" | "main-menu" | "no-buttons";
      picture: StillPicture;
    }
  /** No Frame to look at: a Closed game, an all-black window. */
  | { inPlay: false; because: "no-look"; error: string };

export const lookInPlay = async ({
  game,
  control,
}: {
  game: Pick<Game, "look">;
  control: Pick<GameControl, "stillPicture">;
}): Promise<InPlayLook> => {
  try {
    const before = await control.stillPicture();
    const seen = await game.look(BUTTONS);
    if (seen.play.length > 0) {
      return { inPlay: false, because: "main-menu", picture: before };
    }
    if (seen.items.length + seen.map.length + seen.codex.length === 0) {
      return { inPlay: false, because: "no-buttons", picture: before };
    }
    await delay(MOVES_WITHIN_MS, createCancellationToken());
    const after = await control.stillPicture();
    return after.frame === before.frame
      ? { inPlay: false, because: "still", picture: after }
      : { inPlay: true, picture: after };
  } catch (error) {
    return { inPlay: false, because: "no-look", error: errorMessage(error) };
  }
};
