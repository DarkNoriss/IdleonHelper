// How a step in the station stops a Run (ADR 0119): it logs why and the Run
// fails with those words, so the Queue says what the log says.

import type { Game } from "../../../game/game";
import { noExit, type OnExit } from "../../define-script";
import { activeTab, type StationLog } from "./station";

/** A stop already logged by the step that met it. */
export class StationStop extends Error {}

export const need = (isDone: boolean, step: string): void => {
  if (!isDone) {
    throw new StationStop(step);
  }
};

/** A Run's log under its own name, and what a stop is to say. */
export const createStepLog = (to: StationLog, name: string) => {
  /** The latest error line: why a step stopped the Run. */
  let problem: string | null = null;
  return {
    log: ((level, msg) => {
      if (level === "error") {
        problem = msg;
      }
      to(level, `${name}: ${msg}`);
    }) satisfies StationLog as StationLog,
    /** `error`, a stop in the words of its log line. */
    inItsWords: (error: unknown): unknown =>
      error instanceof StationStop
        ? new StationStop(problem ?? error.message)
        : error,
  } as const;
};

/** Stops the Run when a Board read may be of another tab (#314): a drag or a
 *  Cook would land there. */
export const onSushiTab = async (
  game: Game,
  log: StationLog
): Promise<void> => {
  const tab = await activeTab(game);
  if (tab !== "sushi") {
    log(
      "error",
      `stop — the Board read came from ${tab === null ? "no station tab" : `the ${tab.toUpperCase()} tab`}, not the SUSHI tab`
    );
    throw new StationStop("SUSHI tab");
  }
};

/**
 * The exit cleanups of one round, or of one Organize. `freeze` keeps them from
 * sending input once it ended on Frozen Frames. `drop` forgets them at its good
 * end, where MOVE was seen off: none is left to click after a later round's
 * freeze, and none piles up over a long Run.
 */
export const createRoundCleanups = (
  to: OnExit | undefined,
  log: StationLog
) => {
  let isFrozen = false;
  const removals = new Set<() => void>();
  return {
    onExit: ((cleanup) => {
      const remove = (to ?? noExit)(async (game) => {
        if (isFrozen) {
          log(
            "warn",
            "exit cleanup skipped — the Run ended on Frozen Frames: no input sent; the next Run sets the station right"
          );
          return;
        }
        await cleanup(game);
      });
      const removeOnce = () => {
        removals.delete(removeOnce);
        remove();
      };
      removals.add(removeOnce);
      return removeOnce;
    }) satisfies OnExit as OnExit,
    freeze: () => {
      isFrozen = true;
    },
    drop: () => {
      for (const remove of removals) {
        remove();
      }
    },
  } as const;
};
