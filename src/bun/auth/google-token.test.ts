import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { logMessage } from "../utils/logger";

const logged: string[] = [];
const log = (...args: unknown[]) => logged.push(logMessage(args));
mock.module("../utils/index", () => ({
  logger: { log, warn: log, error: log },
}));
const { pollForToken, refreshIdToken, requestDeviceCode } =
  await import("./google-device-flow");

const ownFetch = globalThis.fetch;
let asked: { url: string; body: string }[] = [];
let answer: (signal?: AbortSignal | null) => Promise<Response>;

beforeEach(() => {
  logged.length = 0;
  asked = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    asked.push({ url, body: String(init.body) });
    return answer(init.signal);
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = ownFetch;
});

const refresh = () =>
  refreshIdToken({
    clientId: "client",
    clientSecret: "client-secret",
    refreshToken: "refresh-1",
  });

describe("refreshIdToken", () => {
  it("gets a fresh ID token, with the refresh token in the body only", async () => {
    answer = async () => Response.json({ id_token: "id-1" });
    expect(await refresh()).toBe("id-1");
    expect(asked[0]?.url).not.toContain("refresh-1");
    expect(new URLSearchParams(asked[0]?.body).get("refresh_token")).toBe(
      "refresh-1"
    );
  });

  it("says invalid_grant for a revoked token", async () => {
    answer = async () =>
      Response.json({ error: "invalid_grant" }, { status: 400 });
    await expect(refresh()).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("does not call an error page of the server a revoked token", async () => {
    answer = async () => new Response("<html>", { status: 502 });
    await expect(refresh()).rejects.toMatchObject({ code: "network" });
  });

  it("names a reply with no ID token, and logs no token of it", async () => {
    answer = async () => Response.json({ access_token: "access-1" });
    await expect(refresh()).rejects.toMatchObject({ code: "no_id_token" });
    expect(JSON.stringify(logged)).not.toContain("access-1");
  });
});

describe("requestDeviceCode", () => {
  /** A dead connection: only the signal ends it. */
  const hangs = (signal?: AbortSignal | null) =>
    new Promise<Response>((_, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason));
    });

  it("ends with the sign-in", async () => {
    answer = hangs;
    const cancel = new AbortController();
    const asking = requestDeviceCode("client", cancel.signal);
    cancel.abort();
    await expect(asking).rejects.toMatchObject({ code: "aborted" });
  });

  it("does not wait on a dead connection for ever", async () => {
    const ownTimeout = AbortSignal.timeout;
    AbortSignal.timeout = () => ownTimeout.call(AbortSignal, 1);
    try {
      answer = hangs;
      await expect(
        requestDeviceCode("client", new AbortController().signal)
      ).rejects.toMatchObject({ code: "network" });
    } finally {
      AbortSignal.timeout = ownTimeout;
    }
  });
});

describe("pollForToken", () => {
  it("logs no token of a reply it cannot use", async () => {
    answer = async () =>
      Response.json({ access_token: "access-1", refresh_token: "refresh-1" });
    await expect(
      pollForToken({
        clientId: "client",
        clientSecret: "client-secret",
        deviceCode: "device",
        intervalSec: 0,
        expiresInSec: 60,
        signal: new AbortController().signal,
      })
    ).rejects.toThrow();
    expect(JSON.stringify(logged)).not.toMatch(/access-1|refresh-1/);
  });
});
