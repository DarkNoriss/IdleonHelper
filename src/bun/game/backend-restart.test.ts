// The backend's part in getting out of a Frozen game, with no game: the still
// picture on a clock handed in, and the resize on a stand-in program that ends
// with the check (#481). The cases are in backend/Protocol/RestartCheck.cs.

import { describe, expect, test } from "bun:test";
import { hasBackend, runBackendCheck } from "./test-backend";

describe.skipIf(!hasBackend())("the backend and a Frozen game", () => {
  test("passes its own restart check", async () => {
    const { output, exitCode } = await runBackendCheck("--check-restart");
    const lines = output.split(/\r?\n/);
    expect(lines.filter((line) => line.startsWith("FAIL"))).toEqual([]);
    expect(lines.at(-1)).toMatch(/^\d+ restart checks ok$/);
    expect(exitCode).toBe(0);
  });
});
