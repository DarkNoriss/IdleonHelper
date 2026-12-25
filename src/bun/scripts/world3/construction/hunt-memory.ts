// What the Cog hunt keeps between its Runs while the app runs (#668): its
// counts, and whether one is on. After a restart of the app it starts anew.

import { FROZEN_WAIT } from "../../../../shared/construction/due";
import { type HuntCounts, newHunt } from "../../../../shared/construction/hunt";
import type {
  ConstructionHuntState,
  QueueItem,
  ScriptMap,
} from "../../../../types/scripts";
import { backOffWait, createBackOffState } from "../../_shared/back-off";

const SCRIPT_ID: keyof ScriptMap = "world3.construction.construction";

/** Whether a hunt is in the Queue: from when it is put there until its item
 *  leaves it, however that comes. The page and the Due list go by the same. */
export const isHuntQueued = (
  queue: readonly Pick<QueueItem, "scriptId" | "args">[]
): boolean =>
  queue.some(
    ({ scriptId, args }) => scriptId === SCRIPT_ID && args[0] === "hunt"
  );

export const createHuntMemory = (
  publish: (state: ConstructionHuntState) => void = () => {}
) => {
  let sessionId: string | null = null;
  let counts = newHunt(0);
  let running: ConstructionHuntState["running"] = null;
  let nextAt: number | null = null;
  let ended: ConstructionHuntState["ended"] = null;
  let frozen = createBackOffState();
  /** Runs of a closing hunt that Frozen Frames ended. */
  let frozenClosing = 0;
  /** The hunt Runs that go on now, of the Queue and ad hoc. */
  let runs = 0;
  /** What else moves Cogs now: jobs of Construction Auto, and one-use modes. */
  let others = 0;
  /** The hunts that a later start took the place of. */
  const replaced = new Set<string>();

  const tell = (): void => {
    if (sessionId !== null) {
      publish({
        sessionId,
        running,
        nextAt,
        rounds: counts.rounds,
        withoutGain: counts.withoutGain,
        startedAt: counts.startedAt,
        closing: counts.closing?.reason ?? null,
        ended,
      });
    }
  };

  return {
    /** Marks that a hunt Run goes on, until what it returns is called. */
    enter: (): (() => void) => {
      runs++;
      return () => {
        runs--;
      };
    },
    /** Whether Construction Auto has to leave trash, board and collecting. An
     *  ad-hoc Run is in no Queue, and can go on beside a Run of the Queue. */
    isOn: (queue: Parameters<typeof isHuntQueued>[0]): boolean =>
      runs > 0 || isHuntQueued(queue),
    /** Does work that trashes, lays or collects Cogs for another than the hunt.
     *  No hunt Run begins until it ended, however it ends. */
    whileCogsMove: async <T>(work: () => Promise<T>): Promise<T> => {
      others++;
      try {
        return await work();
      } finally {
        others--;
      }
    },
    doCogsMove: (): boolean => others > 0,
    /** A Run begins. False when a later start has taken this hunt's place. */
    begin: (id: string, now: number): boolean => {
      if (replaced.has(id)) {
        return false;
      }
      if (id !== sessionId) {
        if (sessionId !== null) {
          replaced.add(sessionId);
        }
        sessionId = id;
        counts = newHunt(now);
        frozen = createBackOffState();
        frozenClosing = 0;
      }
      // A Run can end in spite of the freeze that cut it off.
      ended = null;
      running = "look";
      nextAt = null;
      tell();
      return true;
    },
    counts: (): HuntCounts => counts,
    count: (change: Partial<HuntCounts>): void => {
      counts = { ...counts, ...change };
      tell();
    },
    does: (job: ConstructionHuntState["running"]): void => {
      running = job;
      tell();
    },
    comesBack: (at: number): void => {
      running = null;
      nextAt = at;
      tell();
    },
    ends: (how: NonNullable<ConstructionHuntState["ended"]>): void => {
      running = null;
      nextAt = null;
      ended = how;
      tell();
    },
    /** A stop or a freeze cut the Run off. The counts stay, for a Queue item
     *  that starts over. */
    stops: (): void => {
      running = null;
      nextAt = null;
      tell();
    },

    // ── Frozen Frames ──────────────────────────────────────────────────────
    frozenMinutes: (): number => {
      frozenClosing += Number(counts.closing !== null);
      return backOffWait(frozen, FROZEN_WAIT);
    },
    frozenClosing: (): number => frozenClosing,
    isThawed: (): void => {
      frozen.waitMinutes = null;
    },
  };
};

export type HuntMemory = ReturnType<typeof createHuntMemory>;
