import {
  type FreezeNotice,
  type FreezeState,
  MAX_NOTICES,
} from "../../shared/freeze";

export type FreezeBoard = ReturnType<typeof createFreezeBoard>;

/** Holds what the app tells the player about a frozen game (#480) and
 *  publishes every change; memory only. */
export const createFreezeBoard = (publish: (state: FreezeState) => void) => {
  let state: FreezeState = { notices: [] };

  const set = (patch: Partial<FreezeState>): void => {
    state = { ...state, ...patch };
    publish(state);
  };

  return {
    get: (): FreezeState => state,

    /** Adds a notice; the oldest beyond `MAX_NOTICES` goes. */
    addNotice: (notice: Omit<FreezeNotice, "id">): void =>
      set({
        notices: [
          { ...notice, id: crypto.randomUUID() },
          ...state.notices,
        ].slice(0, MAX_NOTICES),
      }),

    /** The player closed it. */
    closeNotice: (id: string): void =>
      set({ notices: state.notices.filter((n) => n.id !== id) }),
  } as const;
};
