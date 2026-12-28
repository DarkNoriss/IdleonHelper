// What the Lens plan is worth over a month, and how long one takes on a large
// account. Slow or timed, so `bun run test:perf` runs it, not the gate (ADR
// 0043).
import { describe, expect, it } from "bun:test";
import {
  forecastOnce,
  HORIZON_DAYS,
  planLenses,
  playPlanned,
} from "./lens-plan";
import { playForward, type ResearchAccount } from "./rules";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER } from "./testing/known-account";

const input = { account: KNOWN, multiplier: MULTIPLIER };

/** The gain over the unmoved layout after `days` of daily plans. */
const gainAfter = (days: number): number =>
  playPlanned(input, days) /
    playForward(KNOWN, MULTIPLIER, days * 24).value.earned -
  1;

describe("the known account played forward with daily Lens plans", () => {
  // Measured with these rules on 2026-12-23: +29.7% and +104.9%.
  it("earns about 30% more in 30 days", () => {
    const gain = gainAfter(HORIZON_DAYS);
    expect(gain).toBeGreaterThan(0.27);
    expect(gain).toBeLessThan(0.33);
  });

  it("earns about twice as much in 90 days", () => {
    expect(gainAfter(90)).toBeGreaterThan(0.95);
  });
});

describe("a level 100 account with every Observation found", () => {
  const account: ResearchAccount = {
    ...KNOWN,
    level: 100,
    observations: KNOWN.observations.map((observation, o) => ({
      ...observation,
      found: o < OBSERVATIONS.length,
    })),
    lenses: [
      ...KNOWN.lenses,
      ...Array.from({ length: 8 }, () => ({
        kind: "magnifyingGlass" as const,
        observation: null,
      })),
      { kind: "kaleidoscope", observation: null },
    ],
  };

  it("has its plan and forecast within 4 s", () => {
    const large = { account, multiplier: MULTIPLIER };
    const start = performance.now();
    const plans = planLenses(large);
    forecastOnce(large, plans.once);
    expect(performance.now() - start).toBeLessThan(4000);
    expect(plans.invest.proven).toBe(true);
  });
});
