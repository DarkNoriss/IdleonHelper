import {
  type FreezeActivity,
  type FreezeNotice,
  type FreezeState,
  MAX_NOTICES,
  type NewFreezeNotice,
} from "../../shared/freeze";

export type FreezeBoard = ReturnType<typeof createFreezeBoard>;

/** Holds what the app tells the player about a frozen game (#480) and
 *  publishes every change; memory only. */
export const createFreezeBoard = (publish: (state: FreezeState) => void) => {
  let state: FreezeState = {
    activity: null,
    isRestartOn: false,
    notices: [],
  };

  const set = (patch: Partial<FreezeState>): void => {
    state = { ...state, ...patch };
    publish(state);
  };

  return {
    get: (): FreezeState => state,

    /** What the app is doing about it now; null when all is well. */
    setActivity: (activity: FreezeActivity | null): void => set({ activity }),

    /** Whether "restart a frozen game" is on. */
    setRestartOn: (isRestartOn: boolean): void => set({ isRestartOn }),

    /**
     * Adds a notice; the oldest beyond `MAX_NOTICES` goes. One about a Game
     * restart replaces the last such one, so a bad night is one line (#480).
     */
    addNotice: (notice: NewFreezeNotice): void => {
      const kept: readonly FreezeNotice[] =
        notice.kind === "ended"
          ? state.notices
          : state.notices.filter((n) => n.kind === "ended");
      set({
        notices: [{ ...notice, id: crypto.randomUUID() }, ...kept].slice(
          0,
          MAX_NOTICES
        ),
      });
    },

    /** The player closed it. */
    closeNotice: (id: string): void =>
      set({ notices: state.notices.filter((n) => n.id !== id) }),
  } as const;
};
