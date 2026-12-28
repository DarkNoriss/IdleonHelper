// "stop after this Cycle" while the Daily Auto asks for the Sushi Station's step (#753,
// ADR 0111): the real last Run, in the app of the Daily Auto's tests, whose
// Queue is wired as the app's own (`createAutosQueue`).

import { afterAll, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { endWithLastRun } from "../queue/last-run";
import { defineScript, isAutoMode } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import {
  advance,
  type App,
  AWAY,
  DAY_S,
  failed,
  HOUR,
  IDS,
  MINUTE,
  onDisk,
  startToday,
  useDataFolder,
} from "./testing/app";

const userData = mkdtempSync(join(tmpdir(), "stop-at-home-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: sushi } =
  await import("../scripts/world7/sushi-station/sushi-script");

useDataFolder();

/** Each Auto works for a second; a last Run is the Sushi Station's own. */
const start = async () => {
  const app = await startToday();
  const ran: string[] = [];
  app.engine.registerScripts(
    IDS.map((id) =>
      defineScript<unknown[], unknown>({
        id: `script.${id}`,
        name: id,
        isAuto: isAutoMode,
        startsOver: () => true,
        run: async (run) => {
          ran.push(`${id} ${String(run.args[0])}`);
          if (run.args[0] === "last") {
            return sushi.run(run);
          }
          await delay(1000, run.token);
          return { nextRunAt: Date.now() + HOUR, work: { kind: "done" } };
        },
      })
    )
  );
  return { app, ran };
};

test("a step that was asked for and did not start is skipped, as after a ×, and can be asked for again", async () => {
  const { app, ran } = await start();
  app.engine.pause();
  app.daily.setOn(true);
  await advance(100);
  expect(onDisk().day!.steps.bake!.state).toBe("asked");

  endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
  await advance(100);
  expect(app.step("bake").state).toBe("skipped");
  app.engine.resume();
  await advance(5000);
  expect(ran).toEqual(["bake last", "sweep auto", "paint auto"]);
  expect(app.step("bake").state).toBe("skipped");
  expect(app.state().plan).toBe("over");

  app.enqueue("bake");
  app.daily.runNow();
  await advance(5000);
  expect(app.step("bake").state).toBe("done");
});

test("a step whose Cycle froze after the press can be asked for again", async () => {
  const { app, ran } = await start();
  app.daily.setOn(true);
  await advance(500);
  expect(app.step("bake").state).toBe("now");

  endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
  // The last Run starts over in the place of the Cycle, with what it was
  // asked for.
  void app.engine.cutOff({ frozeAt: Date.now() });
  await advance(5000);
  expect(ran.slice(0, 2)).toEqual(["bake auto", "bake last"]);
  expect(onDisk().day!.steps.bake).toMatchObject({
    state: "failed",
    why: expect.stringContaining("stopped after this Cycle"),
    mayTryAgain: true,
  });
});

test("the button brings back a step whose last Run took the place of its Cycle, and its plan alone does not", async () => {
  const { app, ran } = await start();
  app.daily.runNow();
  await advance(500);
  const itemId = app.itemOf("bake");
  expect(app.daily.isBorrowed(itemId)).toBe(true);

  endWithLastRun(app.engine, itemId, ["last"]);
  void app.engine.cutOff({ frozeAt: Date.now() });
  await advance(MINUTE);
  app.save(2300, DAY_S - 2300);
  await advance(5000);
  expect(ran).toEqual(["bake auto", "bake last", "sweep auto", "paint auto"]);
  expect(app.autos()).toEqual([]);

  // The button is the player's word to bring it back.
  app.daily.runNow();
  await advance(5000);
  expect(ran.slice(4)).toEqual(["bake auto"]);
  expect(app.step("bake").state).toBe("done");
});

// ADR 0116: its Run found that another Auto has the character.
test.each<[string, (app: App) => void, string]>([
  ["the Daily Auto on", (app) => app.daily.setOn(true), "its Auto is off"],
  [
    "the button's plan",
    (app) => app.daily.runNow(),
    "its Auto was taken out of the Queue",
  ],
])(
  "with %s, a step that waits for its character is skipped, as after a ×: the last Run comes, and the plan goes on",
  async (_name, begin, why) => {
    const app = await startToday({
      ends: { bake: [AWAY] },
      worksFor: { sweep: MINUTE },
    });
    begin(app);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep"]);
    expect(app.step("bake")).toMatchObject({
      state: "waiting",
      againAt: expect.any(Number),
    });
    expect(app.held("bake")).toBe(true);

    endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
    // Past the time when it was to be asked for again.
    await advance(10 * MINUTE);
    expect(app.ran).toEqual(["bake", "sweep", "bake:last", "paint"]);
    expect(app.steps()).toEqual({
      bake: "skipped",
      sweep: "done",
      paint: "done",
    });
    expect(app.step("bake")).toMatchObject({
      why: expect.stringContaining(why),
      againAt: null,
    });
    expect(onDisk().day!.steps.bake!.failures).toBe(0);
    expect(app.autos()).not.toContain("bake");
    expect(app.daily.isPlaying()).toBe(false);
  }
);

describe("the button's plan does not put the Auto back", () => {
  test("that it borrowed and that waits after a part, by a later Save", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake").state).toBe("waiting");
    const itemId = app.itemOf("bake");
    expect(app.daily.isBorrowed(itemId)).toBe(true);

    endWithLastRun(app.engine, itemId, ["last"]);
    await advance(5000);
    await advance(16 * MINUTE);
    app.save(2300, DAY_S - 2300);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake:last"]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("that it borrowed, when it is stopped during its Cycle: the last Run comes, and the plan goes on", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    endWithLastRun(app.engine, app.itemOf("bake"), ["last"]);
    await advance(MINUTE);
    expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
  });

  test("that the player had started, when its step is still to come", async () => {
    const { app, ran } = await start();
    app.enqueue("paint");
    await advance(2000);
    ran.splice(0);
    app.daily.runNow();
    await advance(500);
    expect(app.step("bake").state).toBe("now");

    endWithLastRun(app.engine, app.itemOf("paint"), ["last"]);
    await advance(MINUTE);
    expect(ran).toEqual(["bake auto", "paint last", "sweep auto"]);
    expect(app.step("paint").state).toBe("skipped");
    expect(app.autos()).toEqual([]);
  });
});

// The Cycle is the Auto's own look: no plan asked for it (#772).
describe("a Cycle in progress that the plan did not ask for counts as the step's work", () => {
  /** The list does not hear that the Cycle did it before that has ended. */
  const startCycle = async (options: Parameters<typeof startToday>[0] = {}) => {
    const app = await startToday(options);
    const itemId = app.enqueue("bake");
    await advance(500);
    expect(app.ran).toEqual(["bake"]);
    const stopAtHome = () => endWithLastRun(app.engine, itemId, ["last"]);
    return { app, stopAtHome };
  };

  test("with the Daily Auto on: the step waits, and the next one comes after the last Run", async () => {
    const { app, stopAtHome } = await startCycle();
    app.says.bake = "not due";
    app.daily.setOn(true);
    stopAtHome();
    await advance(100);
    expect(app.step("bake")).toMatchObject({
      state: "next",
      why: expect.stringContaining("last Run"),
    });
    await advance(MINUTE);
    expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("one that failed leaves the step skipped, as its Auto is off", async () => {
    const { app, stopAtHome } = await startCycle({
      ends: { bake: [failed()] },
    });
    app.daily.setOn(true);
    stopAtHome();
    await advance(MINUTE);
    expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
    expect(app.step("bake")).toMatchObject({
      state: "skipped",
      why: expect.stringContaining("its Auto is off"),
    });
  });

  test("the button pressed after it borrows no Auto for a second Cycle", async () => {
    const { app, stopAtHome } = await startCycle();
    app.says.bake = "not due";
    stopAtHome();
    app.daily.runNow();
    await advance(MINUTE);
    expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("the Daily Auto turned on after it starts the Auto anew, which plays nothing before the last Run", async () => {
    const { app, stopAtHome } = await startCycle();
    app.says.bake = "not due";
    stopAtHome();
    app.daily.setOn(true);
    await advance(MINUTE);
    // Its own look may come once its step is over.
    expect(app.ran.slice(0, 4)).toEqual([
      "bake",
      "bake:last",
      "sweep",
      "paint",
    ]);
    expect(app.step("bake").state).toBe("nothingDue");
  });
});
