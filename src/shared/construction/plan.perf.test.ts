// How long the Cog board plan takes on a large account. Timed, so
// `bun run test:perf` runs it, not the gate (ADR 0043).
import { expect, it } from "bun:test";
import { calibrationMs } from "../testing/calibration";
import { toldTime } from "../testing/told-time";
import { MEASURED_FOR } from "./goal";
import { planCogs } from "./plan";
import { GEM_SHOP, sampleConstruction } from "./testing/sample";

/** What one plan may take, in calibrations (ADR 0080).
 *  Measured on 2026-12-25: 6.7 to 9.0 on a quiet PC, at most 12.1 under load,
 *  and at least 16.5 with the planner slowed three times. */
const MOST_CALIBRATIONS = 15;

/** Catches a hang only: under load `auto` alone may rightly take a minute. */
const HANGS_AFTER_MS = 300_000;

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
  "the Sample Save's Cog board is planned within its calibrated bound, for %s",
  (name, goal, plans, leastGain) => {
    const save = sampleConstruction(GEM_SHOP);
    const calibration = calibrationMs();
    const start = performance.now();
    const { gain } = planCogs(save, goal);
    const took = performance.now() - start;
    const bound = plans * MOST_CALIBRATIONS * calibration;
    const ratio = (took / calibration).toFixed(2);
    toldTime(
      `the plan for ${name}, ${ratio} calibrations of ${calibration.toFixed(0)} ms`,
      took,
      bound
    );
    expect(took).toBeLessThan(bound);
    expect(gain).toBeGreaterThan(leastGain);
  },
  HANGS_AFTER_MS
);
