// The backend's part in getting out of a Frozen game, with no game: the still
// picture on a clock handed in, and the resize, the close and the start on a
// stand-in program and a stand-in for Steam that end with the check (#481).
// The cases are in backend/Protocol/RestartCheck.cs.

import { describe, expect, test } from "bun:test";
import { hasBackend, runBackendCheck } from "./test-backend";

// The check runs in parts, one test each: together they took 10 s as one test,
// and up to 17 s inside a full gate. The first test holds the list to the
// backend's own, so a part added there cannot go unrun here.
const PARTS = ["picture", "window", "close", "close-refused", "start"];

describe.skipIf(!hasBackend())("the backend and a Frozen game", () => {
  test("the restart check's parts are the ones run here", async () => {
    const { output, exitCode } = await runBackendCheck(
      "--check-restart",
      "parts"
    );
    expect(output.split(/\r?\n/)).toEqual(PARTS);
    expect(exitCode).toBe(0);
  }, 60_000);

  test.each(PARTS)(
    "passes its own restart check: %s",
    async (part) => {
      const { output, exitCode } = await runBackendCheck(
        "--check-restart",
        part
      );
      const lines = output.split(/\r?\n/);
      expect(lines.filter((line) => line.startsWith("FAIL"))).toEqual([]);
      expect(lines.at(-1)).toMatch(/^[1-9]\d* restart checks ok$/);
      expect(exitCode).toBe(0);
    },
    60_000
  );
});
