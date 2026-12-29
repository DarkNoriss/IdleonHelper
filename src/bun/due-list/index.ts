// The app's one Due list: on its Save, its Scripts' memory and its Queue.
import { join } from "node:path";
import type { DueListState } from "../../shared/due-list";
import { workersDir } from "../paths";
import { saveHolder } from "../save/save-holder";
import { getAppState, setState } from "../state-hub";
import { logger } from "../utils/index";
import { createDueList } from "./due-list";
import { createDueListThread, DUE_LIST_WORKER_FILE } from "./due-list-thread";
import type { AutoFacts } from "./entry";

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
    // No entry goes by a Run of before the app start.
    lastDoneAt: () => ({}),
    publish: (state) => {
      setState("dueList", state);
      told(state);
    },
    log: (level, message) => logger[level](message),
  });
