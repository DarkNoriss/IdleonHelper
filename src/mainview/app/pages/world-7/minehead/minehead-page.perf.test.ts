// The Minehead page paints at once and its thread stays free while the Save is
// read and the plan is made (ADR 0014), timed: `bun run test:perf` runs it, not the gate (ADR
// 0043). minehead-page.test.ts and minehead-plan.test.ts check the same without a
// clock.
import { afterAll, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { answerMinehead } from "@/shared/minehead/planning";
import { SAMPLE } from "@/shared/minehead/testing/sample-account";
import { toldTime } from "@/shared/testing/told-time";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import { MineheadPage, MineheadView } from "./minehead-page";
import { planningFor } from "./plan-keeper";
import { createMineheadPlanner } from "./plan-off-thread";
import { planAskOf } from "./use-plan";

/** The Sample Save, padded to 5 MB: a real Save holds far more. */
const rawJson = JSON.stringify({
  ...sampleSave,
  data: { ...sampleSave.data, Padding: Array(1_000_000).fill(1234) },
});
const reader = createGlanceReader();
const planner = createMineheadPlanner();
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
  return Math.max(longest, performance.now() - last);
};

const timed = (work: () => unknown): number => {
  const start = performance.now();
  work();
  return performance.now() - start;
};

describe("the Minehead page, timed", () => {
  it("paints within 50 ms while the Save is still being read", () => {
    expect(
      toldTime(
        "first paint",
        timed(() =>
          renderToStaticMarkup(createElement(MineheadPage, { rawJson }))
        ),
        50
      )
    ).toBeLessThan(50);
  });

  it("renders the glance within 50 ms", () => {
    const glance = readGlance(JSON.stringify(sampleSave))!;
    expect(
      toldTime(
        "render of the glance",
        timed(() =>
          renderToStaticMarkup(
            createElement(MineheadView, {
              state: { kind: "ready", glance, newer: false, perHour: null },
            })
          )
        ),
        50
      )
    ).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while the Save is read", async () => {
    await reader.ask(rawJson); // the worker is up
    expect(
      toldTime(
        "longest hold while the Save is read",
        await longestHold(() => reader.ask(rawJson)),
        50
      )
    ).toBeLessThan(50);
  });

  // With the Depth Charges the account has: the Sample Save cannot tell them
  const glance = readGlance(JSON.stringify(sampleSave))!;
  const ask = planAskOf(
    {
      ...glance,
      planning: { kind: "possible", input: SAMPLE, hp: 2_822_824 },
    },
    null,
    null
  )!;

  it("renders a whole plan within 50 ms", () => {
    const less = { ...ask.input, mineCurrency: 100_000 };
    const later = answerMinehead({ job: "later", input: less, buys: 100 })!;
    const buys = answerMinehead({ job: "buys", input: less })!;
    const plan = {
      ...planningFor(ask),
      buys: {
        kind: "ready",
        answer: { ...buys, buys: [...buys.buys, ...later] },
      },
      later: { kind: "ready", answer: later.slice(0, 8) },
    } as const;
    expect(
      toldTime(
        "render of a whole plan",
        timed(() =>
          renderToStaticMarkup(
            createElement(MineheadView, {
              state: { kind: "ready", glance, newer: false, perHour: null },
              shown: { plan, older: false },
            })
          )
        ),
        50
      )
    ).toBeLessThan(50);
  }, 120_000);

  it("never holds the thread for 50 ms while all the Mine Currency is planned", async () => {
    // The worker is up
    await planner.ask({
      job: "buys",
      input: { ...ask.input, mineCurrency: 100 },
    });
    expect(
      toldTime(
        "longest hold while the buys are planned",
        await longestHold(() => planner.ask({ job: "buys", input: ask.input })),
        50
      )
    ).toBeLessThan(50);
  }, 300_000);
});
