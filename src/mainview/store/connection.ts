import { create } from "zustand";

export type ConnectionStatus =
  | "idle"
  /** Signed out, and asking for the sign-in all builds share (ADR 0122). */
  | "restoring"
  | "connecting"
  | "awaiting-consent"
  | "connected"
  | "reconnecting"
  | "error";

type ConnectionState = {
  status: ConnectionStatus;
  email: string | null;
  displayName: string | null;
  userCode: string | null;
  verificationUrl: string | null;
  expiresAt: number | null;
  lastUpdated: number | null;
  lastError: string | null;
  isStale: boolean;
  /** The server's Save is being stored in the place of a kept one: until
   *  `setStale` ends it, the Save and the mark in the stores may not belong together. */
  isSwappingSave: boolean;
  consecutiveErrors: number;

  setStatus: (s: ConnectionStatus) => void;
  setIdentity: (id: {
    email: string | null;
    displayName: string | null;
  }) => void;
  setConsent: (c: {
    userCode: string;
    verificationUrl: string;
    expiresAt: number;
  }) => void;
  clearConsent: () => void;
  setLastUpdated: (ms: number | null) => void;
  setStale: (s: boolean) => void;
  beginSaveSwap: () => void;
  setError: (msg: string | null) => void;
  bumpError: () => void;
  resetErrors: () => void;
  reset: () => void;
};

const initialState = {
  status: "idle" as ConnectionStatus,
  email: null,
  displayName: null,
  userCode: null,
  verificationUrl: null,
  expiresAt: null,
  lastUpdated: null,
  lastError: null,
  isStale: false,
  isSwappingSave: false,
  consecutiveErrors: 0,
};

export const useConnectionStore = create<ConnectionState>((set) => ({
  ...initialState,
  setStatus: (status) => set({ status }),
  setIdentity: ({ email, displayName }) => set({ email, displayName }),
  setConsent: ({ userCode, verificationUrl, expiresAt }) =>
    set({ userCode, verificationUrl, expiresAt, status: "awaiting-consent" }),
  clearConsent: () =>
    set({ userCode: null, verificationUrl: null, expiresAt: null }),
  setLastUpdated: (lastUpdated) => set({ lastUpdated }),
  setStale: (isStale) => set({ isStale, isSwappingSave: false }),
  beginSaveSwap: () => set({ isSwappingSave: true }),
  setError: (lastError) => set({ lastError }),
  bumpError: () => set((s) => ({ consecutiveErrors: s.consecutiveErrors + 1 })),
  resetErrors: () => set({ consecutiveErrors: 0 }),
  reset: () => set(initialState),
}));

/** Whether the Save in the raw-json store is one kept from before: the copy of
 *  the last app start, or Firestore's own while the server has not answered. It
 *  can be from before the daily reset. */
export const isSaveKept = ({
  isStale,
  lastUpdated,
}: Pick<ConnectionState, "isStale" | "lastUpdated">): boolean =>
  isStale || lastUpdated === null;

// ─── Selector hooks ──────────────────────────────────────────────
export const useIsSignedIn = () =>
  useConnectionStore((s) => s.status === "connected");

export const useDisabledReason = (): string | null =>
  useConnectionStore((s) =>
    s.status === "connected"
      ? null
      : "sign in with google to sync game data from firebase"
  );

export const useLastUpdatedMsAgo = (): number | null =>
  useConnectionStore((s) =>
    s.lastUpdated == null ? null : Date.now() - s.lastUpdated
  );
