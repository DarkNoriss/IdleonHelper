import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signOut,
  type Unsubscribe,
} from "firebase/auth";
import { useEffect } from "react";
import { auth } from "@/firebase/client";
import {
  refreshCloudsave as refreshCloudsaveDoc,
  subscribeToCloudsave,
} from "@/firebase/cloudsave-subscription";
import { onMessage, rpc } from "@/lib/rpc";
import { startSavePush } from "@/lib/save-push";
import { errorMessage } from "@/shared/error-message";
import { useConnectionStore } from "@/store/connection";
import { useRawJsonStore } from "@/store/raw-json";

type AuthProviderProps = { children: React.ReactNode };

/** Follows who is signed in, and that account's Saves; returns what ends it. */
export const followUser = (): (() => void) => {
  let unsubscribeSnapshot: Unsubscribe | null = null;

  const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
    const conn = useConnectionStore.getState();
    unsubscribeSnapshot?.();
    unsubscribeSnapshot = null;

    if (user) {
      conn.setIdentity({
        email: user.email,
        displayName: user.displayName ?? user.email?.split("@")[0] ?? "user",
      });
      // The shared account can come while the player consents: the dialog stays.
      if (conn.status !== "awaiting-consent") {
        conn.setStatus("connected");
        conn.clearConsent();
      }
      conn.resetErrors();
      unsubscribeSnapshot = subscribeToCloudsave(user.uid);
    } else {
      conn.setIdentity({ email: null, displayName: null });
      conn.setStatus("idle");
      conn.setLastUpdated(null);
      conn.setStale(false);
    }
  });

  return () => {
    unsubscribeAuth();
    unsubscribeSnapshot?.();
  };
};

export const AuthProvider = ({ children }: AuthProviderProps) => {
  // Wire onAuthStateChanged -> connection store + cloudsave subscription, then
  // ask for the sign-in all builds share.
  useEffect(() => {
    const stopFollowing = followUser();
    restoreSharedSignIn().catch(() => {
      // errors surface via the connection store
    });
    return stopFollowing;
  }, []);

  // Push each new Save to the main process's Save holder (ADR 0007).
  useEffect(() => startSavePush((save) => rpc.send.saveChanged(save)), []);

  // Listen for "awaiting-consent" pings from main during sign-in.
  useEffect(() => {
    return onMessage(
      "authAwaitingConsent",
      ({ userCode, verificationUrl, expiresAt }) => {
        isAskingForCode = false;
        useConnectionStore
          .getState()
          .setConsent({ userCode, verificationUrl, expiresAt });
      }
    );
  }, []);

  return <>{children}</>;
};

// ─── The sign-in all builds share (ADR 0122) ─────────────────────

/** Set in this window's storage, next to Firebase's own sign-in, when that one
 *  is the shared one: it then ends with it. */
const SHARED_MARK = "sign-in-is-shared";

const markShared = (isShared: boolean): void => {
  try {
    if (isShared) {
      window.localStorage.setItem(SHARED_MARK, "1");
    } else {
      window.localStorage.removeItem(SHARED_MARK);
    }
  } catch {
    // A full disk: this window then keeps its sign-in after a sign-out elsewhere.
  }
};

/** Goes up with each sign-out: a sign-in from before one is undone. */
let signOutCount = 0;
/** Goes up with each press of the sign-in or the sign-out button: what was
 *  asked for before then no longer counts. */
let pressCount = 0;
/** The press whose consent was asked for last: an open dialog is of that one. */
let consentPress = 0;
/** A signed-out window asked for consent, and has no code to show yet. */
let isAskingForCode = false;

let lastExchange: Promise<unknown> = Promise.resolve();
/** Signs in to Firebase, one after the other: of two at once the slower would
 *  stay, not the newer. False when a press or a sign-out came between. */
const signInToFirebase = (
  idToken: string,
  isShared: boolean,
  press: number
): Promise<boolean> => {
  const exchange = lastExchange.then(async () => {
    if (press !== pressCount) {
      return false;
    }
    const signOutsBefore = signOutCount;
    const uidBefore = auth.currentUser?.uid;
    const { user } = await signInWithCredential(
      auth,
      GoogleAuthProvider.credential(idToken)
    );
    if (signOutCount !== signOutsBefore) {
      await signOut(auth);
      return false;
    }
    markShared(isShared);
    if (uidBefore !== undefined && uidBefore !== user.uid) {
      // The Save of the account before.
      useRawJsonStore.getState().clearRawJson();
    }
    return true;
  });
  lastExchange = exchange.catch(() => {});
  return exchange;
};

const signOutHere = async (): Promise<void> => {
  signOutCount++;
  await signOut(auth);
  // Not before: a window closed between the two would stay signed in for good.
  markShared(false);
  // Also clear the locally cached raw-json so stale data doesn't linger.
  useRawJsonStore.getState().clearRawJson();
};

/** Three tries of the main process at Google, 15 s each, and some to spare. */
const RESTORE_TIMEOUT_MS = 60_000;

/** Signs this window in as the shared sign-in says, or out. Gives why it could
 *  not tell, or null. */
const followSharedSignIn = async (): Promise<string | null> => {
  const pressesBefore = pressCount;
  try {
    const result = await rpc.request.authRestore(undefined, {
      maxRequestTime: RESTORE_TIMEOUT_MS,
    });
    if (pressCount !== pressesBefore) {
      return null;
    }
    if (result.state === "unknown") {
      return result.message;
    }
    if (result.state === "lost" || result.state === "never-shared") {
      // Nobody signed out: a sign-in of this window's own stays.
      return null;
    }
    if (result.state === "signed-out") {
      if (window.localStorage.getItem(SHARED_MARK) !== null) {
        await signOutHere();
      }
      return null;
    }
    if (
      (await signInToFirebase(result.idToken, true, pressesBefore)) &&
      isAskingForCode
    ) {
      // The player pressed meanwhile, and needs to consent to nothing now.
      isAskingForCode = false;
      await rpc.request.authCancel();
    }
    return null;
  } catch (err) {
    return errorMessage(err, "sign-in failed");
  }
};

/** At the start of a window: the player is asked only when no build has a
 *  sign-in to share. */
export const restoreSharedSignIn = async (): Promise<void> => {
  // Until then nobody knows whether Firebase kept a sign-in in this window.
  await auth.authStateReady();
  const conn = useConnectionStore.getState();
  const pressesBefore = pressCount;
  if (!auth.currentUser) {
    conn.setStatus("restoring");
  }
  const problem = await followSharedSignIn();
  if (!auth.currentUser && pressCount === pressesBefore) {
    conn.setError(problem);
    conn.setStatus(problem === null ? "idle" : "error");
  }
};

// ─── Imperative actions exposed to UI ─────────────────────────────
/** Closes what the consent of this press left open, not that of a newer one. */
const leaveConsent = (press: number): void => {
  if (consentPress !== press) {
    return;
  }
  const conn = useConnectionStore.getState();
  conn.clearConsent();
  if (conn.status === "awaiting-consent") {
    conn.setStatus(auth.currentUser ? "connected" : "idle");
  }
};

export const signInWithGoogle = async (): Promise<void> => {
  const conn = useConnectionStore.getState();
  const isRestoring = conn.status === "restoring";
  const press = ++pressCount;
  const wasSignedOut = !auth.currentUser;
  conn.setError(null);
  // A press while the shared one is asked for does not wait for it.
  if (wasSignedOut && !isRestoring) {
    conn.setStatus("restoring");
    // Another build can have signed in since this one started.
    await followSharedSignIn();
    if (auth.currentUser || press !== pressCount) {
      return;
    }
  }
  conn.setStatus("connecting");
  consentPress = press;
  isAskingForCode = wasSignedOut;
  // The device flow waits for the user's consent, however long it takes.
  const result = await rpc.request.authSignIn(undefined, {
    maxRequestTime: Infinity,
  });
  if (consentPress === press) {
    isAskingForCode = false;
  }
  if (press !== pressCount) {
    // The player signed out meanwhile, or pressed again.
    leaveConsent(press);
    return;
  }
  if (!result.ok && wasSignedOut && auth.currentUser) {
    // The shared one came through after all.
    conn.setStatus("connected");
    conn.clearConsent();
    return;
  }
  if (!result.ok) {
    conn.setStatus(result.code === "access_denied" ? "idle" : "error");
    conn.setError(result.message);
    conn.clearConsent();
    return;
  }
  try {
    await signInToFirebase(result.idToken, result.kept, press);
  } catch (err) {
    if (press === pressCount) {
      conn.setStatus("error");
      conn.setError(errorMessage(err, "sign-in failed"));
    }
  } finally {
    leaveConsent(press);
  }
};

/** Signs out this window now, and every other build at its next start. */
export const signOutFromGoogle = async (): Promise<void> => {
  signOutCount++;
  pressCount++;
  let problem: string | null = null;
  try {
    const result = await rpc.request.authSignOut();
    problem = result.ok ? null : result.message;
  } catch {
    problem =
      "signed out here, but the app did not say whether the other builds are too";
  }
  await signOutHere();
  useConnectionStore.getState().setError(problem);
};

export const reopenConsentUrl = (): void => {
  const url = useConnectionStore.getState().verificationUrl;
  if (url) {
    window.open(url, "_blank");
  }
};

export const cancelSignIn = async (): Promise<void> => {
  await rpc.request.authCancel();
  const conn = useConnectionStore.getState();
  conn.setStatus(auth.currentUser ? "connected" : "idle");
  conn.clearConsent();
};

export const refreshCloudsave = async (): Promise<void> => {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return;
  }
  await refreshCloudsaveDoc(uid);
};
