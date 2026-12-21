// Auto's planning off the Bun main thread (#258, ADR 0014): on a full Board
// one plan, the hold's full-Board forecast and the next steps each take hundreds
// of ms, and the main thread is the one that hears Stop.

import { afterAll, describe, expect, it } from "bun:test";
import { contextFromSave } from "@/shared/sushi/board";
import { HOLD_BUDGET } from "@/shared/sushi/hold";
import { saveBoard } from "@/shared/sushi/next-steps";
import { pickCookTier, stationModelFromSave } from "@/shared/sushi/optimizer";
import { DEFAULT_BUDGET } from "@/shared/sushi/planner";
import {
  answerPlanning,
  type ArrangeRequest,
  type HoldRequest,
  type PlanRequest,
} from "@/shared/sushi/planning";
import { fullBoardStation } from "../../../../mainview/app/pages/world-7/sushi-station/testing/station-fixtures";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createSushiPlanning } from "./planning-thread";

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

/** The Fill hold's Arrangement (#272): three whole-Burst forecasts. */
const arrangeRequest: ArrangeRequest = {
  kind: "arrange",
  board,
  context,
  objective: planRequest.objective,
  budget: HOLD_BUDGET,
};

const lines: { level: string; msg: string }[] = [];
const planning = createSushiPlanning({
  workerPath: WORKER,
  log: (level, msg) => lines.push({ level, msg }),
});
afterAll(() => planning.dispose());

/** The longest gap between 5 ms timer ticks while `work` runs: how long the thread was held. */
const longestHold = async (work: () => Promise<unknown>) => {
  let last = performance.now();
  let longest = 0;
  const tick = setInterval(() => {
    const t = performance.now();
    longest = Math.max(longest, t - last);
    last = t;
  }, 5);
  try {
    await work();
  } finally {
    clearInterval(tick);
  }
  return Math.max(longest, performance.now() - last);
};

describe("Auto's planning off the Bun main thread", () => {
  it("answers as planning in place: the plan, the Record hold and the next steps", async () => {
    const token = createCancellationToken();
    const nextStepsRequest = {
      kind: "next-steps",
      input: { station, settings: {} },
    } as const;
    expect(await planning.answer(planRequest, token)).toEqual(
      answerPlanning(planRequest)
    );
    expect(await planning.answer(holdRequest, token)).toEqual(
      answerPlanning(holdRequest)
    );
    expect(await planning.answer(nextStepsRequest, token)).toEqual(
      answerPlanning(nextStepsRequest)
    );
    expect(lines).toEqual([]);
    // Each answer is planned twice, in the worker and in place: past Bun's
    // 5 s default on a slow machine, though no request holds the thread.
  }, 20000);

  it("never holds the main thread longer than the budget while a full Board is planned", async () => {
    const token = createCancellationToken();
    await planning.answer(planRequest, token); // warm
    const held = await longestHold(async () => {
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
    const started = performance.now();
    const held = await longestHold(async () => {
      answer = await planning.answer(arrangeRequest, token);
    });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(held).toBeLessThan(BUDGET_MS);
    expect(answer).toEqual(answerPlanning(arrangeRequest));
  }, 20000);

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

  it("a request on a cancelled token is refused before any planning", async () => {
    const token = createCancellationToken();
    token.cancel();
    await expect(planning.answer(planRequest, token)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
  });

  it("a worker that cannot start: planning falls back to the thread and says so once", async () => {
    const said: { level: string; msg: string }[] = [];
    const fallback = createSushiPlanning({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: (level, msg) => said.push({ level, msg }),
    });
    const token = createCancellationToken();
    try {
      expect(await fallback.answer(planRequest, token)).toEqual(
        answerPlanning(planRequest)
      );
      expect(await fallback.answer(holdRequest, token)).toEqual(
        answerPlanning(holdRequest)
      );
    } finally {
      fallback.dispose();
    }
    expect(said).toHaveLength(1);
    expect(said[0]!.level).toBe("warn");
    expect(said[0]!.msg).toMatch(
      /^planning worker did not start \(.+\) — planning runs on the Bun main thread, so Stop may be answered late$/
    );
  });
});
