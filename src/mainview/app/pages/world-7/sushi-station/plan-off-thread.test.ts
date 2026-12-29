// The Advisor's planning off the page's thread (#205, ADR 0014), checked
// without a clock (ADR 0043): a spy on `nextSteps` counts what the page's
// thread plans. The Sample Save without the Wind at a small budget keeps each
// plan cheap; the timed full-Board check is plan-off-thread.perf.test.ts.
import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import * as doublersModule from "@/shared/sushi/doublers";
import { rankDoublers } from "@/shared/sushi/doublers";
import * as nextStepsModule from "@/shared/sushi/next-steps";
import { nextSteps } from "@/shared/sushi/next-steps";
import type { Budget } from "@/shared/sushi/planner";
import {
  noWind,
  station as sampleStation,
} from "@/shared/sushi/testing/sample-next-steps";
import { SUSHI_DEFAULTS } from "@/store/ui-prefs";
import { createPlanner } from "./plan-off-thread";

/** The Sample Save without Heat of the East Wind: no Fill hold, so no Arrangement to forecast. */
const station = sampleStation(noWind);
const settings = { ...SUSHI_DEFAULTS };
/** Enough search to plan real steps, little enough to answer in ms. */
const budget: Budget = { depth: 3, width: 2 };
const planner = createPlanner();
afterAll(() => planner.dispose());

let spy: ReturnType<typeof spyOn> | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

describe("the next steps planned off the page's thread", () => {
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
    const off = { ...settings, letScriptPickCookTier: false };
    const [a, b] = await Promise.all([
      planner.plan({ station, settings, budget }),
      planner.plan({ station, settings: off, budget }),
    ]);
    const isYours = ({ steps }: typeof a) =>
      steps.find((s) => s.kind === "cook-tier")?.youDoThis;
    expect(isYours(a)).toBe(false);
    expect(isYours(b)).toBe(true);
  });
});

describe("the Doubler ranking off the page's thread (#383)", () => {
  it("gives the same ranking as in place", async () => {
    expect(await planner.rankDoublers({ station })).toEqual(
      rankDoublers({ station })
    );
  });

  it("ranks nothing on the page's thread while the worker ranks", async () => {
    await planner.rankDoublers({ station }); // the worker is up
    spy = spyOn(doublersModule, "rankDoublers");
    const ranking = await planner.rankDoublers({ station });
    expect(ranking.rows.length).toBeGreaterThan(0);
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers a ranking and a plan in flight each with its own kind", async () => {
    const [ranking, plan] = await Promise.all([
      planner.rankDoublers({ station }),
      planner.plan({ station, settings, budget }),
    ]);
    expect(ranking.rows[0]?.place).toBe(1);
    expect(plan.steps.length).toBeGreaterThan(0);
  });

  it("a ranking that fails leaves the next steps alone", async () => {
    const broken = { ...station, rawSushiData: null };
    const [ranking, plan] = await Promise.allSettled([
      planner.rankDoublers({ station: broken }),
      planner.plan({ station, settings, budget }),
    ]);
    expect(ranking.status).toBe("rejected");
    expect(plan.status).toBe("fulfilled");
  });
});
