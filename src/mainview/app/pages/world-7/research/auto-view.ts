// What the page knows of Research Auto (#420).
import {
  CYCLES_SHOWN,
  type ResearchCycleLine,
} from "@/shared/research/cycle-summary";
import {
  ALL_JOBS,
  type ResearchJob,
  type ResearchSwitches,
} from "@/shared/research/due";
import type { ResearchAutoState, ResearchHiddenPoints } from "@/types/scripts";

export type AutoView = {
  switches: ResearchSwitches;
  onSwitch: (job: ResearchJob, on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** What it said last, in this start or one before; null before the first. */
  state: ResearchAutoState | null;
  hidden: ResearchHiddenPoints | null;
  /** The last Research Cycles, newest first. */
  cycles: readonly ResearchCycleLine[];
};

/** Before the main process has told anything. */
export const NO_AUTO: AutoView = {
  switches: ALL_JOBS,
  onSwitch: () => {},
  isOn: false,
  state: null,
  hidden: null,
  cycles: [],
};

/** Whether it leaves the layout alone until it is started again. */
export const isLayoutStopped = ({ isOn, state }: AutoView): boolean =>
  isOn && state?.formulaOff != null;

/** The jobs whose pieces no plan may count on moving. */
export const leftToPlayer = (
  view: AutoView
): { lenses: boolean; shapes: boolean } => {
  const isStopped = isLayoutStopped(view);
  return {
    lenses: isStopped || !view.switches.lenses,
    shapes: isStopped || !view.switches.shapes,
  };
};

/** The investment that runs: after a restart of the app, that of the last
 *  Research Cycle. */
export const investmentOf = ({
  state,
  cycles,
}: AutoView): ResearchAutoState["investment"] =>
  state === null ? (cycles[0]?.investment ?? null) : state.investment;

/** Both lists as one, newest first, each Research Cycle once. */
export const joinCycles = (
  some: readonly ResearchCycleLine[],
  more: readonly ResearchCycleLine[]
): ResearchCycleLine[] =>
  [...new Map([...some, ...more].map((cycle) => [cycle.start, cycle])).values()]
    .sort((a, b) => b.start - a.start)
    .slice(0, CYCLES_SHOWN);
