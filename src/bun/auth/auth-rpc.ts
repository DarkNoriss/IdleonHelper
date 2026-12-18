import { errorMessage } from "../../shared/error-message";
import type { SignInResult } from "../../shared/rpc-schema";
import { getViewRpc } from "../main-window";
import { logger } from "../utils/index";
import {
  DeviceFlowError,
  pollForToken,
  requestDeviceCode,
} from "./google-device-flow";
import {
  GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET,
} from "./oauth-config";

let inflight: AbortController | null = null;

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
    logger.log("authSignIn success");
    return { ok: true as const, idToken: token.id_token };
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
