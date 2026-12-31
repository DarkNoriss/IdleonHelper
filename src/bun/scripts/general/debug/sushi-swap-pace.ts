// How fast Sushi Swaps can be sent, measured by hand: only a person starts it,
// through the dev command server. What it does is in `swap-pace.ts`.

import type { SwapPaceSettings } from "../../../../types/scripts";
import { logger } from "../../../utils/logger";
import { defineScript } from "../../define-script";
import { atStation } from "../../world7/sushi-station/at-station";
import type { StationLog } from "../../world7/sushi-station/station";
import { tripOf } from "../../world7/sushi-station/sushi-scripts";
import {
  DEFAULT_PACE_BLOCKS,
  MAX_PACE_BLOCKS,
  runSwapPace,
} from "../../world7/sushi-station/swap-pace";

const log: StationLog = (level, msg) =>
  logger[level === "info" ? "log" : level](msg);

/** The blocks asked for. The dev command server passes on whatever it is given. */
const blocksOf = (args: readonly unknown[]): number => {
  const [settings = {}] = args;
  const isSettings =
    args.length <= 1 &&
    typeof settings === "object" &&
    settings !== null &&
    Object.keys(settings).every((key) => key === "blocks");
  const blocks = isSettings
    ? ((settings as SwapPaceSettings).blocks ?? DEFAULT_PACE_BLOCKS)
    : NaN;
  if (!Number.isInteger(blocks) || blocks < 1 || blocks > MAX_PACE_BLOCKS) {
    throw new Error(
      `the Swap pace test takes nothing or { "blocks": 1 to ${MAX_PACE_BLOCKS} }, not ${JSON.stringify(args)}`
    );
  }
  return blocks;
};

export default defineScript<[SwapPaceSettings?]>({
  id: "general.debug.sushiSwapPace",
  name: "Debug: Sushi Swap pace",
  run: async (context) => {
    const { game, save, token } = context;
    const blocks = blocksOf(context.args);
    await atStation(tripOf(context), () =>
      runSwapPace({ game, save, token, log, blocks })
    );
  },
});
