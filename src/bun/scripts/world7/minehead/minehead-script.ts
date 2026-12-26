import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { errorMessage } from "@/shared/error-message";
import type { MineheadCycleSummary } from "@/shared/minehead/cycle-summary";
import { ALL_JOBS } from "@/shared/minehead/due";
import type { PlayedGame } from "@/shared/minehead/played-game";
import type { MineheadArgs } from "@/types/scripts";
import { workersDir } from "../../../paths";
import { getState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import {
  always,
  type AutoResult,
  defineScript,
  isAutoMode,
} from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { awayForMinehead } from "../who-has-character";
import { mineheadCycles } from "./app-cycles";
import {
  leftCharacter,
  log,
  mineheadAfterRestart,
  mineheadAuto,
  mineheadMemory,
  noGameStands,
  playedGames,
  sawTries,
  untouchedUpgrades,
} from "./app-memory";
import { runMineheadAuto } from "./auto";
import { runMineheadBuys } from "./buy";
import { finishGame } from "./finish";
import { frameKeeper } from "./frame-keeper";
import { closeScreen } from "./game-end";
import {
  accountNow,
  savedForAuto,
  savedForBuys,
  savedOf,
} from "./minehead-account";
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

/** The Minehead Cycles of Runs that have not ended yet, by Queue item. */
const endedCycles = new Map<string, MineheadCycleSummary>();

/** Keeps the Minehead Cycle of a Run that has ended, once. */
const keepCycle = (sessionId: string): void => {
  const summary = endedCycles.get(sessionId);
  endedCycles.delete(sessionId);
  if (summary === undefined) {
    return;
  }
  try {
    mineheadCycles().append(sessionId, summary);
  } catch (error) {
    log("warn", `the Minehead Cycle was not kept: ${errorMessage(error)}`);
  }
};

/** Whether the Queue is blocked by a frozen game, which cuts the Run off. */
const isGameFrozen = (): boolean => {
  const kind = getState("freeze").activity?.kind;
  return kind === "blocked" || kind === "restarting";
};

// The page shows from the start of the app what the last one left
mineheadMemory.tell();

/** The one Minehead Script (#557); its mode is the first Run arg. `auto` does
 *  what is due and returns when it looks again (ADR 0012) and how its work ended. `finish`
 *  plays an unfinished game to its end, `play` all daily tries, `buy` the
 *  levels of a list. */
export default defineScript<MineheadArgs, AutoResult | undefined>({
  id: "world7.minehead.minehead",
  name: "Minehead",
  isAuto: isAutoMode,
  // It looks what stands before it does anything, and what is left of the tries
  // before each game.
  startsOver: always,
  onCutOff: ([mode], { itemId, startsOver }) => {
    mineheadAfterRestart.cutOff(itemId, startsOver);
    if (mode === "auto") {
      // It can have returned all the same
      keepCycle(itemId);
      mineheadAuto.ends(null, "The game froze", null);
    }
  },
  onCompleted: (_result, { itemId }) => keepCycle(itemId),
  // The game's own restart ends a Minehead game and its try with it.
  onGameRestarted: () => {
    mineheadAfterRestart.gameRestarted();
    mineheadAuto.forgetGame();
  },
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
      return closePanels(game, token, log);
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
        case "auto": {
          // One Minehead session per Queue item.
          const sessionId = runId ?? "minehead";
          try {
            return await runMineheadAuto({
              ...deps,
              planning,
              save,
              savedOf,
              savedForAuto: (snapshot) =>
                savedForAuto(
                  snapshot,
                  mineheadMemory.levelsAhead(),
                  mineheadMemory.currencyAhead()
                ),
              clearScreen,
              beforeMode,
              keepWayHome: () => mineheadAfterRestart.cutOff(runId ?? "", true),
              left: leftCharacter,
              untouched: untouchedUpgrades,
              auto: mineheadAuto,
              sessionId,
              switches: { ...ALL_JOBS, ...args[1] },
              awayFor: awayForMinehead,
              isGameFrozen,
              keepCycle: (summary) => {
                endedCycles.set(sessionId, summary);
              },
            });
          } catch (error) {
            // A stop: no result is kept then
            keepCycle(sessionId);
            throw error;
          }
        }
        case "finish":
          await finish();
          return undefined;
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
          return undefined;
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
          return undefined;
        default:
          log("error", `unknown mode ${String(args[0])}`);
          return undefined;
      }
    } finally {
      (made as MineheadPlanning | null)?.dispose();
    }
  },
});
