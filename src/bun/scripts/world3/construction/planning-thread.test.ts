// The `board` mode's planning off the Bun main thread (ADR 0014), checked
// without a clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { ALL_JOBS } from "../../../../shared/construction/due";
import * as planModule from "../../../../shared/construction/plan";
import { constructionCogs } from "../../../../shared/construction/rules";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { lookJob, type LookRequest } from "./auto-look";
import { boardJob, type BoardRequest } from "./board-job";
import { createConstructionPlanning } from "./planning-thread";

const save = sampleConstruction();
const request: BoardRequest = {
  known: { save, layout: constructionCogs(save).layout },
  goal: "auto",
  given: null,
  // A few steps, so that the answer is cheap.
  steps: 400,
};
const here = boardJob(request);

const lines: string[] = [];
const planning = createConstructionPlanning({
  workerPath: new URL(
    "../../../workers/construction-planning.worker.ts",
    import.meta.url
  ),
  log: (_, msg) => lines.push(msg),
});
afterAll(() => planning.dispose());

describe("the Cog board planning off the Bun main thread", () => {
  test("answers as planning in place, and the thread plans nothing", async () => {
    const spy = spyOn(planModule, "planCogs");
    expect(await planning.answer(request, createCancellationToken())).toEqual(
      here
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(lines).toEqual([]);
  });

  test("the board mode leaves the player's Flags out of the weights", () => {
    const next = (flags: typeof save.flags, flagsStay: boolean) => {
      const spy = spyOn(planModule, "planCogs");
      const known = { ...request.known, save: { ...save, flags } };
      boardJob({ ...request, known, flagsStay });
      const plan = spy.mock.results[0]!.value as planModule.CogPlan;
      spy.mockRestore();
      return plan.measured!.next;
    };
    expect(next([], true)).toBeNull();
    expect(next([], false)).not.toBeNull();
  });

  test("so is the look of Construction Auto", async () => {
    const look: LookRequest = {
      ask: "look",
      save,
      layout: constructionCogs(save).layout,
      receivedAt: 0,
      trimmedSlots: 1,
      untouched: null,
      goal: "auto",
      switches: ALL_JOBS,
      now: 0,
      steps: 400,
    };
    const inPlace = lookJob(look);
    const spy = spyOn(planModule, "planCogs");
    expect(await planning.answer(look, createCancellationToken())).toEqual(
      inPlace
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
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
    const spy = spyOn(planModule, "planCogs");
    const broken = createConstructionPlanning({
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
