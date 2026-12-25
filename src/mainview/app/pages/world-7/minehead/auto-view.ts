// What the page knows of Minehead Auto (#572).
import {
  type MineheadCycleLine,
  MINEHEAD_CYCLES_SHOWN,
} from "@/shared/minehead/cycle-summary";
import { ALL_JOBS, type MineheadSwitches } from "@/shared/minehead/due";
import type { MineheadAutoState, QueueItem } from "@/types/scripts";

export type AutoView = {
  switches: MineheadSwitches;
  onSwitch: (job: keyof MineheadSwitches, on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** Of this Minehead session; null before its first Run. */
  state: MineheadAutoState | null;
  /** The last Minehead Cycles, newest first. */
  cycles: readonly MineheadCycleLine[];
};

/** Before the main process has told anything. */
export const NO_AUTO: AutoView = {
  switches: ALL_JOBS,
  onSwitch: () => {},
  isOn: false,
  state: null,
  cycles: [],
};

const MINEHEAD_SCRIPT_ID: string = "world7.minehead.minehead";

/** The Minehead session in the Queue: the id of Minehead Auto's Queue item. */
export const mineheadSessionOf = (queue: readonly QueueItem[]): string | null =>
  queue.find(
    ({ scriptId, args }) =>
      scriptId === MINEHEAD_SCRIPT_ID && args[0] === "auto"
  )?.itemId ?? null;

/** Both lists as one, newest first, each Minehead Cycle once. */
export const joinCycles = (
  some: readonly MineheadCycleLine[],
  more: readonly MineheadCycleLine[]
): MineheadCycleLine[] =>
  [...new Map([...some, ...more].map((cycle) => [cycle.start, cycle])).values()]
    .sort((a, b) => b.start - a.start)
    .slice(0, MINEHEAD_CYCLES_SHOWN);

/** The Minehead Cycles by Minehead session, newest first. */
export const bySession = (
  cycles: readonly MineheadCycleLine[]
): MineheadCycleLine[][] => {
  const sessions = new Map<string, MineheadCycleLine[]>();
  for (const cycle of cycles) {
    const session = sessions.get(cycle.sessionId);
    if (session === undefined) {
      sessions.set(cycle.sessionId, [cycle]);
    } else {
      session.push(cycle);
    }
  }
  return [...sessions.values()];
};
