// The backend must run per-monitor DPI-aware (v2), or a scaled display makes
// it see, capture and resize the Game window at the wrong size (#447).

import { describe, expect, test } from "bun:test";
import { BACKEND, hasBackend } from "./test-backend";

describe.skipIf(!hasBackend())("the backend's DPI awareness", () => {
  test("is per-monitor v2", async () => {
    const check = Bun.spawn([BACKEND, "--check-dpi"], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      windowsHide: true,
    });
    const output = await new Response(check.stdout).text();
    expect(output.trim()).toBe("ok   per-monitor DPI-aware (v2)");
    expect(await check.exited).toBe(0);
  });
});
