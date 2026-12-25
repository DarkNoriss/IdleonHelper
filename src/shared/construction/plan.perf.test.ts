// How long the Cog board plan takes on a large account. Timed, so
// `bun run test:perf` runs it, not the gate (ADR 0043).
import { expect, it } from "bun:test";
import { MEASURED_FOR } from "./goal";
import { planCogs } from "./plan";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";

/** Of one plan. */
const MOST_MS = 12_000;

// The least gain is a little below what was measured on 2026-12-24 with the
// characters seated by ADR 0066: 1.131, 0.76, 0.158, 1.131 and 0.396. The next
// Cog slot is far there, so `auto` plans twice (ADR 0082) and ends as `build`.
it.each([
  ["auto", "auto", 2, 1.1],
  ["1 : 1 : 4", MEASURED_FOR, 1, 0.74],
  ["flags", "flags", 1, 0.15],
  ["build", "build", 1, 1.1],
  ["exp", "exp", 1, 0.38],
] as const)(
  "the Sample Save's Cog board is planned within 12 s a plan, for %s",
  (_, goal, plans, leastGain) => {
    const save = sampleConstruction(GEM_SHOP);
    const start = performance.now();
    const { gain } = planCogs(save, goal);
    // Measured at 5.2 to 5.3 s a plan on 2026-12-24, on a quiet PC.
    expect(performance.now() - start).toBeLessThan(plans * MOST_MS);
    expect(gain).toBeGreaterThan(leastGain);
  },
  60_000
);
