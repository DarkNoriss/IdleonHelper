// The way home is written on the Bun main thread, in one go and with an fsync:
// it has to stay under ADR 0014's bound. A wall-clock bound, so not in the gate
// (ADR 0043); how often and how much is written is counted there
// (research/app-start.test.ts).

import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createKeptStranded } from "./kept-stranded";

/** ADR 0014: the most the Bun main thread is held in one go. */
const BUDGET_MS = 50;

const dir = mkdtempSync(join(tmpdir(), "kept-stranded-perf-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a write of the way home holds the thread for less than 50 ms", () => {
  const kept = createKeptStranded({ file: () => join(dir, "left.json") });
  const took = Array.from({ length: 40 }, (_, i) => {
    const start = performance.now();
    kept.set(
      { character: 2, on: [300, 251], home: 251, auto: "on" },
      `item-${i}`
    );
    return performance.now() - start;
  }).sort((a, b) => a - b);
  console.log(
    `median ${took[20]!.toFixed(1)} ms, longest ${took.at(-1)!.toFixed(1)} ms`
  );
  expect(took.at(-1)!).toBeLessThan(BUDGET_MS);
});
