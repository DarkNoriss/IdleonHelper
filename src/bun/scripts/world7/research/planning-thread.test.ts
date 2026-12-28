// The `lenses` mode's planning off the Bun main thread (ADR 0014), checked
// without a clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import * as parserModule from "../../../../parsers/research";
import * as buyModule from "../../../../shared/research/buy-plan";
import * as jobModule from "../../../../shared/research/lens-job";
import type { LensJobRequest } from "../../../../shared/research/lens-job";
import type { ResearchLookRequest } from "../../../../shared/research/look";
import * as lookModule from "../../../../shared/research/look";
import * as shapeJobModule from "../../../../shared/research/shape-job";
import type { ShapeJobRequest } from "../../../../shared/research/shape-job";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
  withFewFound,
} from "../../../../shared/research/testing/known-account";
import * as weekModule from "../../../../shared/research/week-plan";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import {
  createBuyPlanning,
  createLookThread,
  createResearchPlanning,
  createShapePlanning,
} from "./planning-thread";

const request: LensJobRequest = {
  account: KNOWN,
  lenses: RESEARCH.lenses,
  multiplier: 779.67,
  layout: null,
};
const here = jobModule.planLensJob(request);

const lines: string[] = [];
const options = {
  workerPath: new URL(
    "../../../workers/research-planning.worker.ts",
    import.meta.url
  ),
  log: (_: "warn", msg: string) => lines.push(msg),
};
const planning = createResearchPlanning(options);
const shapePlanning = createShapePlanning(options);
afterAll(() => {
  planning.dispose();
  shapePlanning.dispose();
});

describe("the Lens planning off the Bun main thread", () => {
  test("answers as planning in place, and the thread plans nothing", async () => {
    const spy = spyOn(jobModule, "planLensJob");
    expect(await planning.answer(request, createCancellationToken())).toEqual(
      here
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(lines).toEqual([]);
  });

  test("a stop ends the wait, and the next plan is answered", async () => {
    const token = createCancellationToken();
    const answer = planning.answer(request, token);
    token.cancel();
    await expect(answer).rejects.toBeInstanceOf(OperationCancelledError);
    expect(await planning.answer(request, createCancellationToken())).toEqual(
      here
    );
  });

  test("nothing plans on the thread when the worker does not start", async () => {
    const spy = spyOn(jobModule, "planLensJob");
    const broken = createResearchPlanning({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: () => {},
    });
    await expect(
      broken.answer(request, createCancellationToken())
    ).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    broken.dispose();
  });
});

describe("the Grid shape planning off the Bun main thread", () => {
  // Measuring the Additive part searches no layout, so the answer is cheap.
  const shapeRequest: ShapeJobRequest = {
    job: "shapes",
    account: KNOWN,
    shapes: RESEARCH.shapes.slice(0, 4),
    offeredAgain: [],
    multiplier: 779.67,
    known: null,
    mayMeasure: true,
    layout: null,
  };

  test("answers as planning in place, and the thread plans nothing", async () => {
    const inPlace = shapeJobModule.planShapeJob(shapeRequest);
    const spy = spyOn(shapeJobModule, "planShapeJob");
    expect(
      await shapePlanning.answer(shapeRequest, createCancellationToken())
    ).toEqual(inPlace);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test("a stop ends the wait, and the next plan is answered", async () => {
    const token = createCancellationToken();
    const answer = shapePlanning.answer(shapeRequest, token);
    token.cancel();
    await expect(answer).rejects.toBeInstanceOf(OperationCancelledError);
    const job = await shapePlanning.answer(
      shapeRequest,
      createCancellationToken()
    );
    expect(job.moves).toHaveLength(2);
  });
});

test("the buys are planned off the thread, as in place", async () => {
  const input = {
    account: withFewFound(KNOWN),
    multiplier: MULTIPLIER,
    additiveMeasured: false,
    points: 3,
  };
  const inPlace = buyModule.planBuys(input);
  const spy = spyOn(buyModule, "planBuys");
  const buys = createBuyPlanning(options);
  try {
    expect(
      await buys.answer({ job: "buys", input }, createCancellationToken())
    ).toEqual(inPlace);
    expect(spy).not.toHaveBeenCalled();
  } finally {
    spy.mockRestore();
    buys.dispose();
  }
});

test("the Dashboard alerts' look at a Save is off the thread, as in place", async () => {
  const research = JSON.parse(sampleSave.data.Research) as number[][];
  research[2] = research[2]!.map((found, o) => (o < 11 ? found : 0));
  const request: ResearchLookRequest = {
    job: "look",
    text: JSON.stringify({
      ...sampleSave,
      data: { ...sampleSave.data, Research: JSON.stringify(research) },
    }),
    receivedAt: 1,
    now: 2,
    seen: { rate: null, additive: null, hidden: null, trip: null },
  };
  const inPlace = lookModule.researchLook(request);
  expect(inPlace.layout).not.toBeNull();
  const spies = [
    spyOn(lookModule, "researchLook"),
    spyOn(weekModule, "planWeek"),
    spyOn(parserModule, "parseResearch"),
  ];
  const alerts = createLookThread(options);
  try {
    expect(await alerts.answer(request, createCancellationToken())).toEqual(
      inPlace
    );
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }
    alerts.dispose();
  }
});
