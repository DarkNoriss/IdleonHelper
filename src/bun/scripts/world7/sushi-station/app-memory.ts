// What the Sushi Station keeps of a character that Auto took off its map, while
// the app runs and over a restart of it, one of each for the app (#740, ADR
// 0115).

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { saveHolder } from "../../../save/save-holder";
import { getState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { createAfterRestart } from "../../_shared/away/after-restart";
import type { AwayLog } from "../../_shared/away/away";
import {
  createKeptStranded,
  LEFT_CHARACTER_FILE,
} from "../../_shared/away/kept-stranded";
import { createLeftCharacter } from "../../_shared/away/left-character";
import { savedOf } from "../minehead/minehead-account";

export const log: AwayLog = (level, msg) => {
  const line = `sushi: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

/** The character that Auto left off its map, in `<userData>/sushi`. */
export const sushiLeft = createLeftCharacter(
  createKeptStranded({
    file: () => join(Utils.paths.userData, "sushi", LEFT_CHARACTER_FILE),
    log,
  }),
  () => runContext.getStore()?.runId ?? ""
);

export const sushiAfterRestart = createAfterRestart({
  // The way home is marked, not forgotten (ADR 0110)
  memories: [{ forgetGame: sushiLeft.gameRestarted }],
  latest: saveHolder.latest,
  queue: () => getState("queue").queue,
  log,
  savedOf,
});

/** Whether a Cycle that was cut off kept its way home, with AUTO as it was
 *  before: a Game restart leaves AUTO alone then. */
export const sushiKeepsWayHome = sushiAfterRestart.keepsWayHome;
