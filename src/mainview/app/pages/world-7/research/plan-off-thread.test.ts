// The page's plan without a worker (ADR 0014): it takes seconds, so it is
// refused, never made on the page's thread.
import { expect, spyOn, test } from "bun:test";
import * as buyModule from "@/shared/research/buy-plan";
import * as weekModule from "@/shared/research/week-plan";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import { readGlance } from "./glance";
import { createResearchPlanner } from "./plan-off-thread";

test("without a worker nothing is planned in place", async () => {
  const own = globalThis.Worker;
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const spies = [
    spyOn(weekModule, "planWeekLenses"),
    spyOn(weekModule, "planWeekShapes"),
    spyOn(buyModule, "planBuys"),
  ];
  globalThis.Worker = class {
    constructor() {
      throw new Error("no worker");
    }
  } as unknown as typeof Worker;
  const planner = createResearchPlanner();
  try {
    const { saved, shapePlaces } = readGlance(JSON.stringify(sampleSave))!;
    await expect(
      planner.ask({ account: saved!.account, shapes: shapePlaces })
    ).rejects.toBeInstanceOf(WorkerUnavailableError);
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  } finally {
    planner.dispose();
    globalThis.Worker = own;
    for (const spy of [warn, ...spies]) {
      spy.mockRestore();
    }
  }
});
