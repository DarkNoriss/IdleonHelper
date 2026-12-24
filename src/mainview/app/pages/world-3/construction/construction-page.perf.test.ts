// The Construction page paints at once and its thread stays free while the
// Save is read and the Cog board planned (ADR 0014), timed: `bun run test:perf` runs it, not the gate
// (ADR 0043). construction-page.test.ts checks the same without a clock.
import { afterAll, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { ConstructionPage, ConstructionView } from "./construction-page";
import { readGlance } from "./glance";
import { createGlanceReader } from "./glance-off-thread";
import { planBoard } from "./plan-job";
import { createBoardPlanner } from "./plan-off-thread";

/** The Sample Save, padded to 5 MB: a real Save holds far more. */
const rawJson = JSON.stringify({
  ...sampleSave,
  data: { ...sampleSave.data, Padding: Array(1_000_000).fill(1234) },
});
const reader = createGlanceReader();
const planner = createBoardPlanner();
afterAll(() => {
  reader.dispose();
  planner.dispose();
});
const PAGE = { goal: "auto", onGoal: () => {} } as const;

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

const timed = (work: () => unknown): number => {
  const start = performance.now();
  work();
  return performance.now() - start;
};

describe("the Construction page, timed", () => {
  it("paints within 50 ms while the Save is still being read", () => {
    expect(
      timed(() =>
        renderToStaticMarkup(
          createElement(ConstructionPage, { rawJson, ...PAGE })
        )
      )
    ).toBeLessThan(50);
  });

  it("renders the open board with a plan's changes within 50 ms", () => {
    const text = JSON.stringify(sampleSave);
    const glance = readGlance(text)!;
    const plan = planBoard({ rawJson: text, goal: "auto", steps: 100_000 });
    expect(plan.drags.length).toBeGreaterThan(0);
    expect(
      timed(() =>
        renderToStaticMarkup(
          createElement(ConstructionView, {
            state: { kind: "ready", glance, rawJson: text, newer: false },
            plan: { kind: "ready", plan },
            ...PAGE,
            now: Date.now(),
            pointed: 44,
          })
        )
      )
    ).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while the Save is read", async () => {
    await reader.ask({ rawJson: rawJson, trimmedSeen: null }); // the worker is up
    expect(
      await longestHold(() =>
        reader.ask({ rawJson: rawJson, trimmedSeen: null })
      )
    ).toBeLessThan(50);
  });

  it("never holds the thread for 50 ms while the Cog board is planned", async () => {
    await planner.ask({ rawJson, goal: "auto", steps: 40 }); // the worker is up
    expect(
      await longestHold(() => planner.ask({ rawJson, goal: "auto" }))
    ).toBeLessThan(50);
  }, 60_000);
});
