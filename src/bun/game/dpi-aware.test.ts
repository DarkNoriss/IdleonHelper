// The backend must run per-monitor DPI-aware (v2), or a scaled display makes
// it see, capture and resize the Game window at the wrong size (#447).

import { describe, expect, test } from "bun:test";
import { hasBackend, runBackendCheck } from "./test-backend";

describe.skipIf(!hasBackend())("the backend's DPI awareness", () => {
  test("is per-monitor v2", async () => {
    expect(await runBackendCheck("--check-dpi")).toEqual({
      output: "ok   per-monitor DPI-aware (v2)",
      exitCode: 0,
    });
  });
});
