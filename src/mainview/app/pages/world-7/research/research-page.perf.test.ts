// The Research page paints at once and its thread stays free while the Save is
// read (ADR 0014), timed: `bun run test:perf` runs it, not the gate (ADR
// 0043). research-page.test.ts checks the same without a clock.
import { afterAll, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseResearch } from "@/parsers/research";
import { planKeyOf } from "@/shared/research/due-now";
import { assumedMultiplier } from "@/shared/research/lens-plan";
import { OBSERVATIONS } from "@/shared/research/tables";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import { createResearchPlanner } from "./plan-off-thread";
import { ResearchPage } from "./research-page";

/** The Sample Save, padded to 5 MB: a real Save holds far more than Research. */
const rawJson = JSON.stringify({
  ...sampleSave,
  data: { ...sampleSave.data, Padding: Array(1_000_000).fill(1234) },
});
const reader = createGlanceReader();
const planner = createResearchPlanner();
afterAll(() => {
  reader.dispose();
  planner.dispose();
});

/** The longest gap between 5 ms timer ticks while `work` runs: how long the
 *  thread was held. */
const longestHold = async (work: () => Promise<unknown>): Promise<number> => {
  let last = performance.now();
  let longest = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 5);
  await work();
  clearInterval(tick);
  return longest;
};

describe("the Research page, timed", () => {
  it("paints within 50 ms while the Save is still being read", () => {
    const start = performance.now();
    renderToStaticMarkup(
      createElement(ResearchPage, {
        rawJson,
        read: null,
        seen: null,
        tripButton: null,
        buyButton: null,
        lensesButton: null,
        shapesButton: null,
      })
    );
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("knows within 1 ms whether a Save needs another plan", () => {
    const { saved, shapePlaces } = readGlance(JSON.stringify(sampleSave))!;
    const times = Array.from({ length: 100 }, () => {
      const start = performance.now();
      planKeyOf({ account: saved!.account, shapes: shapePlaces });
      return performance.now() - start;
    });
    expect(times.reduce((sum, time) => sum + time) / 100).toBeLessThan(1);
    // The first one runs cold: ADR 0014's budget bounds it.
    expect(Math.max(...times)).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while the Save is read", async () => {
    await reader.ask(rawJson); // the worker is up
    expect(await longestHold(() => reader.ask(rawJson))).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while a large account is planned", async () => {
    const { account } = readGlance(JSON.stringify(sampleSave))!.saved!;
    const large = {
      ...account,
      level: 100,
      observations: account.observations.map((observation, o) => ({
        ...observation,
        found: o < OBSERVATIONS.length,
      })),
    };
    const input = {
      account: large,
      multiplier: assumedMultiplier(large, null),
      // Ten shapes: the most an account can own.
      shapes: parseResearch(sampleSave)!.shapes.slice(0, 10),
    };
    await planner.ask(input); // the worker is up
    expect(await longestHold(() => planner.ask(input))).toBeLessThan(50);
  }, 60_000);
});
