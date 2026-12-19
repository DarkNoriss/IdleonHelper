import type { Hsv } from "../../../game/game";
import { logger } from "../../../utils/index";
import { defineScript } from "../../define-script";

export default defineScript<[Hsv, Hsv]>({
  id: "general.debug.captureHsvScreen",
  name: "Debug: Capture HSV Screen",
  run: async ({ game, args: [hsvLower, hsvUpper] }) => {
    logger.log(
      `capture-hsv-screen - hsv lower=${hsvLower.h},${hsvLower.s},${hsvLower.v} upper=${hsvUpper.h},${hsvUpper.s},${hsvUpper.v}`
    );
    const { path } = await game.snapshot({
      matcher: { kind: "hsv", lower: hsvLower, upper: hsvUpper },
    });
    logger.log(`capture-hsv-screen - saved to ${path}`);
  },
});
