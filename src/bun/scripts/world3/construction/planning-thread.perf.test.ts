// The Construction Script's planning off the Bun main thread (ADR 0014), timed
// with the planner's own number of steps. A wall-clock bound, so `bun run
// test:perf` runs it, not the gate (ADR 0043).

import { afterAll, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseConstructionSave } from "../../../../parsers/construction-save";
import { ALL_JOBS } from "../../../../shared/construction/due";
import { constructionCogs } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import {
  longestHold,
  steadyHold,
} from "../../../../shared/testing/steady-hold";
import type { RawJson } from "../../../../types/raw-json";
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

const save = sampleConstruction();
const { layout } = constructionCogs(save);

/** The longest the main thread was silent meanwhile, ms, measured up to three times (#663). */
const longestSilence = (what: string, work: () => Promise<unknown>) =>
  steadyHold(what, BUDGET_MS, () => longestHold(work, 1));

test("the main thread keeps answering while the Cog board is planned", async () => {
  expect(
    await longestSilence("the Cog board planned", () =>
      planning.answer(
        { known: { save, layout }, goal: "auto", given: null },
        createCancellationToken()
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("so it does while Construction Auto looks at the Save", async () => {
  expect(
    await longestSilence("Construction Auto's look at the Save", () =>
      planning.answer(
        {
          ask: "look",
          save,
          layout,
          receivedAt: 0,
          trimmedSlots: null,
          untouched: null,
          goal: "auto",
          switches: ALL_JOBS,
          now: 0,
        },
        createCancellationToken()
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("and while the Cog hunt looks at it by all four goals", async () => {
  expect(
    await longestSilence("the Cog hunt's look at the Save", async () => {
      const { lists } = await planning.answer(
        {
          ask: "hunt",
          save,
          layout,
          receivedAt: 0,
          trimmedSlots: null,
          untouched: null,
          goal: "auto",
          switches: ALL_JOBS,
        },
        createCancellationToken()
      );
      expect(lists).toHaveLength(4);
    })
  ).toBeLessThan(BUDGET_MS);
}, 300_000);

test("what Construction Auto reads of a Save on the main thread is short", () => {
  const started = performance.now();
  parseConstructionSave(sampleSave as unknown as RawJson);
  constructionCogs(save);
  expect(performance.now() - started).toBeLessThan(BUDGET_MS);
});
