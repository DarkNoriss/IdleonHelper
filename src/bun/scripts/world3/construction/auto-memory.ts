// What Construction Auto keeps between its Runs while the app runs (#522):
// when it comes back and for what, what failed, and what it doubts. After a
// restart of the app it starts anew.

import {
  type ConstructionJob,
  type DueSave,
  FAILED_WAIT,
  FROZEN_WAIT,
  type NextRun,
} from "../../../../shared/construction/due";
import type { ConstructionSave } from "../../../../types/construction-save";
import type {
  ConstructionAutoState,
  TotalOff,
} from "../../../../types/scripts";
import { backOffWait, createBackOffState } from "../../_shared/back-off";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** A Run for some jobs only does all of them when that much went by. */
const REGULAR_MS = 4 * HOUR_MS;

/** A laying of the Cog board that the screen did not agree with. */
export type BoardDoubt = {
  /** The Save whose ids `expected` goes by. */
  save: ConstructionSave;
  /** Where the Cogs should lie, if the screen is what is wrong. */
  expected: readonly number[];
  off: TotalOff[];
};

type Session = {
  lastCycleAt: number | null;
  failed: { jobs: readonly ConstructionJob[]; at: number } | null;
  boardWaitsSince: number | null;
  doubt: BoardDoubt | null;
  /** Doubts one after another. */
  doubts: number;
  /** What was said once already. */
  named: Set<ConstructionJob>;
};

const newSession = (): Session => ({
  lastCycleAt: null,
  failed: null,
  boardWaitsSince: null,
  doubt: null,
  doubts: 0,
  named: new Set(),
});

export const createAutoMemory = (
  publish: (state: ConstructionAutoState) => void = () => {}
) => {
  let state: ConstructionAutoState | null = null;
  let asked: NextRun | null = null;
  /** What was to come next when a Run was asked for some jobs only (#672);
   *  until a Run for all jobs begins. */
  let kept: NextRun | null = null;
  let session = newSession();
  let failed = createBackOffState();
  let frozen = createBackOffState();
  /** The age of the first Save since the app started. */
  let firstSave: number | null = null;
  /** When each Building in a Trimmed slot is Full, by the last look. */
  const fullAt = new Map<number, number>();

  const set = (change: Partial<ConstructionAutoState>): void => {
    if (state !== null) {
      state = { ...state, ...change };
      publish(state);
    }
  };

  /** Those a Run for some jobs did not try again. */
  const stillFailed = (asked: NextRun["jobs"]): ConstructionJob[] =>
    asked === "all"
      ? []
      : (session.failed?.jobs ?? []).filter((job) => !asked.includes(job));

  return {
    session: () => session,
    state: (): ConstructionAutoState | null => state,
    /** A Run begins. Started again, it forgets what failed and what stopped
     *  the Cog board.
     *  @param isAskedFor - Somebody asked for this Run, for some jobs only. */
    begin: (sessionId: string, isAskedFor = false): void => {
      if (state?.sessionId !== sessionId) {
        session = newSession();
        failed = createBackOffState();
        frozen = createBackOffState();
        kept = null;
        state = {
          sessionId,
          running: null,
          next: null,
          failure: null,
          formulaOff: null,
        };
      }
      asked = state.next;
      if (isAskedFor) {
        kept = asked ?? kept;
      }
      set({ running: "look", next: null });
    },
    /** For which jobs this Run comes. */
    asked: (now: number): NextRun["jobs"] => {
      const jobs =
        asked === null ||
        (session.lastCycleAt !== null &&
          now >= session.lastCycleAt + REGULAR_MS)
          ? "all"
          : asked.jobs;
      if (jobs === "all") {
        kept = null;
      }
      return jobs;
    },
    keptNext: (): NextRun | null => kept,
    does: (running: ConstructionAutoState["running"]): void => set({ running }),
    ends: (next: NextRun | null, failure: string | null): void =>
      set({ running: null, next, failure }),

    /** Whether this Save is another than the one the app started with, which
     *  can be from before what the app did last. */
    isNewSave: (builtAt: number): boolean => {
      firstSave ??= builtAt;
      return builtAt > 0 && builtAt !== firstSave;
    },

    // ── What went wrong ────────────────────────────────────────────────────
    /** These jobs failed: they come back alone, later each time. */
    fail: (
      jobs: readonly ConstructionJob[],
      asked: NextRun["jobs"],
      now: number
    ): void => {
      frozen.waitMinutes = null;
      session.failed = {
        jobs: [...new Set([...stillFailed(asked), ...jobs])],
        at: now + backOffWait(failed, FAILED_WAIT) * MINUTE_MS,
      };
    },
    /** Nothing failed in a Run for these jobs. */
    wentWell: (asked: NextRun["jobs"]): void => {
      frozen.waitMinutes = null;
      const jobs = stillFailed(asked);
      if (session.failed !== null && jobs.length > 0) {
        session.failed = { ...session.failed, jobs };
      } else {
        session.failed = null;
        failed.waitMinutes = null;
      }
    },
    frozenMinutes: (): number => backOffWait(frozen, FROZEN_WAIT),
    stopLaying: (formulaOff: TotalOff[]): void => set({ formulaOff }),

    // ── What the Save does not say ─────────────────────────────────────────
    sawBuildings: ({ buildings, receivedAt }: DueSave): void => {
      for (const { building, counts, full, hours } of buildings.levelling) {
        if (counts !== true || receivedAt === null) {
          fullAt.delete(building);
        } else if (!full && hours !== null && Number.isFinite(hours)) {
          fullAt.set(building, receivedAt + hours * HOUR_MS);
        } else if (full && !fullAt.has(building)) {
          // Longer than that, but not how much.
          fullAt.set(building, receivedAt);
        }
      }
    },
    /** How long a finished Building was Full in its Trimmed slot; null when it
     *  was in none. */
    heldFull: (building: number, now: number): number | null => {
      const at = fullAt.get(building);
      fullAt.delete(building);
      return at === undefined ? null : Math.max(0, now - at);
    },

    /** After a Game restart (#457) nothing that was seen in it holds. */
    forgetGame: (): void => {
      session.doubt = null;
      session.doubts = 0;
      session.boardWaitsSince = null;
      failed = createBackOffState();
      frozen = createBackOffState();
      fullAt.clear();
    },
  };
};

export type AutoMemory = ReturnType<typeof createAutoMemory>;
