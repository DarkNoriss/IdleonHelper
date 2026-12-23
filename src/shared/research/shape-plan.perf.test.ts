// How long the Lens and Grid shape plans take on the largest account. Timed,
// so `bun run test:perf` runs it, not the gate (ADR 0043).
import { describe, expect, it } from "bun:test";
import { planLayout } from "./shape-plan";
import { OBSERVATIONS } from "./tables";
import { KNOWN, MULTIPLIER, RESEARCH } from "./testing/known-account";

describe("a level 110 account with ten Grid shapes and every Observation found", () => {
  it("has its Lens and shape plans within 12 s", () => {
    const start = performance.now();
    const { shapes } = planLayout({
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
    });
    // Measured at 5 to 6 s on 2026-12-23, with other work on the PC.
    expect(performance.now() - start).toBeLessThan(12_000);
    expect(shapes).toMatchObject({ asPlanned: true, proven: true });
  }, 60_000);
});
