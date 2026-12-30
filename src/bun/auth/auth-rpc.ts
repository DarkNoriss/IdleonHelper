import { errorMessage } from "../../shared/error-message";
import type {
  RestoreResult,
  SignInResult,
  SignOutResult,
} from "../../shared/rpc-schema";
import { getViewRpc } from "../main-window";
import { logger } from "../utils/index";
import { appSignInFile } from "./app-sign-in-file";
import { appSignOutMark } from "./app-sign-out-mark";
import {
  DeviceFlowError,
  pollForToken,
  refreshIdToken,
  requestDeviceCode,
} from "./google-device-flow";
import {
  GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET,
} from "./oauth-config";
import { codeOf } from "./sign-in-file";

let inflight: AbortController | null = null;
/** Goes up with each sign-out: an answer from before one signs nobody in. */
let signOutCount = 0;

let lastFileWork: Promise<unknown> = Promise.resolve();
/** Writes and removes of the shared sign-in go one after the other: a sign-out
 *  removes what a sign-in under way still wrote. */
const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
  const work = lastFileWork.then(act);
  lastFileWork = work.catch(() => {});
  return work;
};

/** Never the message of such an error: it holds the path, and so the user's name. */
const codeForLog = (err: unknown): string => String(codeOf(err) ?? "no code");

const throwIfCancelled = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw new DeviceFlowError("aborted", "sign-in cancelled");
  }
};

/** Ends a sign-out that could not remove the file before. `held`: it still
 *  cannot. `none`: there is none, or another build has signed in anew since. */
const endPendingSignOut = async (): Promise<"none" | "done" | "held"> => {
  const pending = await appSignOutMark.read();
  if (pending === null) {
    return "none";
  }
  const changedAt = await appSignInFile.changedAt();
  const isNewer =
    changedAt !== null &&
    pending.changedAt !== null &&
    changedAt !== pending.changedAt;
  if (!isNewer) {
    try {
      await appSignInFile.remove();
    } catch {
      return "held";
    }
    logger.log("the shared sign-in is gone, as signed out before");
  }
  await appSignOutMark.clear();
  return isNewer ? "none" : "done";
};

const REMOVE_EVERY_MS = 1000;
const REMOVE_FOR_MS = 120_000;
let removeUntil = 0;
let isRemoving = false;

/** After that the next start of this build goes on. */
const goOnRemoving = async (): Promise<void> => {
  removeUntil = Date.now() + REMOVE_FOR_MS;
  if (isRemoving) {
    return;
  }
  isRemoving = true;
  try {
    do {
      // Never what keeps the app from closing.
      await new Promise((resolve) => {
        setTimeout(resolve, REMOVE_EVERY_MS).unref();
      });
      if ((await inTurn(endPendingSignOut)) !== "held") {
        return;
      }
    } while (Date.now() < removeUntil);
    logger.warn("the shared sign-in is still held: the next start goes on");
  } finally {
    isRemoving = false;
  }
};

/** Keeps the sign-in for every build (ADR 0122); false when it could not. */
const keepForAll = async (
  refreshToken: string | undefined,
  signal: AbortSignal
): Promise<boolean> => {
  try {
    if (!refreshToken) {
      throw new DeviceFlowError("no_refresh_token", "none in google's reply");
    }
    await endPendingSignOut();
    const takeBack = await appSignInFile.keep(refreshToken, signal);
    if (signal.aborted) {
      await takeBack().catch((err) => {
        logger.warn("a cancelled sign-in stays for others", codeForLog(err));
      });
    } else {
      await appSignOutMark.clear();
    }
    return true;
  } catch (err) {
    if (!signal.aborted) {
      logger.warn("sign-in not kept for the other builds", codeForLog(err));
      // What is there is of the sign-in before, maybe of another account.
      await appSignInFile.blank().catch(() => {});
    }
    return false;
  }
};

/** Runs the Google device flow; resolves once the user consents or it fails. */
export const signIn = async (): Promise<SignInResult> => {
  if (inflight) {
    logger.warn("authSignIn called while another flow is in progress");
    inflight.abort();
  }
  const controller = new AbortController();
  inflight = controller;
  const signal = controller.signal;

  try {
    const dc = await requestDeviceCode(GOOGLE_OAUTH_CLIENT_ID, signal);
    throwIfCancelled(signal);
    getViewRpc()?.send.authAwaitingConsent({
      userCode: dc.user_code,
      verificationUrl: dc.verification_url,
      expiresAt: Date.now() + dc.expires_in * 1000,
    });
    const token = await pollForToken({
      clientId: GOOGLE_OAUTH_CLIENT_ID,
      clientSecret: GOOGLE_OAUTH_CLIENT_SECRET,
      deviceCode: dc.device_code,
      intervalSec: dc.interval,
      expiresInSec: dc.expires_in,
      signal,
    });
    throwIfCancelled(signal);
    const kept = await inTurn(() => keepForAll(token.refresh_token, signal));
    throwIfCancelled(signal);
    logger.log("authSignIn success");
    return { ok: true as const, idToken: token.id_token, kept };
  } catch (err) {
    const code = err instanceof DeviceFlowError ? err.code : "unknown";
    const message = errorMessage(err, "sign-in failed");
    logger.error("authSignIn failed", code, message);
    return { ok: false as const, code, message };
  } finally {
    // A newer signIn may have replaced this flow; leave its controller alone.
    if (inflight === controller) {
      inflight = null;
    }
  }
};

export const cancelSignIn = (): { ok: true } => {
  if (inflight) {
    inflight.abort();
    inflight = null;
  }
  return { ok: true as const };
};

const RESTORE_TRIES = 3;

/** Signs in from what any build kept, with no consent step. */
export const restoreSignIn = async (): Promise<RestoreResult> => {
  const signOutsBefore = signOutCount;
  const pending = await inTurn(endPendingSignOut);
  if (pending !== "none") {
    if (pending === "held") {
      void goOnRemoving();
    }
    return { state: "signed-out" };
  }
  await appSignInFile.removeLeftBehind();
  let revoked: string | null = null;
  // Again only after a revoked token: another build can have put a new one there.
  for (let tried = 1; ; tried++) {
    const kept = await appSignInFile.read();
    if (kept.state === "none") {
      return { state: "signed-out" };
    }
    if (kept.state === "never") {
      return { state: "never-shared" };
    }
    // A revoked token stays in the file: the next build to start would take a
    // file that is gone for a sign-out.
    if (
      kept.state === "lost" ||
      (kept.state === "kept" && kept.refreshToken === revoked)
    ) {
      logger.warn("the shared sign-in is lost: it takes a new sign-in");
      return { state: "lost" };
    }
    if (kept.state === "unknown") {
      logger.warn("the shared sign-in could not be read");
      return { state: "unknown", message: "could not read the kept sign-in" };
    }
    const { refreshToken } = kept;
    try {
      const idToken = await refreshIdToken({
        clientId: GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: GOOGLE_OAUTH_CLIENT_SECRET,
        refreshToken,
      });
      if (signOutCount !== signOutsBefore) {
        return { state: "signed-out" };
      }
      logger.log("signed in from the shared sign-in");
      return { state: "signed-in", idToken };
    } catch (err) {
      const code = err instanceof DeviceFlowError ? err.code : "unknown";
      logger.warn("the shared sign-in was not taken", code);
      if (code === "invalid_grant" && tried < RESTORE_TRIES) {
        revoked = refreshToken;
        continue;
      }
      return { state: "unknown", message: errorMessage(err, "sign-in failed") };
    }
  }
};

/** Signs out every build: none finds a sign-in at its next start. */
export const signOut = async (): Promise<SignOutResult> => {
  signOutCount++;
  cancelSignIn();
  return await inTurn(async () => {
    try {
      await appSignInFile.remove();
      await appSignOutMark.clear();
      logger.log("authSignOut: the shared sign-in is gone");
      return { ok: true };
    } catch (err) {
      logger.error("authSignOut failed", codeForLog(err));
    }
    await appSignOutMark
      .write({ changedAt: await appSignInFile.changedAt() })
      .catch((err) => {
        logger.warn("the next start will not know of it", codeForLog(err));
      });
    void goOnRemoving();
    return {
      ok: false,
      message:
        "signed out here, but the sign-in the other builds use could not be removed yet - the app keeps trying, and tries again at its next start",
    };
  });
};
