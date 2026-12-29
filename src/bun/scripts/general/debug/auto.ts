// AUTO by hand (#818): puts it on or off where the character stands. The one
// Script whose job is to turn AUTO on, and only a person starts it (ADR 0111).

import type { AutoDebugMode } from "../../../../types/scripts";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { defineScript } from "../../define-script";
import { keepAuto, readAuto } from "../../game-nav/auto";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels, GameMenuOpen } from "../../game-nav/world-map";

const MODES: ReadonlySet<unknown> = new Set(["on", "off", "toggle"]);

const log = (level: "info" | "warn", msg: string): void =>
  logger[level === "warn" ? "warn" : "log"](msg);

export default defineScript<[AutoDebugMode]>({
  id: "general.debug.auto",
  name: "Debug: AUTO",
  run: async ({ game, token, args }) => {
    // The dev command server passes on whatever it is given.
    if (args.length !== 1 || !MODES.has(args[0])) {
      throw new Error(
        `AUTO by hand needs one argument: "on", "off" or "toggle", not ${JSON.stringify(args)}`
      );
    }
    const [mode] = args;
    await closeLavaMessage(game, token, log);
    if (!(await closePanels(game, token, log))) {
      throw new GameMenuOpen(
        "AUTO was not touched: the game menu is still open"
      );
    }
    const was = await readAuto(game);
    const wanted = mode === "toggle" ? (was === "on" ? "off" : "on") : mode;
    if (was === wanted) {
      log("info", `AUTO was ${was} already`);
      return;
    }
    // One click: the person who started this sees that it failed.
    await keepAuto(
      { game, wait: (ms) => delay(ms, token), now: Date.now },
      wanted,
      1
    );
    log("info", `AUTO was ${was}, is ${wanted} now`);
  },
});
