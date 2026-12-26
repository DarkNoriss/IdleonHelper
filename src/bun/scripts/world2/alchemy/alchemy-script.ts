import { join } from "node:path";
import type { AlchemyCycleSummary } from "../../../../shared/alchemy/cycle-summary";
import {
  type AlchemySettings,
  settingsOf,
} from "../../../../shared/alchemy/settings";
import { errorMessage } from "../../../../shared/error-message";
import type { AlchemyArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { runContext } from "../../../utils/run-context";
import { always, defineScript, isAutoMode } from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { alchemyCycles } from "./app-cycles";
import { alchemyMemory, coinDay, lastCycle } from "./app-memory";
import {
  type AlchemyRun,
  type AutoDeps,
  type JobDeps,
  runAlchemyAuto,
} from "./auto";
import { createAutoMemory } from "./auto-memory";
import { runBubbles } from "./bubbles-mode";
import { runCauldrons } from "./cauldrons-mode";
import { runCoins } from "./coins-mode";
import { runLiquids } from "./liquids-mode";
import { runParticles } from "./particles-mode";
import type { AlchemyRequest } from "./planning-job";
import { createAlchemyPlanning, PLANNING_WORKER_FILE } from "./planning-thread";
import { runPosts } from "./posts-mode";
import { runPrisma } from "./prisma-mode";
import { runVials } from "./vials-mode";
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

const auto = createAutoMemory({
  store: lastCycle,
  publish: (state) => setState("alchemyAuto", state),
  log,
});

const keepCycle = (sessionId: string, summary: AlchemyCycleSummary): void => {
  try {
    alchemyCycles().append(sessionId, summary);
  } catch (error) {
    log("warn", `the Alchemy Cycle was not kept: ${errorMessage(error)}`);
  }
};

/** What Auto returns, with its Alchemy Cycle, if any. */
type AutoRun = AlchemyRun & { summary?: AlchemyCycleSummary };

const MODES: Readonly<
  Record<
    Exclude<AlchemyArgs[0], "auto">,
    (
      deps: JobDeps,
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
 * the second. `auto` does every job that is due and returns when it comes back
 * (ADR 0012); only it can be asked for some jobs. A mode the player starts ignores its job's switch and keeps every
 * limit, amount kept and skip. The screen shows what is left to do, so a mode
 * starts over after a Game restart.
 */
export default defineScript<AlchemyArgs, AutoRun | undefined>({
  id: "world2.alchemy.alchemy",
  name: "Alchemy",
  isAuto: isAutoMode,
  startsOver: always,
  onCutOff: ([mode]) => {
    if (mode === "auto") {
      auto.ends(null, null);
    }
  },
  // Not at the end of the Run, which may have been cut off all the same.
  onCompleted: (result, { itemId }) => {
    if (result?.day) {
      auto.keepDay(result.day);
    }
    if (result?.summary !== undefined) {
      keepCycle(itemId, result.summary);
    }
  },
  onGameRestarted: () => {
    alchemyMemory.forgetGame();
    auto.forgetGame();
  },
  run: async ({ game, token, save, args: [mode, settings, named], jobs }) => {
    if (mode !== "auto" && !Object.hasOwn(MODES, mode)) {
      log("error", `unknown mode "${String(mode)}"`);
      return undefined;
    }
    const planning = createAlchemyPlanning({
      workerPath: join(workersDir(), PLANNING_WORKER_FILE),
      log,
    });
    try {
      const deps: JobDeps = {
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
      if (mode !== "auto") {
        await MODES[mode](deps, settingsOf(settings), named ?? []);
        return undefined;
      }
      // One Alchemy session per Queue item.
      const sessionId = runContext.getStore()?.runId || "alchemy";
      let summary: AlchemyCycleSummary | undefined;
      try {
        const next = await runAlchemyAuto({
          ...deps,
          plan: deps.plan as AutoDeps["plan"],
          auto,
          sessionId,
          settings: settingsOf(settings),
          jobs,
          keep: (made) => {
            summary = made;
          },
        });
        return { ...next, summary };
      } catch (error) {
        // A stop: no result says what the Alchemy Cycle did.
        if (summary !== undefined) {
          keepCycle(sessionId, summary);
        }
        throw error;
      }
    } finally {
      planning.dispose();
    }
  },
});
