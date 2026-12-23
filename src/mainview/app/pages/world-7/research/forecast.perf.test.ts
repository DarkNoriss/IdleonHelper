// The 30-day forecast, timed (ADR 0014, 0043): it never holds the page's
// thread, and no plan waits behind it.
import { afterAll, describe, expect, it } from "bun:test";
import { OBSERVATIONS } from "@/shared/research/tables";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
} from "@/shared/research/testing/known-account";
import { createForecaster } from "./forecast-off-thread";
import { createResearchPlanner } from "./plan-off-thread";

const forecaster = createForecaster();
const planner = createResearchPlanner();
afterAll(() => {
  forecaster.dispose();
  planner.dispose();
});

const LARGE = {
  account: {
    ...KNOWN,
    level: 100,
    observations: KNOWN.observations.map((observation, o) => ({
      ...observation,
      found: o < OBSERVATIONS.length,
    })),
  },
  multiplier: MULTIPLIER,
  squares: KNOWN.squares,
};

describe("the forecast of a large account, timed", () => {
  it("comes within 10 s and never holds the thread for 50 ms", async () => {
    await forecaster.ask(LARGE); // the worker is up
    let last = performance.now();
    let longest = 0;
    const start = last;
    const tick = setInterval(() => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
    }, 5);
    await forecaster.ask(LARGE);
    clearInterval(tick);
    expect(performance.now() - start).toBeLessThan(10_000);
    expect(longest).toBeLessThan(50);
  }, 60_000);

  it("lets a small plan pass it", async () => {
    const small = {
      account: { ...KNOWN, lenses: [] },
      multiplier: MULTIPLIER,
      shapes: RESEARCH.shapes.slice(0, 1),
    };
    await planner.ask(small); // the worker is up
    const order: string[] = [];
    await Promise.all([
      forecaster.ask(LARGE).then(() => order.push("forecast")),
      planner.ask(small).then(() => order.push("plan")),
    ]);
    expect(order).toEqual(["plan", "forecast"]);
  }, 60_000);
});
