// The `lenses` mode's planning off the Bun main thread (ADR 0014), timed: a
// Lens layout can take seconds on a large account, and the main thread is the
// one that hears Stop. A wall-clock bound, so `bun run test:perf` runs it, not
// the gate (ADR 0043); `planning-thread.test.ts` checks the same without a
// clock.

import { afterAll, expect, test } from "bun:test";
import {
  KNOWN,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createResearchPlanning } from "./planning-thread";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const planning = createResearchPlanning({
  workerPath: new URL(
    "../../../workers/research-planning.worker.ts",
    import.meta.url
  ),
  log: () => {},
});
afterAll(() => planning.dispose());

test("the main thread keeps answering while the Lenses are planned", async () => {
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
        account: KNOWN,
        lenses: RESEARCH.lenses,
        multiplier: 779.67,
        layout: null,
      },
      createCancellationToken()
    );
    longest = Math.max(longest, performance.now() - last);
  } finally {
    clearInterval(beat);
  }
  expect(longest).toBeLessThan(BUDGET_MS);
});
