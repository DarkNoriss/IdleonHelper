// The Research Script's planning off the Bun main thread (ADR 0014), timed: a
// layout can take seconds on a large account, and the main thread is the
// one that hears Stop. A wall-clock bound, so `bun run test:perf` runs it, not
// the gate (ADR 0043); `planning-thread.test.ts` checks the same without a
// clock.

import { afterAll, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { PLAN_MULTIPLIER } from "../../../../shared/research/lens-plan";
import type { ResearchLookRequest } from "../../../../shared/research/look";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  createBuyPlanning,
  createLookThread,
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
const buyPlanning = createBuyPlanning(options);
const lookThread = createLookThread(options);
afterAll(() => {
  planning.dispose();
  shapePlanning.dispose();
  buyPlanning.dispose();
  lookThread.dispose();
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

test("the main thread keeps answering while the buys are planned", async () => {
  const hold = await longestHold(() =>
    buyPlanning.answer(
      {
        job: "buys",
        input: {
          account: KNOWN,
          multiplier: PLAN_MULTIPLIER,
          points: Infinity,
        },
      },
      createCancellationToken()
    )
  );
  expect(hold).toBeLessThan(BUDGET_MS);
});

test("the main thread keeps answering while the Dashboard alerts are worked out", async () => {
  // Padded to 5 MB: a real Save holds far more than Research.
  const text = JSON.stringify({
    ...sampleSave,
    data: { ...sampleSave.data, Padding: Array(1_000_000).fill(1234) },
  });
  const request: ResearchLookRequest = {
    job: "look",
    text,
    receivedAt: 1,
    now: 2,
    seen: { hidden: null, trip: null },
  };
  const hold = await longestHold(() =>
    lookThread.answer(request, createCancellationToken())
  );
  expect(hold).toBeLessThan(BUDGET_MS);
}, 60_000);
