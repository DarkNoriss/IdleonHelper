// The buy list, timed: `bun run test:perf` runs it, not the gate (ADR 0043).
import { expect, it } from "bun:test";
import { planBuys } from "./buy-plan";
import { KNOWN, MULTIPLIER, withSquares } from "./testing/known-account";

it("plans the buys of a large account with EXP squares left in seconds", () => {
  const account = withSquares(
    KNOWN,
    Object.fromEntries(
      [31, 51, 52, 93, 94, 125].map((index) => [index, { level: 0 }])
    )
  );
  const start = performance.now();
  planBuys({
    account,
    multiplier: MULTIPLIER,
    additiveMeasured: false,
    points: 11,
  });
  expect(performance.now() - start).toBeLessThan(10_000);
});
