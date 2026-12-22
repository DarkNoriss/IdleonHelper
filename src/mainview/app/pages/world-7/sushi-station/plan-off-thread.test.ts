// The Advisor's planning off the page's thread (#205, ADR 0014), checked
// without a clock (ADR 0043): a spy on `nextSteps` counts what the page's
// thread plans. The Sample Save without the Wind at a small budget keeps each
// plan cheap; the timed full-Board check is plan-off-thread.perf.test.ts.
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { parseSushiStation } from "@/parsers/sushi-station";
import * as nextStepsModule from "@/shared/sushi/next-steps";
import { nextSteps } from "@/shared/sushi/next-steps";
import { SUSHI_AUTO_DEFAULTS } from "@/store/ui-prefs";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { createPlanner } from "./plan-off-thread";

/** The Sample Save without Heat of the East Wind: no Fill hold, so no Arrangement to forecast. */
const station = (() => {
  const sushi = JSON.parse(sampleSave.data.Sushi) as number[][];
  sushi[2]![29] = 0;
  return parseSushiStation({
    ...sampleSave,
    data: { ...sampleSave.data, Sushi: JSON.stringify(sushi) },
  })!;
})();
const settings = { ...SUSHI_AUTO_DEFAULTS };
const budget = { depth: 3, width: 2 };
const planner = createPlanner();
afterAll(() => planner.dispose());

let spy: ReturnType<typeof spyOn> | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

describe("Auto's next steps planned off the page's thread", () => {
  it("gives the same steps as planning in place", async () => {
    const off = await planner.plan({ station, settings, budget });
    const here = nextSteps({ station, settings, budget });
    expect(off.steps.map((s) => s.decision)).toEqual(
      here.steps.map((s) => s.decision)
    );
    expect(off.changed).toEqual(here.changed);
    expect(off.parked).toEqual(here.parked);
  });

  // The bug (#205): the page planned in its render, so the window froze
  // before it painted. With the worker up the page's thread plans nothing.
  it("plans nothing on the page's thread while the worker plans", async () => {
    await planner.plan({ station, settings, budget }); // the worker is up
    spy = spyOn(nextStepsModule, "nextSteps");
    const plan = await planner.plan({ station, settings, budget });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers each request in flight with its own plan", async () => {
    const off = { ...settings, letAutoBuyUpgrades: false };
    const [a, b] = await Promise.all([
      planner.plan({ station, settings, budget }),
      planner.plan({ station, settings: off, budget }),
    ]);
    expect(a.steps[0]?.youDoThis).toBe(false);
    expect(b.steps[0]?.youDoThis).toBe(true);
  });
});
