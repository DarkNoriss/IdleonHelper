import { afterAll, describe, expect, it } from "bun:test";
import { nextSteps } from "@/shared/sushi/next-steps";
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

describe("Auto's next steps planned off the page's thread", () => {
  it("gives the same steps as planning in place", async () => {
    const off = await planner.plan({ station, settings });
    const here = nextSteps({ station, settings });
    expect(off.steps.map((s) => s.decision)).toEqual(
      here.steps.map((s) => s.decision)
    );
    expect(off.changed).toEqual(here.changed);
    expect(off.parked).toEqual(here.parked);
  });

  // The bug (#205): on a full Board one plan takes over a second, and the
  // page planned in its render, so the window froze before it painted.
  it("keeps the thread free while a full Board is planned", async () => {
    await planner.plan({ station, settings }); // the worker is up
    const frozen = await longestFreeze(() =>
      planner.plan({ station, settings })
    );
    expect(frozen).toBeLessThan(100);
  });

  it("answers each request in flight with its own plan", async () => {
    const off = { ...settings, letAutoBuyUpgrades: false };
    const [a, b] = await Promise.all([
      planner.plan({ station, settings }),
      planner.plan({ station, settings: off }),
    ]);
    expect(a.steps[0]?.youDoThis).toBe(false);
    expect(b.steps[0]?.youDoThis).toBe(true);
  });
});
