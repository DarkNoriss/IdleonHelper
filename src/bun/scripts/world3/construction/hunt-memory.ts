// What the Cog hunt keeps between its Runs while the app runs (#668): its
// counts, and whether one is on. After a restart of the app it starts anew.

import { FROZEN_WAIT } from "../../../../shared/construction/due";
import {
  type HuntCounts,
  isHuntLapsed,
  newHunt,
} from "../../../../shared/construction/hunt";
import type { ConstructionHuntState } from "../../../../types/scripts";
import { backOffWait, createBackOffState } from "../../_shared/back-off";

export const createHuntMemory = (
  publish: (state: ConstructionHuntState) => void = () => {}
) => {
  let sessionId: string | null = null;
  let counts = newHunt(0);
  let running: ConstructionHuntState["running"] = null;
  let nextAt: number | null = null;
  let ended: ConstructionHuntState["ended"] = null;
  /** A stop, or a freeze: on again with its next Run. */
  let isStopped = true;
  let frozen = createBackOffState();
  /** Runs of a closing hunt that Frozen Frames ended. */
  let frozenClosing = 0;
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
      isStopped = false;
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
      isStopped = true;
      tell();
    },
    /** Whether one is on, from its first Run until it ended. */
    isOn: (now: number): boolean =>
      sessionId !== null &&
      ended === null &&
      !isStopped &&
      !isHuntLapsed(counts, now),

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
