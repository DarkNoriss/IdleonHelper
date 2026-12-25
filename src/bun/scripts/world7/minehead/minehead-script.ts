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
  sawTries,
  untouchedUpgrades,
} from "./app-memory";
import { runMineheadBuys } from "./buy";
import { finishGame } from "./finish";
import { frameKeeper } from "./frame-keeper";
import { closeScreen } from "./game-end";
import { accountNow, savedForBuys, savedOf } from "./minehead-account";
import { isScreenOpen } from "./opponent-tab";
import {
  createMineheadPlanning,
  type MineheadPlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { playAll } from "./play";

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
 *  plays an unfinished game to its end, `play` all daily tries, `buy` the
 *  levels of a list. */
export default defineScript<MineheadArgs>({
  id: "world7.minehead.minehead",
  name: "Minehead",
  // It looks what stands before it does anything, and what is left of the tries
  // before each game.
  startsOver: always,
  onCutOff: (_args, { itemId, startsOver }) =>
    mineheadAfterRestart.cutOff(itemId, startsOver),
  // The game's own restart ends a Minehead game and its try with it.
  onGameRestarted: mineheadAfterRestart.gameRestarted,
  onCharacterBack: (character) => {
    if (character === "other") {
      mineheadMemory.otherCharacter();
    }
    mineheadAfterRestart.characterBack(character);
  },
  run: async ({ game, token, save, args }) => {
    const runId = runContext.getStore()?.runId ?? null;
    let made: MineheadPlanning | null = null;
    const planning = (): MineheadPlanning =>
      (made ??= createMineheadPlanning(
        { workerPath: join(workersDir(), PLANNING_WORKER_FILE), log },
        token
      ));
    const deps = {
      game,
      token,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      memory: mineheadMemory,
      account: () => accountNow(save.latest(), mineheadMemory.levelsAhead()),
      keep: (played: PlayedGame) => keep(runId ?? randomUUID(), played),
      keepFrame: frameKeeper(
        game,
        () => (runId === null ? null : keptFrameDirFor(runId)),
        log
      ),
      sawTries,
    };
    const clearScreen = async () => {
      await noGameStands(game, token);
      if (await isScreenOpen(game)) {
        await closeScreen(deps);
      }
      await closeLavaMessage(game, token, log);
      await closePanels(game, token, log);
    };
    const finish = () =>
      finishGame({ ...deps, planning: () => planning().forGame() });
    const beforeMode = () =>
      mineheadAfterRestart.beforeMode(runId ?? "", {
        ...deps,
        save,
        clearScreen,
      });
    try {
      switch (args[0]) {
        case "finish":
          await finish();
          return;
        case "play":
          await playAll({
            ...deps,
            planning,
            save,
            savedOf,
            clearScreen,
            beforeMode,
            left: leftCharacter,
          });
          return;
        case "buy":
          await runMineheadBuys(
            {
              ...deps,
              save,
              savedOf: (snapshot) =>
                savedForBuys(snapshot, mineheadMemory.levelsAhead()),
              untouched: untouchedUpgrades,
              left: leftCharacter,
              finish,
              beforeMode,
              clearScreen,
            },
            args[1]
          );
          return;
        default:
          log("error", `unknown mode ${String(args[0])}`);
      }
    } finally {
      (made as MineheadPlanning | null)?.dispose();
    }
  },
});
