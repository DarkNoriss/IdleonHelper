import { createGameRun, createProbeRun } from "../game/index";
import { setState } from "../state-hub";
import { beginRun, endRun } from "../utils/index";
import { createQueueEngine } from "./engine";
import { createFreezeBoard } from "./freeze-board";

export type { AdhocRunInfo, QueueEngine } from "./engine";

/** What the app tells the player about a frozen game. */
export const freezeBoard = createFreezeBoard((state) =>
  setState("freeze", state)
);

/** The app's one Queue, on the live Game. */
export const queueEngine = createQueueEngine({
  openRun: createGameRun,
  openProbeRun: createProbeRun,
  emit: (snapshot) => setState("queue", snapshot),
  addNotice: freezeBoard.addNotice,
  transcript: { begin: beginRun, end: endRun },
});
