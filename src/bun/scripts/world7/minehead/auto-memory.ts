// What Minehead Auto keeps between its Runs while the app runs (#572): how long
// it waits after a Run that went wrong, how old the Save is, and what the page
// shows of it. What outlives the app is in minehead-memory.ts.

import {
  FAILED_WAIT,
  FROZEN_WAIT,
  type NextRun,
} from "../../../../shared/minehead/due";
import type { MineheadAutoState } from "../../../../types/scripts";
import {
  type BackOffState,
  backOffWait,
  createBackOffState,
} from "../../_shared/back-off";
import { createSaveAge } from "../../_shared/save-age";

export const createMineheadAutoMemory = (
  publish: (state: MineheadAutoState) => void = () => {}
) => {
  let state: MineheadAutoState | null = null;
  let failed: BackOffState = createBackOffState();
  let frozen: BackOffState = createBackOffState();
  const set = (change: Partial<MineheadAutoState>): void => {
    if (state !== null) {
      state = { ...state, ...change };
      publish(state);
    }
  };
  const forgetWaits = (): void => {
    failed = createBackOffState();
    frozen = createBackOffState();
  };

  return {
    /** A Run begins. Started again by the player, it forgets what failed. */
    begin: (sessionId: string): void => {
      if (state?.sessionId !== sessionId) {
        forgetWaits();
        state = {
          sessionId,
          running: null,
          game: 0,
          nextLook: null,
          said: null,
          failure: null,
        };
      }
      set({ running: "look", game: 0, nextLook: null });
    },
    state: (): MineheadAutoState | null => state,
    does: (running: MineheadAutoState["running"]): void => set({ running }),
    /** @param game - The Run's Minehead games, this one included. */
    plays: (game: number): void => set({ running: "play", game }),
    /** When the app first had the game data of a Save; 0 for one from before
     *  its start. */
    builtAt: createSaveAge(),
    /** After a Game restart. */
    forgetGame: forgetWaits,
    /** Minutes to wait after a Run that failed, doubling while they do. */
    waitAfter: (end: "failed" | "frozen"): number => {
      if (end === "frozen") {
        return backOffWait(frozen, FROZEN_WAIT);
      }
      frozen.waitMinutes = null;
      return backOffWait(failed, FAILED_WAIT);
    },
    wentWell: forgetWaits,
    /** @param nextLook - null when the Run was stopped. */
    ends: (
      nextLook: NextRun | null,
      said: string | null,
      failure: string | null
    ): void => set({ running: null, game: 0, nextLook, said, failure }),
  } as const;
};

export type MineheadAutoMemory = ReturnType<typeof createMineheadAutoMemory>;
