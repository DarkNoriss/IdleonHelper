// The backend's session check (#243): a cheap op, no Frame, that answers
// whether the Windows session is locked or disconnected, for the log only
// (ADR 0016). Tests may run in a locked or disconnected session (a server
// with its RDP client closed), so only the answer's shape is checked.
// Needs the published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { hasBackend, startTestBackend, type TestBackend } from "./test-backend";

describe.skipIf(!hasBackend())("sessionLocked", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  test("answers whether the session is locked, with no Frame", async () => {
    const reply = await backend.send("sessionLocked", {});
    expect(reply.error).toBeUndefined();
    expect(reply.result).toEqual({ locked: expect.any(Boolean) });
  });
});
