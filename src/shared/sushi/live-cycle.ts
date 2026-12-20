// The Live Cycle (#278): what Auto publishes of the Cycle it plays, or the
// one that just ended, for the Sushi Station page. Kept in memory only.

import type { NextStep } from "./next-steps";

/** Where a planned step stands in the Cycle. */
export type LiveStepState = "done" | "now" | "next" | "skipped";

export type LiveStep = NextStep & { readonly state: LiveStepState };

/**
 * `running` while the Cycle plays; `between` once it ended done or refused;
 * `stopped` when the Run was cancelled; `failed` and `frozen` as the Cycle
 * summary's result.
 */
export type LivePhase = "running" | "between" | "stopped" | "failed" | "frozen";

export type LiveCounters = {
  readonly cooks: number;
  readonly merges: number;
  /** Slots holding sushi on the latest read Board; null before the first read. */
  readonly filled: number | null;
  readonly owned: number | null;
  /** When the Fill hold's wait for the next Cook's fuel ends; null when not waiting. */
  readonly fuelAt: number | null;
};

export type LiveCycle = {
  /** The Auto session: Auto's Queue item id. */
  readonly sessionId: string;
  /** The Cycle's number in the session, from 1. */
  readonly cycle: number;
  readonly startedAt: number;
  readonly phase: LivePhase;
  /** The steps Auto planned from the screen at the Cycle's start; empty before. */
  readonly steps: readonly LiveStep[];
  /** Auto's latest log line. */
  readonly now: { readonly text: string; readonly warn: boolean } | null;
  readonly counters: LiveCounters;
  /** Once the Cycle ended. */
  readonly end: {
    readonly at: number;
    /** The steps the Cycle ended with (`finish()`'s), when it ended done or refused. */
    readonly steps: readonly NextStep[] | null;
    readonly nextCycleAt: number | null;
    readonly why: string;
  } | null;
};
