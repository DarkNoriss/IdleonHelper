import { join } from "node:path";
import {
  type AlchemySettings,
  settingsOf,
} from "../../../../shared/alchemy/settings";
import type { AlchemyArgs, AlchemyLimits } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { defineScript } from "../../define-script";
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
      third: AlchemyArgs[2]
    ) => Promise<void>
  >
> = {
  particles: runParticles,
  bubbles: runBubbles,
  posts: runPosts,
  liquids: (deps, settings, third) =>
    runLiquids(deps, settings, undefined, limitsOf(third).mostClicks),
  prisma: (deps, settings, third) =>
    runPrisma(deps, settings, Array.isArray(third) ? third : []),
  vials: runVials,
  cauldrons: runCauldrons,
  coins: runCoins,
};

/** The third arg names Bubbles for `prisma`, and holds limits else. */
const limitsOf = (third: AlchemyArgs[2]): AlchemyLimits =>
  third && "mostClicks" in third ? third : {};

/** Why a Run does not start with these limits: one that it cannot keep must not
 *  be passed over. */
const wrongLimits = (
  mode: AlchemyArgs[0],
  limits: AlchemyLimits
): string | null => {
  const { mostClicks } = limits;
  return mostClicks === undefined
    ? null
    : mode !== "liquids"
      ? `the ${mode} mode has no limit of clicks`
      : Number.isSafeInteger(mostClicks) && mostClicks >= 1
        ? null
        : `the limit of clicks is ${String(mostClicks)}, not a whole number from 1`;
};

/**
 * The Alchemy Script (#685); its mode is the first Run arg, the page's settings
 * the second. A mode the player starts ignores its job's switch and keeps every
 * limit, amount kept and skip. The screen shows what is left to do, so a mode
 * starts over after a Game restart, but not one with a limit of clicks: those
 * would count anew.
 */
export default defineScript<AlchemyArgs, undefined>({
  id: "world2.alchemy.alchemy",
  name: "Alchemy",
  startsOver: ([, , third]) => limitsOf(third).mostClicks === undefined,
  onGameRestarted: () => alchemyMemory.forgetGame(),
  run: async ({ game, token, save, args: [mode, settings, third] }) => {
    if (!Object.hasOwn(MODES, mode)) {
      log("error", `unknown mode "${String(mode)}"`);
      return undefined;
    }
    const wrong = wrongLimits(mode, limitsOf(third));
    if (wrong !== null) {
      log("error", `nothing done: ${wrong}`);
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
      await MODES[mode](deps, settingsOf(settings), third);
    } finally {
      planning.dispose();
    }
    return undefined;
  },
});
