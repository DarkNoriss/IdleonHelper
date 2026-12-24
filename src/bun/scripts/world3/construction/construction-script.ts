import { join } from "node:path";
import type { ConstructionArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { cogMemory, untouchedBoard } from "./app-memory";
import { runBoard } from "./board-mode";
import { runBuildings } from "./buildings-mode";
import { runCollect } from "./collect-mode";
import { runFlags } from "./flags-mode";
import {
  createConstructionPlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { runTrash } from "./trash-mode";
import type { ConstructionLog } from "./way-in";

const log: ConstructionLog = (level, msg) => {
  const line = `construction: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

/**
 * The Construction Script (#476); its mode is the first Run arg. The
 * screen shows what is left to do, so a mode starts over after a Game restart.
 * What a mode did to the Cogs is remembered until a Save shows it (ADR 0065).
 */
export default defineScript<ConstructionArgs>({
  id: "world3.construction.construction",
  name: "Construction",
  startsOver: always,
  onGameRestarted: cogMemory.forgetGame,
  run: async ({ game, token, save, args, onExit }) => {
    const deps = {
      game,
      save,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      closeMessage: () => closeLavaMessage(game, token, log),
      closePanels: () => closePanels(game, token, log),
    };
    switch (args[0]) {
      case "buildings":
        await runBuildings(deps, args[1]);
        return;
      case "flags":
        await runFlags(deps);
        return;
      case "collect":
        await runCollect({ ...deps, memory: cogMemory });
        return;
      case "board": {
        const [, goal, laid] = args;
        const given = laid === "untouched" ? untouchedBoard().read() : laid;
        if (given === null) {
          log("warn", "nothing to lay: the app never moved a Cog");
          return;
        }
        const planning = createConstructionPlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log,
        });
        try {
          await runBoard(
            {
              ...deps,
              memory: cogMemory,
              plan: (request) => planning.answer(request, token),
              publish: (laying) => setState("constructionBoard", laying),
              keepUntouched: (board) => untouchedBoard().keep(board),
            },
            { goal, given: given ?? null }
          );
        } finally {
          planning.dispose();
        }
        return;
      }
      case "trash": {
        const [, goal, list] = args;
        const planning = createConstructionPlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log,
        });
        try {
          await runTrash(
            {
              ...deps,
              memory: cogMemory,
              plan: (request) => planning.answer(request, token),
              onExit,
              rest: Bun.sleep,
            },
            { goal, list }
          );
        } finally {
          planning.dispose();
        }
        return;
      }
      default:
        log("error", `unknown mode "${String(args[0])}"`);
    }
  },
});
