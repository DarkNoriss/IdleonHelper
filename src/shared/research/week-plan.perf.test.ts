// How long the best layout over 7 days takes on the known and on the largest
// accounts. Timed, so `bun run test:perf` runs it, not the gate (ADR 0043).
import { describe, expect, it } from "bun:test";
import type { ResearchAccount } from "./rules";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER, RESEARCH } from "./testing/known-account";
import { planWeek } from "./week-plan";

const timed = (account: ResearchAccount, shapes: number) => {
  const start = performance.now();
  const plan = planWeek({
    account,
    multiplier: MULTIPLIER,
    shapes: RESEARCH.shapes.slice(0, shapes),
  });
  return { plan, ms: performance.now() - start };
};

describe("the best layout, timed", () => {
  // Timed on 2026-12-28: 2.2 s. The +5.8% (+5.3% by the Lenses alone) is
  // modelled with these rules, not played.
  it("of the known account is found within 6 s, and earns 5 to 7% more", () => {
    const { plan, ms } = timed(KNOWN, 4);
    expect(ms).toBeLessThan(6000);
    expect(plan.lenses.in7Days).toBeCloseTo(0.053, 3);
    expect(plan.whole.in7Days).toBeGreaterThan(0.05);
    expect(plan.whole.in7Days).toBeLessThan(0.07);
  }, 60_000);

  // Measured at 7.7 s.
  it("of a level 110 account with every Observation and ten Grid shapes within 20 s", () => {
    const { plan, ms } = timed(
      {
        ...KNOWN,
        level: 110,
        observations: KNOWN.observations.map((one, o) => ({
          ...one,
          found: o < OBSERVATIONS.length,
        })),
      },
      10
    );
    expect(ms).toBeLessThan(20_000);
    expect(plan.whole.order).toEqual(["lenses", "shapes"]);
  }, 60_000);
});
