// What Research keeps while the app runs, one of each for the app. The parts
// the Research page shows are published as they change.

import { saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import type { AwayLog } from "../../_shared/away/away";
import { createAfterRestart } from "./after-restart";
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
  shapes: createShapeMemory((additive) =>
    setState("researchAdditive", additive)
  ),
};

export const researchAfterRestart = createAfterRestart({
  memories: Object.values(memories),
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
});

/**
 * Whether a Research Run that was cut off kept its way home. Its next Run sets
 * AUTO as it was before the trip, so a Game restart leaves AUTO alone (#461).
 */
export const researchKeepsWayHome = researchAfterRestart.keepsWayHome;
