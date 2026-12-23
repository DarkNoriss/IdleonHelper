import { join } from "node:path";
import type { ResearchArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/index";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { runBuys } from "./buy";
import { createLensMemory } from "./lens-memory";
import { runLenses } from "./lenses";
import { createTripMemory } from "./memory";
import {
  createResearchPlanning,
  createShapePlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { createShapeMemory } from "./shape-memory";
import { runShapes } from "./shapes";
import { runObservationTrip } from "./trip";

const log = (level: "info" | "warn" | "error", msg: string): void => {
  const line = `research: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

/** Kept while the app runs, and shown on the Research page. */
const tripMemory = createTripMemory((state) => setState("researchTrip", state));
const lensMemory = createLensMemory((rate) => setState("researchRate", rate));
const shapeMemory = createShapeMemory((additive) =>
  setState("researchAdditive", additive)
);

/** The one Research Script (#372); its mode is the first Run arg. */
export default defineScript<ResearchArgs>({
  id: "world7.research.research",
  name: "Research",
  startsOver: always,
  run: async ({ game, token, save, args }) => {
    const common = {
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
