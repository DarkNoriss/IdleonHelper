import { join } from "node:path";
import type { ConstructionCycleSummary } from "../../../../shared/construction/cycle-summary";
import { settingsOf } from "../../../../shared/construction/settings";
import { errorMessage } from "../../../../shared/error-message";
import type { ConstructionArgs } from "../../../../types/scripts";
import { workersDir } from "../../../paths";
import { getState, setState } from "../../../state-hub";
import { delay } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { runContext } from "../../../utils/run-context";
import {
  always,
  type AutoResult,
  defineScript,
  isAutoMode,
} from "../../define-script";
import { closeLavaMessage } from "../../game-nav/lava-message";
import { closePanels } from "../../game-nav/world-map";
import { constructionCycles } from "./app-cycles";
import { cogMemory, trimmedMemory, untouchedBoard } from "./app-memory";
import { runConstructionAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { runBoard } from "./board-mode";
import { runBuildings } from "./buildings-mode";
import { runCollect } from "./collect-mode";
import { runFlags } from "./flags-mode";
import { type HuntResult, runCogHunt } from "./hunt";
import { createHuntMemory } from "./hunt-memory";
import {
  createConstructionPlanning,
  PLANNING_WORKER_FILE,
} from "./planning-thread";
import { runTrash } from "./trash-mode";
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

const auto = createAutoMemory((state) => setState("constructionAuto", state));

const hunt = createHuntMemory((state) => setState("constructionHunt", state));

/** A one-use mode that moves Cogs. It fails while somebody else moves them. */
const movesCogs = async (work: () => Promise<unknown>): Promise<void> => {
  if (!(await hunt.whileCogsMove(work))) {
    throw new Error(
      "another Run trashes, lays or collects Cogs now, so nothing was done: start it again once that has ended"
    );
  }
};

const keepCycle = (
  sessionId: string,
  summary: ConstructionCycleSummary
): void => {
  try {
    constructionCycles().append(sessionId, summary);
  } catch (error) {
    log("warn", `the Construction Cycle was not kept: ${errorMessage(error)}`);
  }
};

const startPlanning = () =>
  createConstructionPlanning({
    workerPath: join(workersDir(), PLANNING_WORKER_FILE),
    log,
  });

/** What Auto returns: when it comes back, how its work ended, and its
 *  Construction Cycle, if any. */
type AutoRun = AutoResult & { summary?: ConstructionCycleSummary };
/** What a round of the Cog hunt returns; with no time to come back it ended. */
type HuntRun = HuntResult & { summary?: ConstructionCycleSummary };

/**
 * The Construction Script (#476); its mode is the first Run arg. `auto` does
 * what is due and returns when it comes back (ADR 0012), `hunt` does one round of
 * the Cog hunt and comes back until that has ended; the others run once.
 * Only `auto` can be asked for some jobs: "buildings", "flags", "jewelCogs".
 * The screen shows what is left to do, so a mode starts over after a Game
 * restart.
 * What a mode did to the Cogs is remembered until a Save shows it (ADR 0065).
 */
export default defineScript<ConstructionArgs, AutoRun | HuntRun | undefined>({
  id: "world3.construction.construction",
  name: "Construction",
  isAuto: isAutoMode,
  startsOver: always,
  onCutOff: ([mode]) => {
    if (mode === "auto") {
      auto.ends(null, null);
    }
    if (mode === "hunt") {
      hunt.stops();
    }
  },
  // Not at the end of the Run, which may have been cut off all the same.
  onCompleted: (result, { itemId }) => {
    if (result?.summary !== undefined) {
      keepCycle(itemId, result.summary);
    }
  },
  onGameRestarted: () => {
    cogMemory.forgetGame();
    auto.forgetGame();
  },
  run: async ({ game, token, save, args, jobs, onExit }) => {
    const deps = {
      game,
      save,
      log,
      wait: (ms: number) => delay(ms, token),
      now: Date.now,
      closeMessage: () => closeLavaMessage(game, token, log),
      // No trip: what it clicks next is only what it sees, 3 tries at most
      closePanels: async () => {
        await closePanels(game, token, log);
      },
    };
    switch (args[0]) {
      case "auto": {
        // One Construction session per Queue item.
        const sessionId = runContext.getStore()?.runId || "construction";
        const planning = startPlanning();
        let summary: ConstructionCycleSummary | undefined;
        try {
          const next = await runConstructionAuto({
            ...deps,
            auto,
            memory: cogMemory,
            trimmed: trimmedMemory,
            sessionId,
            settings: settingsOf(args[1]),
            jobs,
            look: (request) => planning.answer(request, token),
            order: (request) => planning.answer(request, token),
            after: (request) => planning.answer(request, token),
            untouched: () => untouchedBoard().read(),
            keepUntouched: (board) => untouchedBoard().keep(board),
            publish: (laying) => setState("constructionBoard", laying),
            onExit,
            rest: Bun.sleep,
            keep: (made) => {
              summary = made;
            },
            isHunting: () => hunt.isOn(getState("queue").queue),
            whileCogsMove: hunt.whileCogsMove,
          });
          return { ...next, summary };
        } catch (error) {
          // A stop: no result says what the Construction Cycle did.
          if (summary !== undefined) {
            keepCycle(sessionId, summary);
          }
          throw error;
        } finally {
          planning.dispose();
        }
      }
      case "hunt": {
        const sessionId = runContext.getStore()?.runId || "construction-hunt";
        const planning = startPlanning();
        let summary: ConstructionCycleSummary | undefined;
        try {
          const end = await runCogHunt({
            ...deps,
            auto,
            hunt,
            memory: cogMemory,
            trimmed: trimmedMemory,
            sessionId,
            isQueued: getState("queue").queue.some(
              ({ itemId }) => itemId === sessionId
            ),
            settings: settingsOf(args[1]),
            isByHand: args[2] === "byHand",
            look: (request) => planning.answer(request, token),
            order: (request) => planning.answer(request, token),
            after: (request) => planning.answer(request, token),
            untouched: () => untouchedBoard().read(),
            keepUntouched: (board) => untouchedBoard().keep(board),
            publish: (laying) => setState("constructionBoard", laying),
            onExit,
            rest: Bun.sleep,
            keep: (made) => {
              summary = made;
            },
          });
          return { ...end, summary };
        } catch (error) {
          // A stop: no result says what the Hunt round did.
          if (summary !== undefined) {
            keepCycle(sessionId, summary);
          }
          throw error;
        } finally {
          planning.dispose();
        }
      }
      case "buildings":
        await runBuildings({ ...deps, trimmed: trimmedMemory }, args[1]);
        return undefined;
      case "flags":
        await runFlags(deps);
        return undefined;
      case "collect":
        await movesCogs(() => runCollect({ ...deps, memory: cogMemory }));
        return undefined;
      case "board": {
        const [, goal, laid = null, flagsStay = false] = args;
        const given = laid === "untouched" ? untouchedBoard().read() : laid;
        if (laid !== null && given === null) {
          log("warn", "nothing to lay: the app never moved a Cog");
          return undefined;
        }
        const planning = startPlanning();
        try {
          await movesCogs(() =>
            runBoard(
              {
                ...deps,
                memory: cogMemory,
                plan: (request) => planning.answer(request, token),
                publish: (laying) => setState("constructionBoard", laying),
                keepUntouched: (board) => untouchedBoard().keep(board),
              },
              { goal, given, flagsStay }
            )
          );
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      case "trash": {
        const [, goal, list] = args;
        const planning = startPlanning();
        try {
          await movesCogs(() =>
            runTrash(
              {
                ...deps,
                memory: cogMemory,
                plan: (request) => planning.answer(request, token),
                onExit,
                rest: Bun.sleep,
              },
              { goal, list }
            )
          );
        } finally {
          planning.dispose();
        }
        return undefined;
      }
      default:
        log("error", `unknown mode "${String(args[0])}"`);
        return undefined;
    }
  },
});
