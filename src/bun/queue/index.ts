import { createGameRun } from "../game/index";
import { setState } from "../state-hub";
import { beginRun, endRun } from "../utils/index";
import { createQueueEngine } from "./engine";

export type { QueueEngine } from "./engine";

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  emit: (snapshot) => setState("queue", snapshot),
  transcript: { begin: beginRun, end: endRun },
});
