// The C# side of the shared protocol fixtures: the backend decodes and writes
// the same files protocol.test.ts checks for the live adapter.

import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { hasBackend, runBackendCheck } from "./test-backend";

const FIXTURES = join(import.meta.dir, "../../../protocol-fixtures");

describe.skipIf(!hasBackend())("the backend and the shared fixtures", () => {
  test("agree on every message", async () => {
    const { output, exitCode } = await runBackendCheck(
      "--check-fixtures",
      FIXTURES
    );
    const lines = output.split(/\r?\n/);
    expect(lines.filter((line) => line.startsWith("FAIL"))).toEqual([]);
    const files = readdirSync(FIXTURES).filter((f) => f.endsWith(".json"));
    expect(lines.at(-1)).toBe(`${files.length} fixtures ok`);
    expect(exitCode).toBe(0);
  });
});
