import { join } from "node:path";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import {
  lensMemory,
  log,
  researchAfterRestart,
  shapeMemory,
  tripMemory,
} from "./app-memory";
import { runBuys } from "./buy";
import { runLenses } from "./lenses";
import {
  createResearchPlanning,
  createShapePlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { runShapes } from "./shapes";
import { runObservationTrip } from "./trip";

/** The one Research Script (#372); its mode is the first Run arg. */
export default defineScript<ResearchArgs>({
  id: "world7.research.research",
  name: "Research",
  startsOver: always,
  onCutOff: (_args, { itemId, startsOver }) =>
    researchAfterRestart.cutOff(itemId, startsOver),
  onGameRestarted: researchAfterRestart.gameRestarted,
  onCharacterBack: researchAfterRestart.characterBack,
  run: async ({ game, token, save, args }) => {
    const run = {
      game,
      save,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      clearScreen: async () => {
        await closeLavaMessage(game, token, log);
        await closePanels(game, token, log);
      },
    };
    const before = await researchAfterRestart.beforeMode(
      runContext.getStore()?.runId ?? "",
      run
    );
    if (before === null) {
      return;
    }
    const common = { ...run, ...before };
    switch (args[0]) {
      case "observations":
        await runObservationTrip({ ...common, memory: tripMemory });
        return;
      case "buy":
        await runBuys(common, args[1]);
        return;
      case "lenses": {
        const planning = createResearchPlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log,
        });
        try {
          await runLenses({
            ...common,
            memory: lensMemory,
            plan: (request) => planning.answer(request, token),
          });
        } finally {
          planning.dispose();
        }
        return;
      }
      case "shapes": {
        const planning = createShapePlanning({
          workerPath: join(workersDir(), PLANNING_WORKER_FILE),
          log,
        });
        try {
          await runShapes({
            ...common,
            memory: shapeMemory,
            lenses: lensMemory,
            plan: (request) => planning.answer(request, token),
            given: args[1],
          });
        } finally {
          planning.dispose();
        }
        return;
      }
      default:
        log("error", `unknown mode ${String(args[0])}`);
    }
  },
});
