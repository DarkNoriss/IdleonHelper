// How long the Cog board plan takes on a large account. Timed, so
// `bun run test:perf` runs it, not the gate (ADR 0043).
import { expect, it } from "bun:test";
import { planCogs } from "./plan";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";

it.each(["auto", "build", "exp"] as const)(
  "the Sample Save's Cog board is planned within 12 s, for %s",
  (goal) => {
    const save = sampleConstruction(GEM_SHOP);
    const start = performance.now();
    const { gain } = planCogs(save, goal);
    // Measured at 5 to 6 s on 2026-12-24, at Idle priority with other work on
    // the PC.
    expect(performance.now() - start).toBeLessThan(12_000);
    expect(gain).toBeGreaterThan(0.05);
  },
  60_000
);
