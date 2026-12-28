// How long the Lens plans take on a large account. Timed, so `bun run
// test:perf` runs it, not the gate (ADR 0043).
import { describe, expect, it } from "bun:test";
import { planLenses } from "./lens-plan";
import type { ResearchAccount } from "./rules";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER } from "./testing/known-account";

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

  it("has its plans within 4 s", () => {
    const start = performance.now();
    const plans = planLenses({ account, multiplier: MULTIPLIER }, 7);
    expect(performance.now() - start).toBeLessThan(4000);
    expect(plans.invest.proven).toBe(true);
  });
});
