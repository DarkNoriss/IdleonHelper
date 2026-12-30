import { describe, expect, it, mock } from "bun:test";

// The Google endpoints are the boundary: the device code comes back at once and
// polling waits until its signal aborts, recording each flow's signal.
const pollSignals: AbortSignal[] = [];

class FakeDeviceFlowError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

mock.module("./google-device-flow", () => ({
  DeviceFlowError: FakeDeviceFlowError,
  requestDeviceCode: async () => ({
    device_code: "device",
    user_code: "USER-CODE",
    verification_url: "https://www.google.com/device",
    expires_in: 1800,
    interval: 5,
  }),
  refreshIdToken: async () => "id",
  pollForToken: ({ signal }: { signal: AbortSignal }) => {
    pollSignals.push(signal);
    return new Promise((_, reject) => {
      signal.addEventListener("abort", () =>
        reject(new FakeDeviceFlowError("aborted", "sign-in cancelled"))
      );
    });
  },
}));

// Never the real one of this PC.
mock.module("./app-sign-in-file", () => ({ appSignInFile: {} }));
mock.module("./app-sign-out-mark", () => ({ appSignOutMark: {} }));

mock.module("../utils/index", () => ({
  logger: { log: () => {}, warn: () => {}, error: () => {} },
}));

const { cancelSignIn, signIn } = await import("./auth-rpc");

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("signIn", () => {
  it("lets cancelSignIn abort a flow that superseded an earlier one", async () => {
    const first = signIn();
    await flush();
    const second = signIn();
    await flush();

    expect(await first).toMatchObject({ ok: false, code: "aborted" });

    cancelSignIn();

    expect(pollSignals).toHaveLength(2);
    expect(pollSignals[1]?.aborted).toBe(true);
    expect(await second).toMatchObject({ ok: false, code: "aborted" });
  });
});
