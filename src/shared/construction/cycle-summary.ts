// One Construction Cycle as it is kept (#522): what it did, and what the gain
// is worked out from later (#523). No character is named in it.
import type { TotalOff } from "@/types/scripts";
import type { RunSummary } from "../sessions";
import type { ConstructionJob } from "./due";
import type { AutoMeasure, CogBoardGoal, GoalWeights } from "./goal";
import type { HuntReason } from "./hunt";
import type { Rates } from "./rules";
import type { Total } from "./totals";

export type ConstructionCycleEnd =
  | "done"
  /** A job failed, or Construction did not open. */
  | "failed"
  | "frozen"
  | "stopped";

/** What fills by itself: a Flag's Cog slot, or a Building in a Build slot.
 *  `perHour` is null where that is not known. */
export type FlagFills = { slot: number; perHour: number | null };
export type BuildingFills = {
  building: number;
  level: number | null;
  perHour: number | null;
};
export type Fills = { flags: FlagFills[]; buildings: BuildingFills[] };

export type ConstructionCycleSummary = RunSummary & {
  ended: ConstructionCycleEnd;
  /** What went wrong; null when nothing did. */
  why: string | null;
  /** For which jobs it came: some only when they were tried again. */
  asked: "all" | ConstructionJob[];
  /** Set when it was a Hunt round, and no Construction Cycle (#668). */
  hunt?: {
    /** Counted from 1. */
    round: number;
    withoutGain: number;
    /** Why it collected no more; null while the hunt goes on. */
    closing: HuntReason | null;
  };
  /** The jobs that had their turn. */
  jobs: ConstructionJob[];
  failed: ConstructionJob[];

  // ── The Cog board ───────────────────────────────────────────────────────
  goal: CogBoardGoal;
  /** Null without a plan. */
  weights: GoalWeights | null;
  /** What the weights of `auto` were chosen by; null without it. Summaries
   *  from before ADR 0082 have none. */
  measured?: AutoMeasure | null;
  /** The totals as the game printed them at the end; null when not read. */
  screen: Record<Total, number> | null;
  /** By the rules, with the levels and bonuses of this Cycle. Null when the
   *  app did not know where the Cogs lie. */
  rates: {
    before: Rates;
    /** Counted as laid at the end. */
    after: Rates | null;
    planned: Rates;
    /** The Untouched board; the board before when the app never moved a Cog. */
    untouched: Rates;
  } | null;
  /** Drags seen to work, and those the game lost. */
  drags: number;
  lost: number;
  /** The totals that were not those of the rules. */
  off: TotalOff[];

  // ── Cogs ────────────────────────────────────────────────────────────────
  collected: {
    jewel: number;
    /** Nooby, Decent, Superb, Ulti. */
    byMaker: number[];
    /** Jewel or Ulti Cogs that could not be told apart. */
    unknown: number;
  };
  trashed: number;
  /** Free Spare places at the end, as far as they are proven. */
  freeSpares: number | null;

  // ── Buildings ───────────────────────────────────────────────────────────
  /** Levels built, by Building. */
  finished: number[];
  paid: { building: number; level: number; salt: number; price: number }[];
  missingSalts: { salt: number; needed: number; there: number | null }[];
  /** How long a Full Building held a Trimmed slot, ms. */
  fullHeld: { building: number; ms: number }[];

  // ── Flags ───────────────────────────────────────────────────────────────
  /** The Cog slot of each placed Flag at the start. */
  flags: (FlagFills & { filled: number; price: number })[];
  /** The places whose Cog slot opened. */
  opened: number[];

  /** The Save it started from, for the check of rate times time. */
  saved: {
    /** The game's clock when it wrote it, s. */
    gameClock: number | null;
    /** What is in the Build slots. */
    buildings: (BuildingFills & { progress: number | null })[];
  };
  /** What fills after it; null when that was not counted. */
  leaves: Fills | null;
};

/** How many the page lists. */
export const CYCLES_SHOWN = 30;

/** The Construction Cycles of one Construction session, newest first. */
export type ConstructionSession = {
  sessionId: string;
  cycles: ConstructionCycleSummary[];
};

/** The last Construction Cycles by session, each once, both newest first. */
export const newestSessions = (
  sessions: readonly ConstructionSession[]
): ConstructionSession[] => {
  const all = new Map<
    number,
    { sessionId: string; cycle: ConstructionCycleSummary }
  >();
  for (const { sessionId, cycles } of sessions) {
    for (const cycle of cycles) {
      all.set(cycle.start, { sessionId, cycle });
    }
  }
  const byId = new Map<string, ConstructionCycleSummary[]>();
  for (const { sessionId, cycle } of [...all.values()]
    .sort((a, b) => b.cycle.start - a.cycle.start)
    .slice(0, CYCLES_SHOWN)) {
    byId.set(sessionId, [...(byId.get(sessionId) ?? []), cycle]);
  }
  return [...byId].map(([sessionId, cycles]) => ({ sessionId, cycles }));
};
