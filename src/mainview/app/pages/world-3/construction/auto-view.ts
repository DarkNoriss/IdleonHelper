// What the page knows of Construction Auto (#522).
import type { ConstructionSession } from "@/shared/construction/cycle-summary";
import {
  ALL_JOBS,
  type ConstructionJob,
  type ConstructionSwitches,
} from "@/shared/construction/due";
import { CONSTRUCTION_DEFAULTS } from "@/shared/construction/settings";
import type {
  ConstructionAutoState,
  ConstructionHuntState,
} from "@/types/scripts";

export type AutoView = {
  switches: ConstructionSwitches;
  onSwitch: (job: ConstructionJob, on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** What it said last in this start; null before that. */
  state: ConstructionAutoState | null;
  /** The last Construction Cycles. */
  sessions: readonly ConstructionSession[];
  hunt: HuntView;
};

/** What the page knows of the Cog hunt (#668). */
export type HuntView = {
  /** Its switch: whether it may play by itself. */
  isSwitchedOn: boolean;
  onSwitch: (on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** The one in the Queue, or how the last one ended. */
  state: ConstructionHuntState | null;
};

export const NO_HUNT: HuntView = {
  isSwitchedOn: CONSTRUCTION_DEFAULTS.hunt,
  onSwitch: () => {},
  isOn: false,
  state: null,
};

/** Before the main process has told anything. */
export const NO_AUTO: AutoView = {
  switches: ALL_JOBS,
  onSwitch: () => {},
  isOn: false,
  state: null,
  sessions: [],
  hunt: NO_HUNT,
};

/** Whether it moves no Cog until it is started again. */
export const isLayingStopped = ({ isOn, state }: AutoView): boolean =>
  isOn && state?.formulaOff != null;
