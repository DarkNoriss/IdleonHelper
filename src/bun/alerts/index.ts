// The app's Dashboard alerts: on its Save and on what its Scripts saw.
import { join } from "node:path";
import type { SushiSettings } from "@/types/scripts";
import { workersDir } from "../paths";
import { saveHolder } from "../save/save-holder";
import { memories } from "../scripts/world7/research/app-memory";
import {
  createLookThread,
  PLANNING_WORKER_FILE,
} from "../scripts/world7/research/planning-thread";
import { spiceSentAt } from "../scripts/world7/sushi-station/app-memory";
import {
  createSushiLookThread,
  PLANNING_WORKER_FILE as SUSHI_WORKER_FILE,
} from "../scripts/world7/sushi-station/planning-thread";
import { upgradeOverlay } from "../scripts/world7/sushi-station/shop";
import { getState, setState } from "../state-hub";
import { logger } from "../utils/index";
import { createAlerts } from "./alerts";
import { createJoinedAlerts } from "./joined";
import { researchSource } from "./research-source";
import { sushiSource } from "./sushi-source";

const RESEARCH = "Research";
const SUSHI = "the Sushi Station";

const joined = createJoinedAlerts([RESEARCH, SUSHI], (state) =>
  setState("dashboardAlerts", state)
);
const log = (level: "log" | "warn", message: string): void =>
  logger[level](message);

const research = createAlerts({
  saves: saveHolder,
  source: researchSource({
    openThread: () =>
      createLookThread({
        workerPath: join(workersDir(), PLANNING_WORKER_FILE),
        log,
      }),
    seen: () => ({
      hidden: getState("researchHiddenPoints"),
      trip: getState("researchTrip"),
    }),
    sentAt: () => ({
      buy: memories.buys.sentAt(),
      observations: memories.trips.sentAt(),
      layout: Math.max(memories.lenses.sentAt(), memories.shapes.sentAt()),
    }),
  }),
  publish: joined.publisherOf(RESEARCH),
  log,
});

/** As the window told them; the Scripts' own defaults before that. */
let sushiSettings: SushiSettings = {};
const sushi = createAlerts({
  saves: saveHolder,
  source: sushiSource({
    openThread: () =>
      createSushiLookThread({
        workerPath: join(workersDir(), SUSHI_WORKER_FILE),
        log,
      }),
    settings: () => sushiSettings,
    sentAt: () => ({ ...spiceSentAt, upgrade: upgradeOverlay.lastAt() }),
  }),
  publish: joined.publisherOf(SUSHI),
  log,
});

export const appAlerts = {
  start: (): void => {
    research.start();
    sushi.start();
  },
  runEnded: (run: { readonly scriptId: string }): void => {
    research.runEnded(run);
    sushi.runEnded(run);
  },
  /** The settings of the Sushi Station's page, at the start and at each change. */
  sushiSettingsCame: (settings: SushiSettings): void => {
    sushiSettings = settings;
    sushi.lookAgain();
  },
} as const;
