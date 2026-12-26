// What the Sushi Station keeps of a character that a Run took off its map, while
// the app runs and over a restart of it, one of each for the app (#740, ADR
// 0115).

import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { saveHolder } from "../../../save/save-holder";
import { getState, setState } from "../../../state-hub";
import { logger } from "../../../utils/index";
import { runContext } from "../../../utils/run-context";
import { createAfterRestart } from "../../_shared/away/after-restart";
import { type AwayLog, mapName } from "../../_shared/away/away";
import type { Stranded } from "../../_shared/away/go-away";
import {
  createKeptStranded,
  HONOURED_MS,
  LEFT_CHARACTER_FILE,
} from "../../_shared/away/kept-stranded";
import {
  createLeftCharacter,
  type LeftCharacter,
} from "../../_shared/away/left-character";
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

const record = createKeptStranded({
  file: () => join(Utils.paths.userData, "sushi", LEFT_CHARACTER_FILE),
  log,
});
const kept = createLeftCharacter(
  record,
  () => runContext.getStore()?.runId ?? ""
);

/** For the page's way home (#753). */
const publish = (stranded: Stranded | null): void =>
  setState(
    "sushiLeft",
    stranded && {
      on: stranded.on.map(mapName),
      home: mapName(stranded.home),
      auto: stranded.auto,
      until: (record.writtenAt() ?? 0) + HONOURED_MS,
    }
  );

/** The character that a Run left off its map, in `<userData>/sushi`. */
export const sushiLeft: LeftCharacter = {
  ...kept,
  get: () => {
    const stranded = kept.get();
    // It drops a record that grew too old by itself.
    if (stranded === null && getState("sushiLeft") !== null) {
      publish(null);
    }
    return stranded;
  },
  set: (stranded) => {
    kept.set(stranded);
    publish(stranded);
  },
};
publish(kept.get());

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
