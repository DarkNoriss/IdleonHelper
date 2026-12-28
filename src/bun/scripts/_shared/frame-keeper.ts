import { basename } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { Game } from "../../game/game";
import { OperationCancelledError } from "../../utils/cancellation-token";
import { LAVA_MESSAGE } from "../game-nav/lava-message";
import { nextKeptFrame } from "../world7/sushi-station/board-reader";

/** Keeps the Frame in view, on this PC only; throws only on a stop. */
export type KeepFrame = (why: string) => Promise<void>;

/** Keeps the Frame in view beside the Run's transcript, on this PC only. */
export const frameKeeper = (
  game: Pick<Game, "look">,
  dir: () => string | null,
  log: (level: "info" | "warn", msg: string) => void,
  /** Starts the name of each Frame's file. */
  script: string,
  /** In one Run. */
  most = 5
): KeepFrame => {
  let kept = 0;
  return async (why) => {
    if (kept >= most) {
      return;
    }
    try {
      const folder = dir();
      const file =
        folder === null ? null : nextKeptFrame(folder, `${script}-${why}`);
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
