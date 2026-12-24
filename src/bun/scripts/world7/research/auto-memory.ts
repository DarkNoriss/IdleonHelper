// What Research Auto keeps between its Runs while the app runs (#420): when it
// planned last, which jobs have nothing to do, what stopped it, and how much
// was paid since its last Research Cycle. After a restart of the app it starts anew.

import {
  type LastRuns,
  type ResearchJob,
  type Settled,
} from "../../../../shared/research/due";
import {
  paidSecondsBetween,
  type SavedAccount,
} from "../../../../shared/research/rules";
import type { ResearchAutoState } from "../../../../types/scripts";
import type { Stranded } from "../../_shared/away/go-away";
import {
  type BackOffState,
  backOffWait,
  createBackOffState,
} from "../../_shared/back-off";
import type { FormulaOff } from "./research-check";

/** A Run in which something failed (#372). */
const FAILED = { firstMinutes: 5, maxMinutes: 60 };
const FROZEN = { firstMinutes: 1, maxMinutes: 10 };

type Paid = { seconds: number; ofSeconds: number };

const fresh = (
  sessionId: string,
  investment: ResearchAutoState["investment"]
): ResearchAutoState => ({
  sessionId,
  running: null,
  nextLookAt: null,
  lastRuns: null,
  formulaOff: null,
  investment,
  forecast: null,
  leftFrom: null,
  failure: null,
});

export const createAutoMemory = (
  publish: (state: ResearchAutoState) => void = () => {},
  /** The investment that ran when the app was closed. */
  keptInvestment: () => ResearchAutoState["investment"] = () => null
) => {
  let state: ResearchAutoState | null = null;
  let failed: BackOffState = createBackOffState();
  let frozen: BackOffState = createBackOffState();
  let stranded: Stranded | null = null;
  /** The character whose work at the desk was begun and not finished. */
  let unfinished: number | null = null;
  /** The last Save looked at, and when the app had it. */
  let watched: { saved: SavedAccount; at: number } | null = null;
  let paid: Paid | null = null;

  const set = (change: Partial<ResearchAutoState>): void => {
    if (state !== null) {
      state = { ...state, ...change };
      publish(state);
    }
  };
  const lastRunsOf = (character: number): LastRuns => {
    const last = state?.lastRuns;
    return last?.character === character
      ? last
      : { character, plan: null, outOfView: [], settled: {} };
  };

  return {
    /** A Run begins. Started again, it forgets what stopped it and plans
     *  anew. */
    begin: (sessionId: string): void => {
      if (state?.sessionId !== sessionId) {
        failed = createBackOffState();
        frozen = createBackOffState();
        unfinished = null;
        state = fresh(
          sessionId,
          state === null ? keptInvestment() : state.investment
        );
      }
      set({ running: "look", nextLookAt: null });
    },
    /** After a Game restart (#457): what was moved may be lost, so the day's
     *  plan is made again. The way back, the investment and
     *  work left at the desk stay. */
    forgetGame: (): void => {
      set({ lastRuns: null });
      failed = createBackOffState();
      frozen = createBackOffState();
      watched = null;
    },
    state: (): ResearchAutoState | null => state,
    does: (running: ResearchAutoState["running"]): void => set({ running }),
    lastRuns: lastRunsOf,
    planned: (character: number, plan: LastRuns["plan"]): void =>
      set({ lastRuns: { ...lastRunsOf(character), plan } }),
    /** The work at the desk begins, and null once every job there had its turn.
     *  What took the character there may be answered by the first look at the
     *  screen, so when it breaks off nothing else says that the rest is still
     *  to do (#550). */
    setUnfinished: (character: number | null): void => {
      unfinished = character;
    },
    isUnfinished: (character: number): boolean => unfinished === character,
    settled: (character: number, job: ResearchJob, settled: Settled): void => {
      const last = lastRunsOf(character);
      set({
        lastRuns: { ...last, settled: { ...last.settled, [job]: settled } },
      });
    },
    stopLayouts: (formulaOff: FormulaOff): void => set({ formulaOff }),
    /** The first forecast of a session; one of an older session is late. */
    forecast: (
      sessionId: string,
      forecast: NonNullable<ResearchAutoState["forecast"]>
    ): void => {
      if (state?.sessionId === sessionId) {
        set({ forecast });
      }
    },
    /** What the Lenses did to the rate. Lower is an investment, until the rate
     *  is back. */
    sawRates: (
      { before, after }: { before: number | null; after: number | null },
      now: number
    ): void => {
      const rate = after ?? before;
      const investment = state?.investment ?? null;
      if (investment !== null && rate !== null && rate >= investment.perHour) {
        set({ investment: null });
      } else if (
        investment === null &&
        before !== null &&
        after !== null &&
        after < before
      ) {
        set({ investment: { since: now, perHour: before } });
      }
    },
    /** The one-use `lenses` mode placed them for today. */
    endInvestment: (): void => {
      // Before the first start too, since the last Research Cycle knows of one.
      state ??= fresh("", null);
      set({ investment: null });
    },

    // ── The way back ───────────────────────────────────────────────────────
    stranded: (): Stranded | null => stranded,
    strand: (left: Stranded | null): void => {
      stranded = left;
      const isAway = left !== null && left.on.some((map) => map !== left.home);
      set({ leftFrom: isAway ? left.home : null });
    },
    /** The player stopped it: where the character stays is theirs. */
    forgetStranded: (): void => {
      stranded = null;
    },

    // ── What is paid ───────────────────────────────────────────────────────
    /** Counts the time between the last Save looked at and this one. */
    watch: (saved: SavedAccount, at: number): void => {
      if (watched !== null && at <= watched.at) {
        return;
      }
      const seconds =
        watched === null ? null : paidSecondsBetween(watched.saved, saved);
      if (watched !== null && seconds !== null) {
        paid = {
          seconds: (paid?.seconds ?? 0) + seconds,
          ofSeconds: (paid?.ofSeconds ?? 0) + (at - watched.at) / 1000,
        };
      }
      watched = { saved, at };
    },
    takePaid: (): Paid | null => {
      const taken = paid;
      paid = null;
      return taken;
    },

    // ── The end of a Run ───────────────────────────────────────────────────
    /** Minutes to wait after a Run that failed, doubling while they do. */
    waitAfter: (end: "failed" | "frozen"): number => {
      if (end === "frozen") {
        return backOffWait(frozen, FROZEN);
      }
      frozen.waitMinutes = null;
      return backOffWait(failed, FAILED);
    },
    wentWell: (): void => {
      failed.waitMinutes = null;
      frozen.waitMinutes = null;
    },
    ends: (nextLookAt: number | null, failure: string | null): void =>
      set({ running: null, nextLookAt, failure }),
  };
};

export type AutoMemory = ReturnType<typeof createAutoMemory>;
