// The Due list off the Bun main thread (#674, ADR 0014), checked without a clock
// (ADR 0043): spies count what the main thread parses and plans.
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import sampleSave from "../../../docs/game-data/sample-save.json";
import * as constructionParser from "../../parsers/construction-save";
import * as mineheadParser from "../../parsers/minehead";
import * as constructionPlan from "../../shared/construction/plan";
import * as mineheadPlan from "../../shared/minehead/planning";
import { createCancellationToken } from "../utils/cancellation-token";
import { createDueListThread } from "./due-list-thread";
import { autoOn, listRequest, MINEHEAD, saveText } from "./testing/facts";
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
    spyOn(mineheadParser, "parseMinehead"),
    spyOn(constructionPlan, "planCogs"),
    spyOn(mineheadPlan, "answerMinehead"),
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
    // Minehead's buys are planned only with playing switched off, and only when
    // the Save says whether Jade Emporium bonus 45 is owned.
    const letters = Object.assign(Array(10).fill(0), { 9: "_abS" });
    const ninja = Object.assign(Array(103).fill(0), { 102: letters });
    const research = JSON.parse(sampleSave.data.Research) as number[][];
    // A late Opponent and no Mine Currency, so that the plan is a short one.
    research[7]![4] = 20;
    research[7]![5] = 0;
    const { plans: _, ...facts } = listRequest({
      text: saveText({
        Ninja: JSON.stringify(ninja),
        Research: JSON.stringify(research),
      }),
      autos: { [MINEHEAD]: autoOn({ play: false }) },
    });
    const { lacksPlan } = workOutDueList({
      ...facts,
      ask: "list",
      plans: {},
    }).find(({ id }) => id === "minehead")!;
    const spies = watched();
    const made = await thread.answer(
      { ...facts, ask: "plan", entryId: "minehead" },
      createCancellationToken()
    );
    expect(spies.calls()).toEqual(NONE);
    spies.restore();
    expect(made.key).toBe(lacksPlan!);
    expect(made.answer).toMatchObject({ buys: expect.any(Array) });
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
