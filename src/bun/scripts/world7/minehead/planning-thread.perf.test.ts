// Minehead's planning off the Bun main thread (ADR 0014), timed: a wall-clock
// bound, so `bun run test:perf` runs it, not the gate (ADR 0043).
// `planning-thread.test.ts` checks the same without a clock.

import { afterAll, expect, test } from "bun:test";
import { startGame } from "@/shared/minehead/game";
import { RICH } from "@/shared/minehead/testing/kits";
import { SAMPLE } from "@/shared/minehead/testing/sample-account";
import { longestHold, steadyHold } from "@/shared/testing/steady-hold";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createMineheadPlanning } from "./planning-thread";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const planning = createMineheadPlanning(
  {
    workerPath: new URL(
      "../../../workers/minehead-planning.worker.ts",
      import.meta.url
    ),
    log: () => {},
  },
  createCancellationToken()
);
afterAll(() => planning.dispose());

test("the main thread keeps answering while Minehead is planned", async () => {
  // Measured up to three times (#666)
  const held = await steadyHold(
    "longest hold while Minehead is planned",
    BUDGET_MS,
    () =>
      longestHold(async () => {
        await planning.forGame().playRule(RICH, startGame(RICH, 9000));
        await planning.chance(RICH, 9000);
        await planning.buys({ ...SAMPLE, mineCurrency: 100_000 });
      }, 1)
  );
  expect(held).toBeLessThan(BUDGET_MS);
});
