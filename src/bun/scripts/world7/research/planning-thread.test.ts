// The `lenses` mode's planning off the Bun main thread (ADR 0014), checked
// without a clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import * as jobModule from "../../../../shared/research/lens-job";
import type { LensJobRequest } from "../../../../shared/research/lens-job";
import {
  KNOWN,
  RESEARCH,
} from "../../../../shared/research/testing/known-account";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createResearchPlanning } from "./planning-thread";

const request: LensJobRequest = {
  account: KNOWN,
  lenses: RESEARCH.lenses,
  multiplier: 779.67,
  layout: null,
};
const here = jobModule.planLensJob(request);

const lines: string[] = [];
const planning = createResearchPlanning({
  workerPath: new URL(
    "../../../workers/research-planning.worker.ts",
    import.meta.url
  ),
  log: (_, msg) => lines.push(msg),
});
afterAll(() => planning.dispose());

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
