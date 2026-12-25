// The Due list off the Bun main thread (#674, ADR 0014), checked without a clock
// (ADR 0043): spies count what the main thread parses and plans.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import * as constructionParser from "../../parsers/construction-save";
import * as researchParser from "../../parsers/research";
import * as constructionPlan from "../../shared/construction/plan";
import * as researchPlan from "../../shared/research/plan";
import { createCancellationToken } from "../utils/cancellation-token";
import { createDueListThread } from "./due-list-thread";
import { listRequest } from "./testing/facts";
import { workOutDueList } from "./work-out";

const lines: string[] = [];
const thread = createDueListThread({
  workerPath: new URL("../workers/due-list.worker.ts", import.meta.url),
  log: (_, message) => lines.push(message),
});
afterAll(() => thread.dispose());

/** What the calling thread did itself. */
const watched = () => {
  const spies = [
    spyOn(constructionParser, "parseConstructionSave"),
    spyOn(researchParser, "parseResearch"),
    spyOn(constructionPlan, "planCogs"),
    spyOn(researchPlan, "planJob"),
  ];
  return {
    calls: () => spies.map((spy) => spy.mock.calls.length),
    restore: () => {
      for (const spy of spies) {
        spy.mockRestore();
      }
    },
  };
};
const NONE = [0, 0, 0, 0];

describe("the Due list off the Bun main thread", () => {
  test("is the one worked out in place, and the thread parses and plans nothing", async () => {
    const request = listRequest();
    const here = workOutDueList(request);
    const spies = watched();
    expect(await thread.answer(request, createCancellationToken())).toEqual(
      here
    );
    expect(spies.calls()).toEqual(NONE);
    spies.restore();
    expect(lines).toEqual([]);
  });

  test("so is a plan", async () => {
    const { plans: _, ...facts } = listRequest();
    const spies = watched();
    const made = await thread.answer(
      { ...facts, ask: "plan", entryId: "research" },
      createCancellationToken()
    );
    expect(made.key).toBe(
      workOutDueList(listRequest()).find(({ id }) => id === "research")!
        .lacksPlan!
    );
    expect(made.answer).toMatchObject({ buys: {}, invest: {}, shapes: {} });
    expect(spies.calls()[3]).toBe(0);
    spies.restore();
  });

  test("nothing is worked out on the thread when the worker does not start", async () => {
    const spies = watched();
    const broken = createDueListThread({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: () => {},
    });
    await expect(
      broken.answer(listRequest(), createCancellationToken())
    ).rejects.toThrow();
    expect(spies.calls()).toEqual(NONE);
    spies.restore();
    broken.dispose();
  });
});
