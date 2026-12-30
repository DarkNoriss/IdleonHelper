// The sign-in all builds share, by the calls of the view: the real file in a
// folder of the test, with Google and DPAPI made up.
import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeSecretBox } from "./fake-secret-box";
import { createSignInFile } from "./sign-in-file";

class FakeDeviceFlowError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

const root = mkdtempSync(path.join(tmpdir(), "shared-sign-in-"));
const file = path.join(root, "sign-in.dat");
const signInFile = createSignInFile({ file, box: fakeSecretBox(1) });

let consents = 0;
let granted: { id_token: string; refresh_token?: string };
let onPoll: () => void = () => {};
let refresh: (refreshToken: string) => Promise<string>;
const logged: unknown[] = [];
const log = (...args: unknown[]) => logged.push(...args.map(String));

mock.module("./app-sign-in-file", () => ({ appSignInFile: signInFile }));
mock.module("./google-device-flow", () => ({
  DeviceFlowError: FakeDeviceFlowError,
  requestDeviceCode: async () => {
    consents++;
    return {
      device_code: "device",
      user_code: "USER-CODE",
      verification_url: "https://www.google.com/device",
      expires_in: 1800,
      interval: 5,
    };
  },
  pollForToken: async () => {
    onPoll();
    return granted;
  },
  refreshIdToken: ({ refreshToken }: { refreshToken: string }) =>
    refresh(refreshToken),
}));
mock.module("../utils/index", () => ({
  logger: { log, warn: log, error: log },
}));

const { cancelSignIn, restoreSignIn, signIn, signOut } =
  await import("./auth-rpc");

const revoked = () => new FakeDeviceFlowError("invalid_grant", "revoked");

beforeEach(() => {
  rmSync(file, { recursive: true, force: true });
  consents = 0;
  logged.length = 0;
  granted = { id_token: "id-1", refresh_token: "refresh-1" };
  onPoll = () => {};
  refresh = async (token) => `id of ${token}`;
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("a start of a build", () => {
  it("is signed in with no consent after a sign-in in another build", async () => {
    expect(await signIn()).toEqual({ ok: true, idToken: "id-1", kept: true });
    consents = 0;
    expect(await restoreSignIn()).toEqual({
      state: "signed-in",
      idToken: "id of refresh-1",
    });
    expect(consents).toBe(0);
  });

  it("is signed out with no file, and asks Google nothing", async () => {
    refresh = () => Promise.reject(new Error("not asked for here"));
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it("drops a token that Google revoked", async () => {
    await signInFile.keep("refresh-1");
    refresh = () => Promise.reject(revoked());
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
    expect(existsSync(file)).toBe(false);
  });

  it("goes on with the token another build put in a revoked one's place", async () => {
    await signInFile.keep("refresh-1");
    refresh = async (token) => {
      if (token === "refresh-1") {
        await signInFile.keep("refresh-2");
        throw revoked();
      }
      return `id of ${token}`;
    };
    expect(await restoreSignIn()).toMatchObject({ idToken: "id of refresh-2" });
  });

  it("is signed out when that one is revoked too", async () => {
    await signInFile.keep("refresh-1");
    refresh = async (token) => {
      if (token === "refresh-1") {
        await signInFile.keep("refresh-2");
      }
      throw revoked();
    };
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
    expect(existsSync(file)).toBe(false);
  });

  it("keeps the file when Google cannot be reached", async () => {
    await signInFile.keep("refresh-1");
    refresh = () => Promise.reject(new FakeDeviceFlowError("network", "away"));
    expect(await restoreSignIn()).toMatchObject({ state: "unknown" });
    expect(existsSync(file)).toBe(true);
  });

  it("is not signed in by an answer from before a sign-out", async () => {
    await signInFile.keep("refresh-1");
    refresh = async () => {
      await signOut();
      return "id-late";
    };
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });
});

describe("a sign-out", () => {
  it("removes the file, for every build", async () => {
    await signIn();
    expect(await signOut()).toEqual({ ok: true });
    expect(existsSync(file)).toBe(false);
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it("says when the file could not be removed", async () => {
    mkdirSync(path.join(file, "in-the-way"), { recursive: true });
    expect(await signOut()).toMatchObject({ ok: false });
  });
});

describe("a sign-in", () => {
  it("stands for this build when nothing could be kept", async () => {
    // One without a refresh token must not leave the last account's behind.
    await signInFile.keep("refresh-of-another-account");
    granted = { id_token: "id-1" };
    expect(await signIn()).toEqual({ ok: true, idToken: "id-1", kept: false });
    expect(existsSync(file)).toBe(false);
  });

  it("keeps nothing when it was cancelled as Google answered", async () => {
    onPoll = () => cancelSignIn();
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(existsSync(file)).toBe(false);
  });

  it("logs no token, on any way", async () => {
    await signIn();
    await restoreSignIn();
    refresh = () => Promise.reject(revoked());
    await restoreSignIn();
    await signOut();
    expect(logged.join("\n")).not.toMatch(/refresh-1|id-1|id of/);
  });
});
