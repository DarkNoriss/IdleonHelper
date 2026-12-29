// the Cook Script's planning off the Bun main thread (#258, ADR 0014), timed: on a full
// Board one plan, the hold's full-Board forecast and the next steps each take
// hundreds of ms, and the main thread is the one that hears Stop. Wall-clock
// bounds, so `bun run test:perf` runs them, not the gate (ADR 0043); the gate's
// `planning-thread.test.ts` checks the same guarantees without a clock.

import { afterAll, describe, expect, it } from "bun:test";
import { contextFromSave } from "@/shared/sushi/board";
import { HOLD_BUDGET } from "@/shared/sushi/hold";
import { saveBoard } from "@/shared/sushi/next-steps";
import { pickCookTier, stationModelFromSave } from "@/shared/sushi/optimizer";
import { DEFAULT_BUDGET } from "@/shared/sushi/planner";
import {
  answerPlanning,
  type ArrangeRequest,
  type BurstStopRequest,
  type HoldRequest,
  type PlanRequest,
} from "@/shared/sushi/planning";
import { longestHold, steadyHold } from "@/shared/testing/steady-hold";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { fullBoardStation } from "../../../../mainview/app/pages/world-7/sushi-station/testing/station-fixtures";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createSushiLookThread, createSushiPlanning } from "./planning-thread";

const WORKER = new URL(
  "../../../workers/sushi-planning.worker.ts",
  import.meta.url
);

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

const station = fullBoardStation();
const board = saveBoard(station);
const context = {
  ...contextFromSave(
    { upgrades: station.upgradeLevels, discovery: [] } as never,
    board
  ),
  comboMeterOwned: true,
};
const model = stationModelFromSave(station);
const cookTier = pickCookTier(model);

const planRequest: PlanRequest = {
  kind: "plan",
  board,
  context,
  budget: DEFAULT_BUDGET,
  objective: {
    kind: "priority",
    priority: "auto",
    board,
    model,
    cookTier,
    fuel: 1e12,
    held: true,
    knowledge: { station, cycles: { now: 0, summaries: [] } },
    comboRecord: { best: 100, comboSoFar: 3 },
  },
};
const holdRequest: HoldRequest = {
  kind: "hold",
  inputs: { board, context, cookTier, record: 100, priority: "auto" },
};

/** The Fill hold's Arrangement (#272): three whole-Burst forecasts, and two of other staircase starts (ADR 0060). */
const arrangeRequest: ArrangeRequest = {
  kind: "arrange",
  board,
  context,
  objective: planRequest.objective,
  budget: HOLD_BUDGET,
  staircase: { cookTier },
};

/** A held Burst's stop (ADR 0048): its forecast and 8 next-Burst forecasts. */
const burstStopRequest: BurstStopRequest = {
  kind: "burst-stop",
  cookTier,
  burst: { kind: "forecast", board, context, objective: planRequest.objective },
};

const planning = createSushiPlanning({
  workerPath: WORKER,
  log: () => {},
});
afterAll(() => planning.dispose());

/**
 * ADR 0072: the longest a held Cycle stands still for its Arrangement. No
 * Combo window is open then; it is time the Cycle does not Cook or Merge,
 * and stays under a twentieth of a held Cycle (1.9 min in soak 14).
 */
const ARRANGE_MS = 5000;

/** How long the main thread was held while `work` ran, measured up to three times (#663). */
const heldFor = (what: string, work: () => Promise<unknown>) =>
  steadyHold(what, BUDGET_MS, () => longestHold(work));

describe("the Cook Script's planning off the Bun main thread, timed", () => {
  it("never holds the main thread longer than the budget while a full Board is planned", async () => {
    const token = createCancellationToken();
    await planning.answer(planRequest, token); // warm
    const held = await heldFor("a full Board planned", async () => {
      await planning.answer(planRequest, token);
      await planning.answer(holdRequest, token);
    });
    expect(held).toBeLessThan(BUDGET_MS);
  });

  it("picks the Arrangement of a full 100-Slot Board in the worker within 5 s, the main thread free", async () => {
    const token = createCancellationToken();
    const owned = board.positions.filter((p) => p.kind === "slot").length;
    expect(owned).toBe(100);
    let answer: unknown;
    // The plan time is not retried: the longest of the tries is bounded.
    let took = 0;
    const held = await heldFor("the Arrangement picked", async () => {
      const started = performance.now();
      answer = await planning.answer(arrangeRequest, token);
      took = Math.max(took, performance.now() - started);
    });
    expect(took).toBeLessThan(ARRANGE_MS);
    expect(held).toBeLessThan(BUDGET_MS);
    expect(answer).toEqual(answerPlanning(arrangeRequest));
  }, 60000);

  it("weighs a held Burst's stop on a full 100-Slot Board in the worker, the main thread free", async () => {
    const token = createCancellationToken();
    let answer: unknown;
    const held = await heldFor("a held Burst's stop weighed", async () => {
      answer = await planning.answer(burstStopRequest, token);
    });
    expect(held).toBeLessThan(BUDGET_MS);
    expect(answer).toEqual(answerPlanning(burstStopRequest));
  }, 60000);

  it("a cancel during planning ends the wait at once, and the next request is answered", async () => {
    const token = createCancellationToken();
    const started = performance.now();
    const pending = planning.answer(holdRequest, token);
    setTimeout(() => token.cancel(), 20);
    await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);
    // The forecast alone takes hundreds of ms; the cancel does not wait for it.
    expect(performance.now() - started).toBeLessThan(20 + BUDGET_MS);

    const again = createCancellationToken();
    expect(await planning.answer(planRequest, again)).toEqual(
      answerPlanning(planRequest)
    );
  });

  it("looks at a Save for the Dashboard alerts in the worker, the main thread free (#822)", async () => {
    const thread = createSushiLookThread({ workerPath: WORKER, log: () => {} });
    const request = {
      kind: "look",
      text: JSON.stringify(sampleSave),
      now: 1,
      reserveHours: 0,
    } as const;
    const token = createCancellationToken();
    try {
      await thread.answer(request, token); // warm
      const held = await heldFor("a Save looked at", () =>
        thread.answer(request, token)
      );
      expect(held).toBeLessThan(BUDGET_MS);
    } finally {
      thread.dispose();
    }
  });
});
