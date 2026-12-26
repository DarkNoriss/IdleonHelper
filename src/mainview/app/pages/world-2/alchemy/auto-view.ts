// What the page knows of Alchemy Auto (#709).
import type { AlchemySession } from "@/shared/alchemy/cycle-summary";
import type { AlchemyJob, AlchemySwitches } from "@/shared/alchemy/due";
import { ALCHEMY_DEFAULTS } from "@/shared/alchemy/settings";
import type { AlchemyAutoState } from "@/types/scripts";

export type AutoView = {
  switches: Readonly<AlchemySwitches>;
  onSwitch: (job: AlchemyJob, on: boolean) => void;
  /** Whether it is in the Queue. */
  isOn: boolean;
  /** What it said last in this start; null before that. */
  state: AlchemyAutoState | null;
  /** The last Alchemy Cycles. */
  sessions: readonly AlchemySession[];
};

/** Before the main process has told anything. */
export const NO_AUTO: AutoView = {
  switches: ALCHEMY_DEFAULTS.switches,
  onSwitch: () => {},
  isOn: false,
  state: null,
  sessions: [],
};
