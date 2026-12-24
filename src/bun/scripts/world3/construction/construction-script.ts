import type { ConstructionArgs } from "../../../../types/scripts";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { cogMemory } from "./app-memory";
import { runBuildings } from "./buildings-mode";
import { runCollect } from "./collect-mode";
import { runFlags } from "./flags-mode";
import type { ConstructionLog } from "./way-in";

const log: ConstructionLog = (level, msg) => {
  const line = `construction: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

/**
 * The Construction Script (#476); its mode is the first Run arg. The
 * screen shows what is left to do, so a mode starts over after a Game restart.
 * What a mode did to the Cogs is remembered until a Save shows it (ADR 0065).
 */
export default defineScript<ConstructionArgs>({
  id: "world3.construction.construction",
  name: "Construction",
  startsOver: always,
  onGameRestarted: cogMemory.forgetGame,
  run: async ({ game, token, save, args }) => {
    const deps = {
      game,
      save,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      closeMessage: () => closeLavaMessage(game, token, log),
      closePanels: () => closePanels(game, token, log),
    };
    const [mode, levels] = args;
    switch (mode) {
      case "buildings":
        await runBuildings(deps, levels);
        return;
      case "flags":
        await runFlags(deps);
        return;
      case "collect":
        await runCollect({ ...deps, memory: cogMemory });
        return;
      default:
        log("error", `unknown mode "${String(mode)}"`);
    }
  },
});
