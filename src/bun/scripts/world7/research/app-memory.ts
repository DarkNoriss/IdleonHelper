// What Research keeps while the app runs, one of each for the app. The parts
// the Research page shows are published as they change.

import { saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import { createAfterRestart } from "./after-restart";
import type { AwayLog } from "./away";
import { createLensMemory } from "./lens-memory";
import { createTripMemory } from "./memory";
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

export const tripMemory = createTripMemory((state) =>
  setState("researchTrip", state)
);
export const lensMemory = createLensMemory((rate) =>
  setState("researchRate", rate)
);
export const shapeMemory = createShapeMemory((additive) =>
  setState("researchAdditive", additive)
);

export const researchAfterRestart = createAfterRestart({
  memories: [tripMemory, lensMemory, shapeMemory],
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
});

/**
 * Whether a Research Run that was cut off kept its way home. Its next Run sets
 * AUTO as it was before the trip, so a Game restart leaves AUTO alone (#461).
 */
export const researchKeepsWayHome = researchAfterRestart.keepsWayHome;
