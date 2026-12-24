// The Construction Script's planning off the Bun main thread (ADR 0014), timed
// with the planner's own number of steps. A wall-clock bound, so `bun run
// test:perf` runs it, not the gate (ADR 0043).

import { afterAll, expect, test } from "bun:test";
import { constructionCogs } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createConstructionPlanning } from "./planning-thread";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const planning = createConstructionPlanning({
  workerPath: new URL(
    "../../../workers/construction-planning.worker.ts",
    import.meta.url
  ),
  log: () => {},
});
afterAll(() => planning.dispose());

test("the main thread keeps answering while the Cog board is planned", async () => {
  const save = sampleConstruction();
  let longest = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 1);
  try {
    await planning.answer(
      {
        known: { save, layout: constructionCogs(save).layout },
        goal: "auto",
        given: null,
      },
      createCancellationToken()
    );
  } finally {
    clearInterval(beat);
  }
  expect(Math.max(longest, performance.now() - last)).toBeLessThan(BUDGET_MS);
}, 60_000);
