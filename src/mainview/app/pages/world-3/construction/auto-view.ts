// What the page knows of Construction Auto (#522).
import type { ConstructionSession } from "@/shared/construction/cycle-summary";
import {
  ALL_JOBS,
  type ConstructionJob,
  type ConstructionSwitches,
} from "@/shared/construction/due";
import type { ConstructionAutoState } from "@/types/scripts";

export type AutoView = {
  switches: ConstructionSwitches;
  onSwitch: (job: ConstructionJob, on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** What it said last in this start; null before that. */
  state: ConstructionAutoState | null;
  /** The last Construction Cycles. */
  sessions: readonly ConstructionSession[];
};

/** Before the main process has told anything. */
export const NO_AUTO: AutoView = {
  switches: ALL_JOBS,
  onSwitch: () => {},
  isOn: false,
  state: null,
  sessions: [],
};

/** Whether it moves no Cog until it is started again. */
export const isLayingStopped = ({ isOn, state }: AutoView): boolean =>
  isOn && state?.formulaOff != null;
