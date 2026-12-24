import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { PlayedGame } from "@/shared/minehead/played-game";
import type { MineheadArgs } from "@/types/scripts";
import { workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import {
  leftCharacter,
  log,
  mineheadAfterRestart,
  mineheadMemory,
  noGameStands,
  playedGames,
  untouchedUpgrades,
} from "./app-memory";
import { runMineheadBuys } from "./buy";
import { finishGame } from "./finish";
import { frameKeeper } from "./frame-keeper";
import { accountNow, savedForBuys } from "./minehead-account";
import {
  createMineheadPlanning,
  type MineheadPlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";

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
 *  plays an unfinished game to its end, `buy` buys the levels of a list. */
export default defineScript<MineheadArgs>({
  id: "world7.minehead.minehead",
  name: "Minehead",
  // It looks what stands before it does anything.
  startsOver: always,
  onCutOff: (_, { itemId, startsOver }) =>
    mineheadAfterRestart.cutOff(itemId, startsOver),
  // The game's own restart ends a Minehead game and its try with it.
  onGameRestarted: mineheadAfterRestart.gameRestarted,
  onCharacterBack: mineheadAfterRestart.characterBack,
  run: async ({ game, token, save, args }) => {
    const runId = runContext.getStore()?.runId ?? null;
    const run = {
      game,
      token,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      memory: mineheadMemory,
      keepFrame: frameKeeper(
        game,
        () => (runId === null ? null : keptFrameDirFor(runId)),
        log
      ),
    };
    const finish = async (): Promise<void> => {
      let planning: MineheadPlanning | null = null;
      try {
        await finishGame({
          ...run,
          account: () => accountNow(save.latest()),
          planning: () => {
            planning = createMineheadPlanning(
              { workerPath: join(workersDir(), PLANNING_WORKER_FILE), log },
              token
            );
            return planning.forGame();
          },
          keep: (played) => keep(runId ?? randomUUID(), played),
        });
      } finally {
        (planning as MineheadPlanning | null)?.dispose();
      }
    };
    switch (args[0]) {
      case "finish":
        await finish();
        return;
      case "buy": {
        const away = {
          ...run,
          save,
          clearScreen: async () => {
            await noGameStands(game, token);
            await closeLavaMessage(game, token, log);
            await closePanels(game, token, log);
          },
        };
        const before = await mineheadAfterRestart.beforeMode(runId ?? "", away);
        if (before !== null) {
          await runMineheadBuys(
            {
              ...away,
              ...before,
              savedOf: savedForBuys,
              untouched: untouchedUpgrades,
              left: leftCharacter,
              finish,
            },
            args[1]
          );
        }
        return;
      }
      default:
        log("error", `unknown mode ${String(args[0])}`);
    }
  },
});
