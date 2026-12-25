import { basename } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { Game } from "../../../game/game";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { LAVA_MESSAGE } from "../../game-nav/lava-message";
import { nextKeptFrame } from "../sushi-station/board-reader";

/** In one Run. */
const MOST_FRAMES = 5;

/** Keeps the Frame in view beside the Run's transcript, on this PC only. */
export const frameKeeper = (
  game: Pick<Game, "look">,
  dir: () => string | null,
  log: (level: "info" | "warn", msg: string) => void
) => {
  let kept = 0;
  return async (why: string): Promise<void> => {
    if (kept >= MOST_FRAMES) {
      return;
    }
    try {
      const folder = dir();
      const file =
        folder === null ? null : nextKeptFrame(folder, `minehead-${why}`);
      if (file !== null) {
        kept++;
        await game.look(LAVA_MESSAGE, { saveFrameTo: file });
        log("info", `Kept Frame ${basename(file)}`);
      }
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        throw error;
      }
      log("warn", `the Frame was not kept: ${errorMessage(error)}`);
    }
  };
};
