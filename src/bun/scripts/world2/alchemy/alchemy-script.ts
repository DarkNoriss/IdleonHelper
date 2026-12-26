import { join } from "node:path";
import {
  type AlchemySettings,
  settingsOf,
} from "../../../../shared/alchemy/settings";
import type { AlchemyArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { always, defineScript } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { alchemyMemory, coinDay } from "./app-memory";
import { type BubblesDeps, runBubbles } from "./bubbles-mode";
import { type CauldronsDeps, runCauldrons } from "./cauldrons-mode";
import { type CoinsDeps, runCoins } from "./coins-mode";
import { type LiquidsDeps, runLiquids } from "./liquids-mode";
import { type ParticlesDeps, runParticles } from "./particles-mode";
import type { AlchemyRequest } from "./planning-job";
import { createAlchemyPlanning, PLANNING_WORKER_FILE } from "./planning-thread";
import { type PostsDeps, runPosts } from "./posts-mode";
import { type PrismaDeps, runPrisma } from "./prisma-mode";
import { runVials, type VialsDeps } from "./vials-mode";
import type { AlchemyLog } from "./way-in";

const log: AlchemyLog = (level, msg) => {
  const line = `alchemy: ${msg}`;
  if (level === "error") {
    logger.error(line);
  } else if (level === "warn") {
    logger.warn(line);
  } else {
    logger.log(line);
  }
};

type Deps = ParticlesDeps &
  BubblesDeps &
  PostsDeps &
  LiquidsDeps &
  PrismaDeps &
  VialsDeps &
  CauldronsDeps &
  CoinsDeps;

const MODES: Readonly<
  Record<
    AlchemyArgs[0],
    (
      deps: Deps,
      settings: AlchemySettings,
      named: readonly number[]
    ) => Promise<void>
  >
> = {
  particles: runParticles,
  bubbles: runBubbles,
  posts: runPosts,
  liquids: (deps, settings) => runLiquids(deps, settings),
  prisma: runPrisma,
  vials: runVials,
  cauldrons: runCauldrons,
  coins: runCoins,
};

/**
 * The Alchemy Script (#685); its mode is the first Run arg, the page's settings
 * the second. A mode the player starts ignores its job's switch and keeps every
 * limit, amount kept and skip. The screen shows what is left to do, so a mode
 * starts over after a Game restart.
 */
export default defineScript<AlchemyArgs, undefined>({
  id: "world2.alchemy.alchemy",
  name: "Alchemy",
  startsOver: always,
  onGameRestarted: () => alchemyMemory.forgetGame(),
  run: async ({ game, token, save, args: [mode, settings, named] }) => {
    if (!Object.hasOwn(MODES, mode)) {
      log("error", `unknown mode "${String(mode)}"`);
      return undefined;
    }
    const planning = createAlchemyPlanning({
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    });
    try {
      const deps: Deps = {
        game,
        save,
        log,
        wait: (ms) => delay(ms, token),
        now: Date.now,
        closeMessage: () => closeLavaMessage(game, token, log),
        // No trip: what it clicks next is only what it sees, 3 tries at most
        closePanels: async () => {
          await closePanels(game, token, log);
        },
        memory: alchemyMemory,
        coinDay,
        plan: <Request extends AlchemyRequest>(request: Request) =>
          planning.answer(request, token),
      };
      await MODES[mode](deps, settingsOf(settings), named ?? []);
    } finally {
      planning.dispose();
    }
    return undefined;
  },
});
