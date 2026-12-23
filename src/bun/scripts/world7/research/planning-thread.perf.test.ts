// The Research Script's planning off the Bun main thread (ADR 0014), timed: a
// layout can take seconds on a large account, and the main thread is the
// one that hears Stop. A wall-clock bound, so `bun run test:perf` runs it, not
// the gate (ADR 0043); `planning-thread.test.ts` checks the same without a
// clock.

import { afterAll, expect, test } from "bun:test";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  createAutoPlanning,
  createResearchPlanning,
  createShapePlanning,
} from "./planning-thread";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const options = {
  workerPath: new URL(
    "../../../workers/research-planning.worker.ts",
    import.meta.url
  ),
  log: () => {},
};
const planning = createResearchPlanning(options);
const shapePlanning = createShapePlanning(options);
afterAll(() => {
  planning.dispose();
  shapePlanning.dispose();
});

/** The longest the main thread did not answer while it waited. */
const longestHold = async (work: () => Promise<unknown>): Promise<number> => {
  let longest = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 1);
  try {
    await work();
    return Math.max(longest, performance.now() - last);
  } finally {
    clearInterval(beat);
  }
};

test("the main thread keeps answering while the Lenses are planned", async () => {
  const hold = await longestHold(() =>
    planning.answer(
      {
        account: KNOWN,
        lenses: RESEARCH.lenses,
        multiplier: 779.67,
        layout: null,
      },
      createCancellationToken()
    )
  );
  expect(hold).toBeLessThan(BUDGET_MS);
});

test("the main thread keeps answering while the Grid shapes are planned", async () => {
  const hold = await longestHold(() =>
    shapePlanning.answer(
      {
        job: "shapes",
        account: KNOWN,
        shapes: RESEARCH.shapes.slice(0, 4),
        offeredAgain: [],
        multiplier: 779.67,
        known: MULTIPLIER,
        mayMeasure: true,
        layout: null,
      },
      createCancellationToken()
    )
  );
  expect(hold).toBeLessThan(BUDGET_MS);
});

test("the main thread keeps answering while Research Auto plans and forecasts", async () => {
  const auto = createAutoPlanning(options, createCancellationToken());
  try {
    const hold = await longestHold(async () => {
      const { shapes } = await auto.plan({
        account: KNOWN,
        multiplier: MULTIPLIER,
        additiveMeasured: true,
        shapes: RESEARCH.shapes.slice(0, 4),
      });
      await auto.forecast({
        account: KNOWN,
        multiplier: MULTIPLIER,
        squares: shapes.squares,
      });
    });
    expect(hold).toBeLessThan(BUDGET_MS);
  } finally {
    auto.dispose();
  }
}, 60_000);
