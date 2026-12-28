import { join } from "node:path";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { keptFrameDirFor } from "../../../utils/transcript-sink";
import { frameKeeper } from "../../_shared/frame-keeper";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { noGameStands } from "../minehead/app-memory";
import { log, memories, researchAfterRestart } from "./app-memory";
import { runBuys } from "./buy";
import { runLenses } from "./lenses";
import {
  createBuyPlanning,
  createResearchPlanning,
  createShapePlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { runShapes } from "./shapes";
import { runObservationTrip } from "./trip";

/** One for each check of a Lens job in which every drop is lost twice. */
const MOST_FRAMES = 20;

/** The one Research Script (#372); its mode is the first Run arg. Each
 *  mode runs once, started by the player (ADR 0113). */
export default defineScript<ResearchArgs, undefined>({
  id: "world7.research.research",
  name: "Research",
  startsOver: always,
  onGameRestarted: researchAfterRestart.gameRestarted,
  run: async ({ game, token, save, args }) => {
    const itemId = runContext.getStore()?.runId ?? "";
    const run = {
      game,
      save,
      memories,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      keepFrame: frameKeeper(
        game,
        () => (itemId === "" ? null : keptFrameDirFor(itemId)),
        log,
        "research",
        MOST_FRAMES
      ),
      clearScreen: async () => {
        await noGameStands(game, token);
        await closeLavaMessage(game, token, log);
        return closePanels(game, token, log);
      },
    };
    const thread = {
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    };
    if (!(await researchAfterRestart.hasNewSave(run))) {
      return undefined;
    }
    switch (args[0]) {
      case "observations":
        await runObservationTrip(run);
        return undefined;
      case "buy": {
        const planning = createBuyPlanning(thread);
        try {
          await runBuys({
            ...run,
            plan: (input) => planning.answer({ job: "buys", input }, token),
          });
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      case "lenses": {
        const planning = createResearchPlanning(thread);
        try {
          await runLenses({
            ...run,
            plan: (request) => planning.answer(request, token),
          });
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      case "shapes": {
        const planning = createShapePlanning(thread);
        try {
          await runShapes({
            ...run,
            plan: (request) => planning.answer(request, token),
            given: args[1],
          });
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      default:
        log("error", `unknown mode ${String(args[0])}`);
        return undefined;
    }
  },
});
