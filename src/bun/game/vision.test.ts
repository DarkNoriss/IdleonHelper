// A Frame is the same whatever the size of the Game window (ADR 0123): the
// backend finds the picture in the window and wins its own pixels back.

import { describe, expect, test } from "bun:test";
import { hasBackend, runBackendCheck } from "./test-backend";

describe.skipIf(!hasBackend())(
  "the backend's reading of a scaled window",
  () => {
    test("finds the picture, its pixels and its points at every size", async () => {
      const { output, exitCode } = await runBackendCheck("--check-vision");
      expect(
        output.split(/\r?\n/).filter((line) => !line.startsWith("ok"))
      ).toEqual([]);
      expect(exitCode).toBe(0);
    });
  }
);
