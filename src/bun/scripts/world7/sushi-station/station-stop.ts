// How a step in the station stops a Run (ADR 0119): it logs why and the Run
// fails with those words, so the Queue says what the log says.

import type { Game } from "../../../game/game";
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
