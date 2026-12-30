import { logger } from "../utils/index";

const DEVICE_CODE_URL = "https://oauth2.googleapis.com/device/code";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPES = "email profile";

export type DeviceCodeResponse = {
  device_code: string;
  user_code: string;
  verification_url: string;
  verification_url_complete?: string;
  expires_in: number;
  interval: number;
};

export type TokenResponse = {
  id_token: string;
  access_token: string;
  expires_in: number;
  refresh_token?: string;
};

export class DeviceFlowError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "DeviceFlowError";
    this.code = code;
  }
}

/** So that nothing waits for ever on a dead connection. */
const REQUEST_TIMEOUT_MS = 15_000;

export const requestDeviceCode = async (
  clientId: string,
  signal: AbortSignal
): Promise<DeviceCodeResponse> => {
  try {
    const res = await fetch(DEVICE_CODE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, scope: SCOPES }),
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ]),
    });
    if (!res.ok) {
      const body = await res.text();
      logger.error("device-code request failed", res.status, body);
      throw new DeviceFlowError(
        "network",
        `device code request failed (${res.status})`
      );
    }
    return (await res.json()) as DeviceCodeResponse;
  } catch (err) {
    if (signal.aborted) {
      throw new DeviceFlowError("aborted", "sign-in cancelled");
    }
    throw err instanceof DeviceFlowError
      ? err
      : new DeviceFlowError("network", "could not reach google");
  }
};

type PollOptions = {
  clientId: string;
  clientSecret: string;
  deviceCode: string;
  intervalSec: number;
  expiresInSec: number;
  signal: AbortSignal;
};

export const pollForToken = async ({
  clientId,
  clientSecret,
  deviceCode,
  intervalSec,
  expiresInSec,
  signal,
}: PollOptions): Promise<TokenResponse> => {
  const deadline = Date.now() + expiresInSec * 1000;
  let interval = intervalSec;
  while (Date.now() < deadline) {
    if (signal.aborted) {
      throw new DeviceFlowError("aborted", "sign-in cancelled");
    }
    await sleep(interval * 1000, signal);

    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    });
    const body = (await res.json()) as Record<string, unknown>;

    if (res.ok && typeof body.id_token === "string") {
      return body as unknown as TokenResponse;
    }
    const err = typeof body.error === "string" ? body.error : "unknown";
    if (err === "authorization_pending") {
      continue;
    }
    if (err === "slow_down") {
      interval += 5;
      continue;
    }
    if (err === "access_denied") {
      throw new DeviceFlowError("access_denied", "sign-in cancelled");
    }
    if (err === "expired_token") {
      throw new DeviceFlowError(
        "expired_token",
        "sign-in timed out - try again"
      );
    }
    // Never the body: it can hold tokens.
    logger.error("device-code poll error", err);
    throw new DeviceFlowError(err, `sign-in failed: ${err}`);
  }
  throw new DeviceFlowError("expired_token", "sign-in timed out - try again");
};

/**
 * A fresh ID token for a sign-in kept from before, with no consent step.
 * Throws `invalid_grant` when Google no longer takes the refresh token.
 */
export const refreshIdToken = async ({
  clientId,
  clientSecret,
  refreshToken,
}: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<string> => {
  let body: Record<string, unknown>;
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new DeviceFlowError("network", "could not reach google");
  }
  if (typeof body.id_token === "string") {
    return body.id_token;
  }
  const code = typeof body.error === "string" ? body.error : "no_id_token";
  throw new DeviceFlowError(code, `sign-in failed: ${code}`);
};

const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DeviceFlowError("aborted", "sign-in cancelled"));
      },
      { once: true }
    );
  });
