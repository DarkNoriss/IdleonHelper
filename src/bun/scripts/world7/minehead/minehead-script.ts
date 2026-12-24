import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { PlayedGame } from "@/shared/minehead/played-game";
import type { MineheadArgs } from "@/types/scripts";
import type { Game } from "../../../game/game";
import { workersDir } from "../../../paths";
import {
  delay,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { always, defineScript } from "../../define-script";
import { LAVA_MESSAGE } from "../../game-nav/lava-message";
import { nextKeptFrame } from "../sushi-station/board-reader";
import { log, mineheadMemory, playedGames } from "./app-memory";
import { finishGame } from "./finish";
import { accountNow } from "./minehead-account";
import {
  createMineheadPlanning,
  type MineheadPlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";

/** In one Run. */
const MOST_FRAMES = 5;

/** Keeps the Frame in view beside the Run's transcript, on this PC only. */
export const frameKeeper = (
  game: Pick<Game, "look">,
  dir: () => string | null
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
        log("info", `Kept Frame ${file}`);
      }
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        throw error;
      }
      log("warn", `the Frame was not kept: ${errorMessage(error)}`);
    }
  };
};

const keep = (itemId: string, played: PlayedGame): void => {
  try {
    playedGames().append(itemId, played);
  } catch (error) {
    log("warn", `the played game was not kept: ${errorMessage(error)}`);
  }
};

// The page shows from the start of the app what the last one left
mineheadMemory.tell();

/** The one Minehead Script (#557); its mode is the first Run arg. `finish`
 *  plays an unfinished game to its end. */
export default defineScript<MineheadArgs>({
  id: "world7.minehead.minehead",
  name: "Minehead",
  // It looks what stands before it does anything.
  startsOver: always,
  // The game's own restart ends a Minehead game and its try with it.
  onGameRestarted: () => mineheadMemory.forgetGame(),
  run: async ({ game, token, save, args: [mode] }) => {
    if (mode !== "finish") {
      log("error", `unknown mode ${String(mode)}`);
      return;
    }
    const runId = runContext.getStore()?.runId ?? null;
    let planning: MineheadPlanning | null = null;
    try {
      await finishGame({
        game,
        token,
        log,
        wait: (ms) => delay(ms, token),
        now: Date.now,
        memory: mineheadMemory,
        account: () => accountNow(save.latest()),
        planning: () => {
          planning = createMineheadPlanning(
            { workerPath: join(workersDir(), PLANNING_WORKER_FILE), log },
            token
          );
          return planning.forGame();
        },
        keep: (played) => keep(runId ?? randomUUID(), played),
        keepFrame: frameKeeper(game, () =>
          runId === null ? null : keptFrameDirFor(runId)
        ),
      });
    } finally {
      (planning as MineheadPlanning | null)?.dispose();
    }
  },
});
