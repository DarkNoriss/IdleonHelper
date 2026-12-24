// One Research Cycle as it is kept (#420): what it did, and what the gain is
// worked out from later (#422).
import type { GridShape } from "@/types/research";
import type { ResearchBuy } from "@/types/scripts";
import type { RunSummary } from "../sessions";
import type { OutsideMultiplier, SavedAccount } from "./rules";

export type CycleEnd =
  | "done"
  /** A job failed, or the way home did. */
  | "failed"
  | "frozen"
  | "stopped";

export type ResearchCycleSummary = RunSummary & {
  rollsUsed: number;
  /** Observations found, as a Save showed. */
  found: number[];
  bought: ResearchBuy[];
  lensesMoved: number;
  shapesMoved: number;
  /** The total rate on screen; null when it was not read, or is 1e9 or more. */
  rateBefore: number | null;
  rateAfter: number | null;
  ended: CycleEnd;
  /** What went wrong; null when nothing did. */
  why: string | null;
  /** The Research part of the Save the Research Cycle started from. */
  saved: SavedAccount;
  shapes: GridShape[];
  rollsLeft: number | null;
  /** The Research multiplier at the end; null when it was never read. */
  multiplier: number | null;
  /** The same, split by the Additive part; null while that is not measured. */
  outside: OutsideMultiplier | null;
  /** What was paid since the last Research Cycle, and of how much real time: only the
   *  time between two Saves of one layout counts. Null when none did. */
  paid: { seconds: number; ofSeconds: number } | null;
  /** The rate that was more than 1% off the formula and stopped the layout
   *  changes; null when none was. Not in those kept before #422. */
  formulaOff?: { predicted: number; read: number } | null;
  isLocked: boolean | null;
  /** While the rate is lower on purpose: since when, and what it was. */
  investment: { since: number; perHour: number } | null;
};

/** What the page's list shows of it. */
export type ResearchCycleLine = Omit<
  ResearchCycleSummary,
  "saved" | "shapes" | "outside"
>;

export const cycleLine = ({
  saved: _saved,
  shapes: _shapes,
  outside: _outside,
  ...line
}: ResearchCycleSummary): ResearchCycleLine => line;

/** How many the page lists. */
export const CYCLES_SHOWN = 30;
