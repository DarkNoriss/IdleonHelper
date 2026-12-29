// What Research keeps while the app runs, one of each for the app. The parts
// the Research page shows are published as they change.

import { saveHolder } from "../../../save/save-holder";
import { setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import { createAfterRestart } from "../../_shared/away/after-restart";
import type { AwayLog } from "../../_shared/away/away";
import { createBuyMemory } from "./buy-memory";
import { createLensMemory } from "./lens-memory";
import { createTripMemory } from "./memory";
import type { Memories } from "./research-now";
import { createShapeMemory } from "./shape-memory";

export const log: AwayLog = (level, msg) => {
  const line = `research: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

export const memories: Memories = {
  trips: createTripMemory((state) => setState("researchTrip", state)),
  buys: createBuyMemory((hidden) => setState("researchHiddenPoints", hidden)),
  lenses: createLensMemory((rate) => setState("researchRate", rate)),
  shapes: createShapeMemory(),
};

export const researchAfterRestart = createAfterRestart({
  memories: Object.values(memories),
  latest: saveHolder.latest,
});

// The player signed out: the next Save may be another account's.
saveHolder.onCleared(() => memories.trips.forgetGame());
