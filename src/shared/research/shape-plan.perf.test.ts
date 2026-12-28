// How long a Grid shape plan takes on the largest account. Timed,
// so `bun run test:perf` runs it, not the gate (ADR 0043).
import { describe, expect, it } from "bun:test";
import { planShapes } from "./shape-plan";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER, RESEARCH } from "./testing/known-account";

describe("a level 110 account with ten Grid shapes and every Observation found", () => {
  it("has its shape plan within 12 s", () => {
    const start = performance.now();
    const plan = planShapes(
      {
        multiplier: MULTIPLIER,
        account: {
          ...KNOWN,
          level: 110,
          observations: KNOWN.observations.map((observation, o) => ({
            ...observation,
            found: o < OBSERVATIONS.length,
          })),
        },
        shapes: RESEARCH.shapes.slice(0, 10),
      },
      "7 days"
    );
    expect(performance.now() - start).toBeLessThan(12_000);
    expect(plan).toMatchObject({ asPlanned: true, proven: true });
  }, 60_000);
});
