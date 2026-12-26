// What Research keeps while the app runs and over a restart of it, one of each
// for the app. The parts
// the Research page shows are published as they change.

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import type { AwayLog } from "../../_shared/away/away";
import {
  createKeptStranded,
  LEFT_CHARACTER_FILE,
} from "../../_shared/away/kept-stranded";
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

/** The character that Research Auto left off its map, in
 *  `<userData>/research`. */
export const researchLeft = createKeptStranded({
  file: () => join(Utils.paths.userData, "research", LEFT_CHARACTER_FILE),
  log,
});

export const researchAfterRestart = createAfterRestart({
  // The way home is marked, not forgotten (ADR 0110)
  memories: [
    ...Object.values(memories),
    { forgetGame: researchLeft.gameRestarted },
  ],
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
});

/**
 * Whether a Research Run that was cut off kept its way home. Its next Run sets
 * AUTO as it was before the trip, so a Game restart leaves AUTO alone (#461).
 */
export const researchKeepsWayHome = researchAfterRestart.keepsWayHome;
