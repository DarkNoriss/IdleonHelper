// The backend's session check (#243): a cheap op, no Frame, that answers
// whether the Windows session is locked. Tests run in an unlocked session.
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

  test("answers unlocked in the session the tests run in", async () => {
    const reply = await backend.send("sessionLocked", {});
    expect(reply.error).toBeUndefined();
    expect(reply.result).toEqual({ locked: false });
  });
});
