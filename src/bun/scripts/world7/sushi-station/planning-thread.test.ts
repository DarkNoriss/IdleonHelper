// the Cook Script's planning off the Bun main thread (#258, ADR 0014), checked without a
// clock (ADR 0043): a spy on the in-place planning counts what the main thread
// plans. The requests are the Sample Save's Board at a small budget, so each
// answer is cheap; the timed full-Board checks are planning-thread.perf.test.ts.

import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import * as parserModule from "@/parsers/sushi-station";
import { contextFromSave } from "@/shared/sushi/board";
import * as lookModule from "@/shared/sushi/look";
import type { SushiLookRequest } from "@/shared/sushi/look";
import { saveBoard } from "@/shared/sushi/next-steps";
import { pickCookTier, stationModelFromSave } from "@/shared/sushi/optimizer";
import { type Budget, DEFAULT_BUDGET } from "@/shared/sushi/planner";
import * as planningModule from "@/shared/sushi/planning";
import {
  answerPlanning,
  type ArrangeRequest,
  type BurstStopRequest,
  type HoldRequest,
  type NextStepsRequest,
  type PlanRequest,
} from "@/shared/sushi/planning";
import { noWind, station } from "@/shared/sushi/testing/sample-next-steps";
import * as upgradesModule from "@/shared/sushi/upgrades";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createSushiLookThread, createSushiPlanning } from "./planning-thread";

const WORKER = new URL(
  "../../../workers/sushi-planning.worker.ts",
  import.meta.url
);

/** Enough search to plan real steps, little enough to answer in ms. */
const SMALL: Budget = { depth: 3, width: 2 };

const sample = station();
const board = saveBoard(sample);
const context = {
  ...contextFromSave(
    { upgrades: sample.upgradeLevels, discovery: [] } as never,
    board
  ),
  comboMeterOwned: true,
};
const model = stationModelFromSave(sample);
const cookTier = pickCookTier(model);

const planRequest: PlanRequest = {
  kind: "plan",
  board,
  context,
  budget: SMALL,
  objective: {
    kind: "priority",
    priority: "auto",
    board,
    model,
    cookTier,
    fuel: 1e12,
    held: true,
    knowledge: { station: sample, cycles: { now: 0, summaries: [] } },
    comboRecord: { best: 100, comboSoFar: 3 },
  },
};
const holdRequest: HoldRequest = {
  kind: "hold",
  inputs: {
    board,
    context,
    band: { tier: cookTier, top: cookTier + 1 },
    record: 100,
    priority: "auto",
    budget: SMALL,
  },
};
/** The Fill hold's Arrangement (#272): three whole-Burst forecasts. */
const arrangeRequest: ArrangeRequest = {
  kind: "arrange",
  board,
  context,
  objective: planRequest.objective,
  budget: SMALL,
  highestFirst: { tier: cookTier, top: cookTier + 1 },
};
/** The Sample Save without Heat of the East Wind: no Fill hold, so no Arrangement to forecast. */
const noWindStation = station(noWind);
const nextStepsRequest: NextStepsRequest = {
  kind: "next-steps",
  input: { station: noWindStation, settings: {}, budget: SMALL },
};

/** A held Burst's stop (ADR 0048): its forecast and a next Burst per plan end. */
const burstStopRequest: BurstStopRequest = {
  kind: "burst-stop",
  band: { tier: cookTier, top: cookTier + 1 },
  burst: { kind: "forecast", board, context },
};

const requests = [
  planRequest,
  holdRequest,
  arrangeRequest,
  nextStepsRequest,
  burstStopRequest,
];

/** Each request answered in place, once, before any spy. */
const planHere = answerPlanning(planRequest);
const holdHere = answerPlanning(holdRequest);
const inPlace = [
  planHere,
  holdHere,
  answerPlanning(arrangeRequest),
  answerPlanning(nextStepsRequest),
  answerPlanning(burstStopRequest),
];

const lines: { level: string; msg: string }[] = [];
const planning = createSushiPlanning({
  workerPath: WORKER,
  log: (level, msg) => lines.push({ level, msg }),
});
afterAll(() => planning.dispose());

/** Counts every plan the calling thread makes; the worker's own module is not this one. */
const spyOnThread = () => spyOn(planningModule, "answerPlanning");
let spy: ReturnType<typeof spyOnThread> | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

describe("the Cook Script's planning off the Bun main thread", () => {
  it("answers as planning in place: the plan, the Record hold, the Arrangement, the next steps and a held Burst's stop", async () => {
    const token = createCancellationToken();
    for (const [i, request] of requests.entries()) {
      expect(await planning.answer(request, token)).toEqual(inPlace[i]!);
    }
    expect(lines).toEqual([]);
  });

  it("plans nothing on the main thread while the worker answers", async () => {
    const token = createCancellationToken();
    await planning.answer(planRequest, token); // the worker is up
    spy = spyOnThread();
    await Promise.all(requests.map((r) => planning.answer(r, token)));
    expect(spy).not.toHaveBeenCalled();
  });

  it("a cancel during planning ends the wait at once, and the next request is answered", async () => {
    // A full-budget Arrangement takes the worker a while: the cancel, sent
    // before any reply can come, rejects without waiting for it.
    const token = createCancellationToken();
    const pending = planning.answer(
      { ...arrangeRequest, budget: DEFAULT_BUDGET },
      token
    );
    const settled: string[] = [];
    pending.then(
      () => settled.push("answer"),
      () => settled.push("cancelled")
    );
    token.cancel();
    await Promise.resolve();
    expect(settled).toEqual(["cancelled"]);
    await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);

    spy = spyOnThread();
    const again = createCancellationToken();
    expect(await planning.answer(planRequest, again)).toEqual(planHere);
    // The worker that was busy was replaced, not given up for the thread.
    expect(spy).not.toHaveBeenCalled();
  });

  it("a request on a cancelled token is refused before any planning", async () => {
    spy = spyOnThread();
    const token = createCancellationToken();
    token.cancel();
    await expect(planning.answer(planRequest, token)).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("a worker that cannot start: planning falls back to the thread and says so once", async () => {
    const said: { level: string; msg: string }[] = [];
    const fallback = createSushiPlanning({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: (level, msg) => said.push({ level, msg }),
    });
    const token = createCancellationToken();
    spy = spyOnThread();
    try {
      expect(await fallback.answer(planRequest, token)).toEqual(planHere);
      expect(await fallback.answer(holdRequest, token)).toEqual(holdHere);
    } finally {
      fallback.dispose();
    }
    expect(spy).toHaveBeenCalledTimes(2);
    expect(said).toHaveLength(1);
    expect(said[0]!.level).toBe("warn");
    expect(said[0]!.msg).toMatch(
      /^planning worker did not start \(.+\) — its work runs on the Bun main thread, so Stop may be answered late$/
    );
  });
});

describe("the Dashboard alerts' look at a Save (#822)", () => {
  const request: SushiLookRequest = {
    kind: "look",
    text: JSON.stringify(sampleSave),
    now: 1,
    settings: {},
  };

  it("is answered off the thread, as in place", async () => {
    const here = lookModule.sushiLook(request);
    expect(here.spices).not.toEqual([]);
    const spies = [
      spyOn(lookModule, "sushiLook"),
      spyOn(upgradesModule, "decideUpgrade"),
      spyOn(parserModule, "parseSushiStation"),
    ];
    const thread = createSushiLookThread({ workerPath: WORKER, log: () => {} });
    try {
      expect(await thread.answer(request, createCancellationToken())).toEqual(
        here
      );
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      for (const spy of spies) {
        spy.mockRestore();
      }
      thread.dispose();
    }
  });

  it("is refused, not worked out on the thread, when the worker does not start", async () => {
    const spy = spyOn(lookModule, "sushiLook");
    const thread = createSushiLookThread({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: () => {},
    });
    try {
      await expect(
        thread.answer(request, createCancellationToken())
      ).rejects.toThrow();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      thread.dispose();
    }
  });
});
