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
  MAX_PACE_GAPS,
  PACE_GAP_MAX_MS,
  PACE_GAP_MIN_MS,
  runSwapPace,
} from "../../world7/sushi-station/swap-pace";

const log: StationLog = (level, msg) =>
  logger[level === "info" ? "log" : level](msg);

const isGaps = (gaps: unknown): gaps is number[] =>
  Array.isArray(gaps) &&
  gaps.length >= 1 &&
  gaps.length <= MAX_PACE_GAPS &&
  new Set(gaps).size === gaps.length &&
  gaps.every(
    (gap) =>
      Number.isInteger(gap) && gap >= PACE_GAP_MIN_MS && gap <= PACE_GAP_MAX_MS
  );

/** What is asked for. The dev command server passes on whatever it is given. */
const settingsOf = (
  args: readonly unknown[]
): { blocks: number; gaps?: number[] } => {
  const [settings = {}] = args;
  if (
    args.length <= 1 &&
    typeof settings === "object" &&
    settings !== null &&
    Object.keys(settings).every((key) => key === "blocks" || key === "gaps")
  ) {
    const { blocks = DEFAULT_PACE_BLOCKS, gaps } = settings as SwapPaceSettings;
    if (
      Number.isInteger(blocks) &&
      blocks >= 1 &&
      blocks <= MAX_PACE_BLOCKS &&
      (gaps === undefined || isGaps(gaps))
    ) {
      return { blocks, ...(gaps === undefined ? {} : { gaps }) };
    }
  }
  throw new Error(
    `the Swap pace test takes nothing or { "blocks": 1 to ${MAX_PACE_BLOCKS}, "gaps": [1 to ${MAX_PACE_GAPS} different whole numbers, ${PACE_GAP_MIN_MS} to ${PACE_GAP_MAX_MS} ms] }, each may be left out, not ${JSON.stringify(args)}`
  );
};

export default defineScript<[SwapPaceSettings?]>({
  id: "general.debug.sushiSwapPace",
  name: "Debug: Sushi Swap pace",
  run: async (context) => {
    const { game, save, token } = context;
    const settings = settingsOf(context.args);
    await atStation(tripOf(context), () =>
      runSwapPace({ game, save, token, log, ...settings })
    );
  },
});
