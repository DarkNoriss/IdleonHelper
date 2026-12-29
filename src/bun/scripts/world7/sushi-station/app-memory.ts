// What the Sushi Station needs around its trip, one of each for the app.

import type { ShakerKind } from "@/shared/sushi/shakers";
import { saveHolder } from "../../../save/save-holder";
import { logger } from "../../../utils/index";
import { createAfterRestart } from "../../_shared/away/after-restart";
import type { AwayLog } from "../../_shared/away/away";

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

/** When the Spice Script last clicked each Shaker; 0 for never. */
export const spiceSentAt: Record<ShakerKind, number> = {
  salt: 0,
  pepper: 0,
  saffron: 0,
};

/** A Save of the restarted game says whether the character may teleport. */
export const sushiAfterRestart = createAfterRestart({
  memories: [],
  latest: saveHolder.latest,
});
