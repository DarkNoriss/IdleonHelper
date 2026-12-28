// The app's Dashboard alerts: on its Save and on what its Scripts saw.
import { join } from "node:path";
import { workersDir } from "../paths";
import { saveHolder } from "../save/save-holder";
import { memories } from "../scripts/world7/research/app-memory";
import {
  createLookThread,
  PLANNING_WORKER_FILE,
} from "../scripts/world7/research/planning-thread";
import { getState, setState } from "../state-hub";
import { logger } from "../utils/index";
import { createAlerts } from "./alerts";

export const appAlerts = createAlerts({
  saves: saveHolder,
  openThread: () =>
    createLookThread({
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log: (level, message) => logger[level](message),
    }),
  seen: () => ({
    rate: getState("researchRate"),
    additive: getState("researchAdditive"),
    hidden: getState("researchHiddenPoints"),
    trip: getState("researchTrip"),
  }),
  sentAt: () => ({
    buy: memories.buys.sentAt(),
    observations: memories.trips.sentAt(),
    layout: Math.max(memories.lenses.sentAt(), memories.shapes.sentAt()),
  }),
  publish: (state) => setState("dashboardAlerts", state),
  log: (level, message) => logger[level](message),
});
