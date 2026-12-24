// The `lenses` mode's planning off the Bun main thread (ADR 0014), checked
// without a clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import * as forecastModule from "../../../../shared/research/forecast";
import * as jobModule from "../../../../shared/research/lens-job";
import type { LensJobRequest } from "../../../../shared/research/lens-job";
import * as planModule from "../../../../shared/research/plan";
import * as shapeJobModule from "../../../../shared/research/shape-job";
import type { ShapeJobRequest } from "../../../../shared/research/shape-job";
import {
  KNOWN,
  MULTIPLIER,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import {
  createAutoPlanning,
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

describe("Research Auto's planning off the Bun main thread", () => {
  // Three Observations and three Lenses, so each plan is cheap.
  const account = {
    ...KNOWN,
    observations: KNOWN.observations.map((one, o) => ({
      ...one,
      found: o < 3,
    })),
    lenses: KNOWN.lenses.filter((_, i) => i % 5 === 0),
  };
  const token = createCancellationToken();
  const auto = createAutoPlanning(options, token);
  afterAll(() => auto.dispose());

  test("plans and forecasts as in place, and the thread does neither", async () => {
    const input = {
      account,
      multiplier: MULTIPLIER,
      additiveMeasured: true,
      shapes: [],
    };
    const ahead = { account, multiplier: MULTIPLIER, squares: KNOWN.squares };
    const plan = planModule.planJob(input);
    const forecast = forecastModule.forecastResearch(ahead);
    const spies = [
      spyOn(planModule, "planJob"),
      spyOn(forecastModule, "forecastResearch"),
    ];
    expect(await auto.plan(input)).toEqual(plan);
    expect(await auto.forecast(ahead)).toEqual(forecast);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
