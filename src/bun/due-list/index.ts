// The app's one Due list: on its Save, its Scripts' memory and its Queue.
import { join } from "node:path";
import type { DueListState } from "../../shared/due-list";
import { workersDir } from "../paths";
import { saveHolder } from "../save/save-holder";
import { sushiSessions } from "../scripts/world7/sushi-station/app-sessions";
import { getAppState, setState } from "../state-hub";
import { logger } from "../utils/index";
import { createDueList } from "./due-list";
import { createDueListThread, DUE_LIST_WORKER_FILE } from "./due-list-thread";
import type { AutoFacts } from "./entry";

const DAY_MS = 24 * 60 * 60_000;

/** The Sushi Station's rule goes by when its Auto last did its work, and only
 *  its sessions say that over an app start. It counts for the Game day in which
 *  it started. A Cycle with a refused Priority
 *  ran to its sleep too. */
const lastDoneAt = (): Record<string, number> => {
  const done = sushiSessions()
    .recent(Date.now() - DAY_MS)
    .filter(({ result }) => result === "done" || result === "refused")
    .map(({ start }) => start);
  return done.length === 0
    ? {}
    : { "world7.sushiStation.sushi": Math.max(...done) };
};

export const createAppDueList = (
  autos: () => Record<string, AutoFacts>,
  told: (state: DueListState) => void
) =>
  createDueList({
    saves: saveHolder,
    openThread: () =>
      createDueListThread({
        workerPath: join(workersDir(), DUE_LIST_WORKER_FILE),
        log: (level, message) => logger[level](message),
      }),
    state: getAppState,
    autos,
    lastDoneAt,
    publish: (state) => {
      setState("dueList", state);
      told(state);
    },
    log: (level, message) => logger[level](message),
  });
