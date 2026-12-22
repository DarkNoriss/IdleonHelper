// The Advisor's planning off the page's thread (#205, ADR 0014), timed: the
// longest the thread freezes while a full Board is planned. A wall-clock
// bound, so `bun run test:perf` runs it, not the gate (ADR 0043); the gate's
// `plan-off-thread.test.ts` checks the same guarantee without a clock.
import { afterAll, describe, expect, it } from "bun:test";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import { createPlanner } from "./plan-off-thread";
import { fullBoardStation } from "./testing/station-fixtures";

const station = fullBoardStation();
const settings = { ...SUSHI_AUTO_DEFAULTS };
const planner = createPlanner();
afterAll(() => planner.dispose());

/** The longest gap between 5 ms timer ticks while `work` runs: how long the thread was frozen. */
const longestFreeze = async (work: () => Promise<unknown>) => {
  let last = performance.now();
  let longest = 0;
  const tick = setInterval(() => {
    const t = performance.now();
    longest = Math.max(longest, t - last);
    last = t;
  }, 5);
  await work();
  clearInterval(tick);
  return longest;
};

describe("Auto's next steps planned off the page's thread, timed", () => {
  // The bug (#205): on a full Board one plan takes over a second, and the
  // page planned in its render, so the window froze before it painted.
  it("keeps the thread free while a full Board is planned", async () => {
    await planner.plan({ station, settings }); // the worker is up
    const frozen = await longestFreeze(() =>
      planner.plan({ station, settings })
    );
    expect(frozen).toBeLessThan(100);
  });
});

describe("the Doubler ranking off the page's thread, timed (#383)", () => {
  // ADR 0014's budget: the ranking takes about 50 ms where it runs.
  it("never holds the thread for 50 ms while the Doublers are ranked", async () => {
    await planner.rankDoublers({ station }); // the worker is up
    const frozen = await longestFreeze(() => planner.rankDoublers({ station }));
    expect(frozen).toBeLessThan(50);
  });
});
