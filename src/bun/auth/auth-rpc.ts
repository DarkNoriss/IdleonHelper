import { errorMessage } from "../../shared/error-message";
import type {
  RestoreResult,
  SignInResult,
  SignOutResult,
} from "../../shared/rpc-schema";
import { getViewRpc } from "../main-window";
import { logger } from "../utils/index";
import { appSignInFile } from "./app-sign-in-file";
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

/** The last write of the shared sign-in, done or not: a sign-out waits for it. */
let keeping: Promise<unknown> = Promise.resolve();

/** Never the message of such an error: it holds the path, and so the user's name. */
const codeForLog = (err: unknown): string => String(codeOf(err) ?? "no code");

const throwIfCancelled = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw new DeviceFlowError("aborted", "sign-in cancelled");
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
    await appSignInFile.keep(refreshToken, signal);
    if (signal.aborted) {
      // Too late to leave the file as it was.
      await appSignInFile.blank(refreshToken).catch((err) => {
        logger.warn("a cancelled sign-in stays for others", codeForLog(err));
      });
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
    const dc = await requestDeviceCode(GOOGLE_OAUTH_CLIENT_ID);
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
    const write = keepForAll(token.refresh_token, signal);
    keeping = write;
    const kept = await write;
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
  await appSignInFile.removeLeftBehind();
  let revoked: string | null = null;
  // Again only after a revoked token: another build can have put a new one there.
  for (let tried = 1; ; tried++) {
    const kept = await appSignInFile.read();
    if (kept.state === "none") {
      return { state: "signed-out" };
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
  // Last, so that nothing is written after it.
  await keeping;
  try {
    await appSignInFile.remove();
    logger.log("authSignOut: the shared sign-in is gone");
    return { ok: true };
  } catch (err) {
    logger.error("authSignOut failed", codeForLog(err));
    return {
      ok: false,
      message: "the kept sign-in could not be removed - sign out again",
    };
  }
};
