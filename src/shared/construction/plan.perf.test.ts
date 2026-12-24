// How long the Cog board plan takes on a large account. Timed, so
// `bun run test:perf` runs it, not the gate (ADR 0043).
import { expect, it } from "bun:test";
import { planCogs } from "./plan";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";

// The least gain is a little below what was measured on 2026-12-24 with the
// characters seated by ADR 0066: 0.158, 1.131 and 0.396.
it.each([
  ["auto", 0.15],
  ["build", 1.1],
  ["exp", 0.38],
] as const)(
  "the Sample Save's Cog board is planned within 12 s, for %s",
  (goal, leastGain) => {
    const save = sampleConstruction(GEM_SHOP);
    const start = performance.now();
    const { gain } = planCogs(save, goal);
    // Measured at 5.2 to 5.3 s on 2026-12-24, on a quiet PC.
    expect(performance.now() - start).toBeLessThan(12_000);
    expect(gain).toBeGreaterThan(leastGain);
  },
  60_000
);
