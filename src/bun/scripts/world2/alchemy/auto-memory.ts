// What Alchemy Auto keeps between its Runs (#709): what it did of the Game day,
// which is on disk, and while the app runs when it comes back and what failed.

import {
  type AlchemyDay,
  type AlchemyPart,
  dayNow,
  FAILED_WAIT,
  FROZEN_WAIT,
  type NextRun,
} from "../../../../shared/alchemy/due";
import { errorMessage } from "../../../../shared/error-message";
import type { AlchemyAutoState } from "../../../../types/scripts";
import { backOffWait, createBackOffState } from "../../_shared/back-off";
import type { LastCycleStore } from "./last-cycle";
import type { AlchemyLog } from "./way-in";

const MINUTE_MS = 60_000;

type Session = {
  failed: { parts: readonly AlchemyPart[]; at: number } | null;
  /** What was said once already. */
  named: Set<AlchemyPart>;
};

export const createAutoMemory = ({
  store,
  publish = () => {},
  log = () => {},
}: {
  store: LastCycleStore;
  publish?: (state: AlchemyAutoState) => void;
  log?: AlchemyLog;
}) => {
  let state: AlchemyAutoState | null = null;
  /** What was to come next when this Run began. */
  let planned: NextRun | null = null;
  /** The same, while a Run that was asked for some jobs goes on: it comes all
   *  the same, also when that Run is cut off. */
  let kept: NextRun | null = null;
  let session: Session = { failed: null, named: new Set() };
  let failed = createBackOffState();
  let frozen = createBackOffState();
  let lastCycleAt: number | null = null;
  /** Read from disk once. */
  let day: AlchemyDay | null | "unread" = "unread";

  const set = (change: Partial<AlchemyAutoState>): void => {
    if (state !== null) {
      state = { ...state, ...change };
      publish(state);
    }
  };

  const keptDay = (): AlchemyDay | null => {
    if (day === "unread") {
      try {
        day = store.read();
      } catch (error) {
        log(
          "warn",
          `the last Alchemy Cycle does not read, so the day counts as a new one: ${errorMessage(error)}`
        );
        day = null;
      }
    }
    return day;
  };

  return {
    state: (): AlchemyAutoState | null => state,
    session: () => session,
    /** A Run begins; true when it is the first of its Alchemy session. That one
     *  forgets what failed.
     *  @param isAskedFor - Somebody asked for it, for some jobs only. */
    begin: (sessionId: string, isAskedFor: boolean): boolean => {
      const isNew = state?.sessionId !== sessionId;
      if (isNew) {
        session = { failed: null, named: new Set() };
        failed = createBackOffState();
        frozen = createBackOffState();
        kept = null;
        state = { sessionId, running: null, next: null, failure: null };
      }
      planned = state!.next ?? kept;
      kept = isAskedFor ? planned : null;
      set({ running: "look", next: null });
      return isNew;
    },
    /** Null when none was planned yet. */
    planned: (): NextRun | null => planned,
    does: (running: AlchemyAutoState["running"]): void => set({ running }),
    ends: (next: NextRun | null, failure: string | null): void =>
      set({ running: null, next, failure }),

    // ── The Game day ───────────────────────────────────────────────────────
    /** The day of a Save; the one that is kept when it does not say. */
    day: (reset: number | null): AlchemyDay => {
      const before = keptDay();
      return dayNow(before, reset ?? before?.reset ?? 0);
    },
    keepDay: (next: AlchemyDay): void => {
      if (JSON.stringify(next) === JSON.stringify(keptDay())) {
        return;
      }
      day = next;
      try {
        store.write(next);
      } catch (error) {
        log(
          "warn",
          `what was done today is not on disk: ${errorMessage(error)}`
        );
      }
    },
    lastCycleAt: (): number | null => lastCycleAt,
    cycleEnded: (now: number): void => {
      lastCycleAt = now;
    },

    // ── What went wrong ────────────────────────────────────────────────────
    /** These failed: they come back alone, later each time. */
    fail: (parts: readonly AlchemyPart[], now: number): number => {
      frozen.waitMinutes = null;
      const at = now + backOffWait(failed, FAILED_WAIT) * MINUTE_MS;
      session.failed = { parts, at };
      return at;
    },
    wentWell: (): void => {
      frozen.waitMinutes = null;
      failed.waitMinutes = null;
      session.failed = null;
    },
    frozenUntil: (now: number): number =>
      now + backOffWait(frozen, FROZEN_WAIT) * MINUTE_MS,

    /** After a Game restart (#457) what failed in it is no matter. What was done
     *  of the day stays kept: the game goes back a few minutes at the most. */
    forgetGame: (): void => {
      session.failed = null;
      failed = createBackOffState();
      frozen = createBackOffState();
    },
  };
};

export type AutoMemory = ReturnType<typeof createAutoMemory>;
