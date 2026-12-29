// The Daily Auto on the real Queue engine, with made-up Scripts, entries, Saves
// and a clock (#675, user stories 46 to 48 of #669): which Runs were asked for,
// in what order, and what the day's record says.

import { describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { DueListState } from "../../shared/due-list";
import { DUE_TABLE } from "../due-list/table";
import {
  advance,
  type App,
  AWAY,
  DAY_S,
  type End,
  failed,
  file,
  HOUR,
  IDS,
  keptBake,
  MINUTE,
  onDisk,
  startApp,
  startToday,
  useDataFolder,
} from "./testing/app";

useDataFolder();

describe("the Daily plan", () => {
  test("plays each step once, in the order of the table, and each Auto then goes on by itself", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    expect(app.ran).toEqual(["bake"]);
    expect(app.steps()).toEqual({
      bake: "now",
      sweep: "next",
      paint: "waiting",
    });
    await advance(3000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
    expect(app.state().plan).toBe("over");

    await advance(HOUR + 5000);
    expect(app.ran).toHaveLength(6);
  });

  test("starts by the first Save of the next Game day, and once for it", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(5000);
    app.ran.splice(0);
    // Right before the reset, by clocks some seconds apart.
    app.save(DAY_S + 1, 3);
    await advance(5000);
    expect(app.ran).toEqual([]);

    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    app.save(DAY_S + 360, DAY_S - 360);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(onDisk().day).toMatchObject({ resetAt: 2 * DAY_S });
  });

  test("takes no reset that moved by an hour, with a clock that was set right, for another day's", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(5000);
    app.ran.splice(0);
    // The clock was 65 minutes behind, and the time left is what it was.
    app.save(DAY_S + 60, 3840);
    await advance(5000);
    expect(app.ran).toEqual([]);
    app.save(DAY_S + 4000, DAY_S - 100);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
  });

  test("counts nothing due as done, with the reason of the Run or of the list", async () => {
    const app = await startToday({
      ends: { sweep: [{ kind: "nothingDue", why: "the floor is clean" }] },
    });
    app.says.bake = "not due";
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    // Bake's own look comes last: its Auto was held until then.
    expect(app.ran).toEqual(["sweep", "paint", "bake"]);
    expect(app.step("bake")).toMatchObject({
      state: "nothingDue",
      why: "the list says not due",
    });
    expect(app.step("sweep")).toMatchObject({
      state: "nothingDue",
      why: "the floor is clean",
    });
  });

  test("skips a failed step with its reason and tries it once more after the last one", async () => {
    const app = await startToday({
      ends: { bake: [failed(), failed(), failed()] },
    });
    app.daily.setOn(true);
    await advance(1500);
    expect(app.step("bake")).toMatchObject({
      state: "failed",
      why: "a click was lost",
      isTriedAgain: true,
    });
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "bake"]);
    expect(app.step("bake")).toMatchObject({
      state: "failed",
      isTriedAgain: false,
    });
    expect(app.state().plan).toBe("over");
  });

  test("does not try again what says that it is not safe, on this Game day only", async () => {
    const app = await startToday({
      ends: { bake: [failed(false)], sweep: ["nothingSaid"] },
    });
    app.daily.setOn(true);
    await advance(5000);
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.steps()).toMatchObject({ bake: "failed", sweep: "failed" });
    expect(app.state().canRunNow).toBe(false);

    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(app.ran.slice(3)).toEqual(["bake", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("plays a step that says more today at the time it asked for, before the next; other items take their turns", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "moreToday", why: "the oven is full" }] },
    });
    app.daily.setOn(true);
    await advance(2000);
    expect(app.step("bake")).toMatchObject({
      state: "goesOn",
      why: "the oven is full",
      againAt: expect.any(Number),
    });
    app.enqueue("paint", "once");
    await advance(HOUR / 6 - 5000);
    expect(app.ran).toEqual(["bake", "paint:once"]);
    await advance(10_000);
    expect(app.ran).toEqual(["bake", "paint:once", "bake", "sweep", "paint"]);
  });

  test("holds an Auto's own looks until its own step has ended, and no longer", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "moreToday", why: "the oven is full" }] },
    });
    app.enqueue("sweep");
    app.daily.setOn(true);
    await advance(HOUR / 6 - 5000);
    expect(app.ran).toEqual(["bake"]);
    expect(app.autos().sort()).toEqual(["bake", "paint", "sweep"]);
  });

  test("cuts nothing off: an Auto at work ends first, and is not asked for on top", async () => {
    const app = startApp();
    app.enqueue("bake");
    app.save(1000, DAY_S);
    await advance(500);
    expect(app.ran).toEqual(["bake"]);
    app.save(1300, DAY_S - 300);
    app.daily.setOn(true);
    await advance(100);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    app.says.bake = "not due";
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("waits for a step that a freeze makes start over", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    void app.engine.cutOff({ frozeAt: Date.now() });
    await advance(5000);
    expect(app.ran).toEqual(["bake", "bake", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("skips a step whose Auto the player stopped, and goes on", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.engine.remove(app.itemOf("bake"));
    app.engine.remove(app.itemOf("sweep"));
    await advance(5000);
    expect(app.ran).toEqual(["bake", "paint"]);
    expect(app.steps()).toEqual({
      bake: "skipped",
      sweep: "skipped",
      paint: "done",
    });
    expect(app.autos()).toEqual(["paint"]);
  });

  test("goes on when a Run throws; its Auto is off then", async () => {
    const app = await startToday({ ends: { bake: ["throws"] } });
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.step("bake")).toMatchObject({
      state: "failed",
      why: "the game is gone",
      isTriedAgain: false,
    });
    expect(app.state()).toMatchObject({ plan: "over", canRunNow: false });
  });

  test("lets an Auto look by itself as soon as its own step has ended", async () => {
    const app = await startToday({
      ends: { sweep: [{ kind: "moreToday", why: "the bin is full" }] },
    });
    app.daily.setOn(true);
    await advance(3000);
    expect(app.step("sweep").state).toBe("goesOn");
    expect(IDS.map(app.held)).toEqual([false, true, true]);
  });

  test("lets go of an Auto that a freeze ended for good, and goes on", async () => {
    const app = await startToday({ startsOver: false });
    app.daily.setOn(true);
    await advance(500);
    expect(app.held("bake")).toBe(true);
    void app.engine.cutOff({ frozeAt: Date.now() });
    await advance(500);
    expect(app.autos()).not.toContain("bake");
    expect(app.step("bake").state).toBe("failed");
    expect(app.held("bake")).toBe(false);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.state().plan).toBe("over");
  });

  test("skips a step whose Auto is taken out after it was asked for and before it started", async () => {
    const app = await startToday();
    app.engine.pause();
    app.daily.setOn(true);
    await advance(100);
    expect(onDisk().day!.steps.bake!.state).toBe("asked");
    app.engine.remove(app.itemOf("bake"));
    await advance(100);
    expect(app.step("bake").state).toBe("skipped");
    expect(app.held("bake")).toBe(false);
    app.engine.resume();
    await advance(5000);
    expect(app.ran).toEqual(["sweep", "paint"]);
    expect(app.state().plan).toBe("over");
  });

  test("a new Game day with a step still open starts from the first step, and holds each Auto anew", async () => {
    const app = await startToday({
      ends: { sweep: [{ kind: "moreToday", why: "the bin is full" }] },
    });
    app.daily.setOn(true);
    await advance(3000);
    expect(app.step("sweep").state).toBe("goesOn");
    expect(IDS.map(app.held)).toEqual([false, true, true]);
    app.ran.splice(0);
    app.holdAnswers();
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(IDS.map(app.held)).toEqual([true, true, true]);
    expect(app.ran).toEqual([]);
    app.holdAnswers(false);
    app.tellList();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
    expect(IDS.map(app.held)).toEqual([false, false, false]);
  });

  test("a step whose Run took on none of its jobs is tried once more at the end", async () => {
    const app = await startToday({ ends: { sweep: [{ onlyJobs: [] }] } });
    app.daily.setOn(true);
    await advance(2500);
    expect(app.step("sweep")).toMatchObject({
      state: "failed",
      isTriedAgain: true,
    });
    await advance(8000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "sweep"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
  });

  test("a second try that does only what failed is no failure: a later Save closes the step", async () => {
    const app = await startToday({
      ends: { bake: [failed(), { onlyJobs: ["bread"] }] },
    });
    app.daily.setOn(true);
    await advance(10_000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "bake"]);
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "done",
      paint: "done",
    });
    expect(app.step("bake").why).toContain("a later Save");
    // By that Run, not by a Save.
    app.says.bake = "not due";
    app.byRun.add("bake");
    app.update();
    await advance(1000);
    expect(app.step("bake").state).toBe("waiting");
    // Nor by one that the list does not take for the Run's yet.
    await advance(MINUTE);
    app.save(1600, DAY_S - 1600);
    await advance(1000);
    expect(app.step("bake").state).toBe("waiting");
    expect(app.step("bake").why).toContain("a later Save");
    app.byRun.clear();
    app.save(1900, DAY_S - 1900);
    await advance(1000);
    expect(app.step("bake").state).toBe("nothingDue");
    expect(app.state().plan).toBe("over");
    expect(app.ran).toHaveLength(4);
  });

  test("a part without anything else of its Script is asked again by a later Save, 15 minutes later at the soonest", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    app.daily.setOn(true);
    await advance(5000);
    app.save(1900, DAY_S - 1900);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    await advance(15 * MINUTE);
    app.save(2800, DAY_S - 2800);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  const moreToday = { kind: "moreToday", why: "the oven is full" } as const;

  test("a step that did a part does not hold its Auto while another says more today, and a later Save closes it", async () => {
    const app = await startToday({
      ends: {
        bake: [{ onlyJobs: ["bread"] }],
        sweep: Array(20).fill(moreToday),
      },
    });
    app.daily.setOn(true);
    await advance(5 * MINUTE);
    expect(app.held("bake")).toBe(false);
    expect(app.steps()).toMatchObject({ bake: "waiting", sweep: "goesOn" });
    // What had no turn yet still is.
    expect(app.held("paint")).toBe(true);
    const plays = app.ran.filter((id) => id === "bake").length;
    // Its Auto comes back an hour after its Run.
    await advance(HOUR);
    expect(app.ran.filter((id) => id === "bake")).toHaveLength(plays + 1);
    expect(app.steps()).toMatchObject({ bake: "waiting", sweep: "goesOn" });
    app.says.bake = "not due";
    app.save(5300, DAY_S - 5300);
    await advance(1000);
    expect(app.steps()).toMatchObject({ bake: "nothingDue", sweep: "goesOn" });
  });

  test("nor does it after an app start, and it still waits for a later Save", async () => {
    const ends = {
      bake: [{ onlyJobs: ["bread"] }],
      sweep: Array(20).fill(moreToday),
    };
    const first = await startToday({ ends });
    first.daily.setOn(true);
    await advance(5 * MINUTE);
    first.crash();
    const app = startApp({ ends: { sweep: Array(20).fill(moreToday) } });
    app.holdAnswers();
    app.save(1600, DAY_S - 1600);
    await advance(10);
    app.save(1900, DAY_S - 1900);
    await advance(10);
    expect(app.held("bake")).toBe(false);
    expect(app.held("paint")).toBe(true);
    app.holdAnswers(false);
    app.update();
    await advance(6 * MINUTE);
    expect(app.held("bake")).toBe(false);
    expect(app.steps()).toMatchObject({ bake: "waiting", sweep: "goesOn" });
    expect(app.step("bake").why).toContain("a later Save");
  });

  /** By the app's own Due list: `bake` did a part, and the rest is done. */
  const startWithPart = async () => {
    const app = await startToday({
      hasRealList: true,
      ends: { bake: [{ onlyJobs: ["bread"] }] },
    });
    app.daily.setOn(true);
    await advance(HOUR / 60);
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "done",
      paint: "done",
    });
    return app;
  };

  test.each<[string, (app: App, before: number) => void]>([
    ["looks again at the Save it has", (app) => app.lookAgain()],
    [
      "gets the same game data once more, sent anew",
      (app) => app.save(1300, DAY_S - 1300, false, Date.now()),
    ],
    [
      "looks again as the switch of another job was turned off",
      (app) => {
        app.offs.add("bake");
        app.lookAgain();
      },
    ],
    [
      "gets a Save that was written before the Run",
      (app, before) => app.save(1310, DAY_S - 1310, false, before),
    ],
    [
      "gets a kept Save",
      (app) => app.save(1900, DAY_S - 1900, true, Date.now()),
    ],
  ])(
    "no Save from before a part closes its step, when the list %s",
    async (_, change) => {
      const before = Date.now();
      const app = await startWithPart();
      // It says so for a reason that is not the Save.
      app.says.bake = "not due";
      change(app, before);
      await advance(1000);
      expect(app.step("bake").state).toBe("waiting");
      app.save(2200, DAY_S - 2200, false, Date.now());
      await advance(1000);
      expect(app.step("bake").state).toBe("nothingDue");
    }
  );

  test("a Save that comes within 10 seconds of a part can be from before its end, and does not close the step", async () => {
    const app = await startToday({
      hasRealList: true,
      ends: { bake: [{ onlyJobs: ["bread"] }] },
    });
    app.daily.setOn(true);
    // Its Run ends after a second.
    await advance(9000);
    app.says.bake = "not due";
    app.save(1310, DAY_S - 1310);
    await advance(5000);
    expect(app.step("bake").state).toBe("waiting");
    app.save(1320, DAY_S - 1320);
    await advance(1000);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("a Run that fails after a part is tried once more, also when the list cannot tell", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }, failed()] },
    });
    app.daily.setOn(true);
    await advance(16 * MINUTE);
    app.save(2300, DAY_S - 2300);
    await advance(500);
    app.says.bake = "not known";
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake", "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("a part whose Auto was taken out does not hold it when it is back", async () => {
    const app = await startToday({
      ends: {
        bake: [{ onlyJobs: ["bread"] }],
        paint: Array(20).fill(moreToday),
      },
    });
    app.daily.setSwitch("paint", false);
    app.daily.setOn(true);
    await advance(5000);
    app.engine.remove(app.itemOf("bake"));
    await advance(16 * MINUTE);
    app.save(2300, DAY_S - 2300);
    await advance(1000);
    expect(app.step("bake").state).toBe("skipped");
    app.enqueue("paint");
    app.daily.setSwitch("paint", true);
    await advance(5000);
    app.enqueue("bake");
    app.daily.runNow();
    await advance(5000);
    expect(app.held("bake")).toBe(false);
    expect(app.steps()).toMatchObject({ bake: "next", paint: "goesOn" });
  });

  test("asks again after a part once the other item of that Script is gone", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    app.daily.setOn(true);
    await advance(500);
    const hunt = app.enqueue("bake", "hunt");
    app.block(true);
    await advance(5000);
    expect(app.step("bake").state).toBe("waiting");
    expect(app.step("bake").why).toContain("what else of its Script");
    app.engine.remove(hunt);
    app.block(false);
    app.engine.goOn();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "bake", "paint"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("starts no Auto that the player took out before the day was known", async () => {
    const app = startApp();
    app.daily.setOn(true);
    app.enqueue("bake");
    await advance(100);
    app.engine.remove(app.itemOf("bake"));
    app.ran.splice(0);
    app.save(1000, DAY_S - 1000);
    app.save(1300, DAY_S - 1300);
    await advance(5000);
    expect(app.ran).toEqual(["sweep", "paint"]);
    expect(app.step("bake").state).toBe("skipped");
  });
});

describe("the Due list", () => {
  test.each<[string, Partial<DueListState>]>([
    // As with a worker that hangs: that has no end of its own.
    ["is updating", { isUpdating: true }],
    ["is by a kept Save", { isKeptSave: true }],
    ["is being read", { kind: "reading" }],
    ["failed", { kind: "failed" }],
  ])(
    "decides nothing while it %s and lets the Autos go after 15 minutes; the next ready one decides",
    async (_, list) => {
      const app = await startToday();
      app.tellList(list);
      app.says.bake = "not due";
      app.holdAnswers();
      app.daily.setOn(true);
      await advance(14 * MINUTE);
      // One that failed holds no Auto; after that Run it is updating.
      expect(app.ran).toEqual(list.kind === "failed" ? ["bake"] : []);
      expect(app.state().problem).toBeNull();
      await advance(2 * MINUTE);
      // Their own looks: no step was asked for.
      expect(app.ran).toEqual([...IDS]);
      expect(app.state().problem).toBe("list-silent");
      expect(onDisk().day!.steps).toEqual({});
      expect(app.steps()).toEqual({
        bake: "next",
        sweep: "waiting",
        paint: "waiting",
      });
      app.ran.splice(0);
      app.holdAnswers(false);
      app.tellList();
      await advance(5000);
      expect(app.step("bake").state).toBe("nothingDue");
      expect(app.step("sweep").state).toBe("done");
      expect(app.ran).toEqual(["sweep", "paint"]);
      expect(app.state()).toMatchObject({ problem: null, plan: "over" });
    }
  );

  test("that waits for a Save that does not come lets the Autos go too, and a new Game day holds them again", async () => {
    const app = await startToday();
    app.says.bake = "not due";
    app.byRun.add("bake");
    app.update();
    app.daily.setOn(true);
    await advance(14 * MINUTE);
    expect(app.ran).toEqual([]);
    await advance(2 * MINUTE);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake").state).toBe("next");
    app.holdAnswers();
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(100);
    expect(app.state().problem).toBeNull();
    expect(IDS.map(app.held)).toEqual([true, true, true]);
  });

  test("that is silent once the plan is over is no problem of the plan", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(5000);
    app.holdAnswers();
    app.tellList({ isUpdating: true });
    await advance(HOUR / 2);
    expect(app.state()).toMatchObject({ plan: "over", problem: null });
  });

  test("that is silent lets no borrowed Auto look by itself", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "moreToday", why: "the oven is full" }] },
    });
    app.daily.runNow();
    await advance(2000);
    app.tellList({ isUpdating: true });
    app.holdAnswers();
    await advance(20 * MINUTE);
    expect(app.state().problem).toBe("list-silent");
    expect(app.autos()).toEqual(["bake"]);
    expect(app.ran).toEqual(["bake"]);
  });

  test("that comes back while an Auto that was let go plays its step does not ask for it on top", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "moreToday", why: "the oven is full" }] },
    });
    app.daily.setOn(true);
    await advance(2000);
    app.engine.remove(app.itemOf("sweep"));
    app.engine.remove(app.itemOf("paint"));
    app.tellList({ isUpdating: true });
    app.holdAnswers();
    await advance(15 * MINUTE + 500);
    expect(app.ran).toEqual(["bake", "bake"]);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    app.tellList();
    await advance(100);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    expect(onDisk().day!.steps.bake!.state).toBe("more");
    app.holdAnswers(false);
    await advance(5000);
    expect(app.step("bake").state).toBe("done");
  });

  test("of the app: a Run over the reset of a step that is due by when it was last done does not count for the new day", async () => {
    const app = startApp({ hasRealList: true, bakeIsOnceADay: true });
    // The reset is 3902 s after the first Save.
    app.save(1000, 3902);
    await advance(300_000);
    app.save(1300, 3602);
    await advance(500);
    app.daily.setOn(true);
    await advance(10_000);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake").state).toBe("done");
    app.ran.splice(0);
    // Its own look an hour later starts before the reset and ends after it.
    await advance(HOUR - 10_000 + 1200);
    expect(app.ran).toEqual(["bake"]);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    await advance(300_300);
    app.ran.splice(0);
    app.save(5202, DAY_S - 300);
    await advance(5000);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake").state).toBe("done");
  });

  test("ends no step by what a Run of its Auto did: that can be of the day before", async () => {
    const app = await startToday();
    app.says.bake = "not due";
    app.byRun.add("bake");
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual([]);
    expect(app.step("bake").state).toBe("next");
    app.byRun.clear();
    app.says.bake = "due";
    app.save(1600, DAY_S - 1600);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
  });

  test("of the app: plays the plan, once, by its answers", async () => {
    const app = await startToday({ hasRealList: true });
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
  });

  test("of the app: an own look over the reset does not end the new day's step", async () => {
    const app = await startToday({ hasRealList: true });
    app.daily.setOn(true);
    await advance(HOUR + 200);
    app.ran.splice(0);
    await advance(1000);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(app.ran).toEqual(["bake"]);
    expect(app.step("bake").state).toBe("next");
    await advance(300_000);
    app.save(DAY_S + 360, DAY_S - 360);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "bake", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("of the app: one that keeps failing holds no Auto, and a Save that comes again leaves the plan going", async () => {
    const app = await startToday({ hasRealList: true });
    app.worker.fails = true;
    app.save(1600, DAY_S - 1600);
    app.daily.setOn(true);
    await advance(1000);
    app.save(1900, DAY_S - 1900);
    await advance(5000);
    expect(app.ran).toEqual(expect.arrayContaining([...IDS]));
    app.ran.splice(0);
    app.worker.fails = false;
    app.save(2200, DAY_S - 2200);
    await advance(20);
    // The network is away for a moment.
    app.save(2200, DAY_S - 2200, true);
    app.save(2200, DAY_S - 2200);
    await advance(320_000);
    app.save(2500, DAY_S - 2500);
    await advance(10_000);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
  });

  test("that answers late after a Run holds the next step up", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.holdAnswers();
    await advance(10 * MINUTE);
    expect(app.ran).toEqual(["bake"]);
    app.says.sweep = "not due";
    app.tellList();
    await advance(500);
    expect(app.step("sweep").state).toBe("nothingDue");
    expect(app.ran).toEqual(["bake", "paint"]);
  });

  test("does not end a step as not due while something else of its Script is in the Queue", async () => {
    const app = await startToday();
    const hunt = app.enqueueLater("bake", "hunt", 3 * HOUR);
    app.says.bake = "not due";
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    expect(app.step("bake").state).toBe("waiting");
    expect(app.step("bake").why).toContain("what else of its Script");

    app.says.bake = "due";
    app.engine.remove(hunt);
    app.update();
    await advance(5000);
    expect(app.step("bake").state).toBe("done");
  });

  test("that cannot tell of a step holds it up to the next Save, then the plan passes it over until it can", async () => {
    const app = await startToday();
    app.says.bake = "not known";
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual([]);
    app.save(1600, DAY_S - 1600);
    await advance(2500);
    expect(app.ran.slice(0, 2)).toContain("sweep");
    expect(app.step("bake")).toMatchObject({
      state: "waiting",
      why: "not known: the list says not known",
    });
    await advance(3000);
    app.ran.splice(0);
    app.says.bake = "due";
    app.save(1900, DAY_S - 1900);
    await advance(1500);
    expect(app.ran).toEqual(["bake"]);
    expect(app.step("bake").state).toBe("done");
  });
});

describe("something else of a step's Script that stays in the Queue", () => {
  test("is not the step's work in progress while it runs: a step that is due is asked for meanwhile", async () => {
    const app = await startToday();
    app.enqueue("bake", "merge");
    await advance(500);
    app.daily.setOn(true);
    await advance(100);
    expect(app.engine.get().runningItem?.args).toEqual(["merge"]);
    expect(onDisk().day!.steps.bake!.state).toBe("asked");
    await advance(5000);
    expect(app.ran).toEqual(["bake:merge", "bake", "sweep", "paint"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("does not block the plan: the later steps play, and the step reads waiting to the end of the day", async () => {
    const app = await startToday();
    app.enqueueLater("bake", "hunt", 24 * HOUR);
    app.says.bake = "not due";
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "done",
      paint: "done",
    });
    // Its turn came: its Auto may look by itself.
    expect(app.held("bake")).toBe(false);
    await advance(5 * HOUR);
    expect(app.step("bake")).toMatchObject({ state: "waiting" });
    expect(app.step("bake").why).toContain("what else of its Script");
    expect(app.state().plan).toBe("playing");

    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(onDisk().day).toMatchObject({ resetAt: 2 * DAY_S });
    expect(app.steps()).toMatchObject({ sweep: "done", paint: "done" });
  });

  test("nor when the step failed before and is to be tried once more", async () => {
    const app = await startToday({ ends: { bake: [failed()] } });
    app.daily.setOn(true);
    await advance(500);
    const hunt = app.enqueueLater("bake", "hunt", 24 * HOUR);
    app.says.bake = "not due";
    await advance(5000);
    expect(app.steps()).toEqual({
      bake: "failed",
      sweep: "done",
      paint: "done",
    });
    app.engine.remove(hunt);
    await advance(1000);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("does not drop the button's plan while other steps are there to play", async () => {
    const app = await startToday({
      worksFor: { sweep: 20 * MINUTE, paint: 20 * MINUTE },
    });
    const hunt = app.enqueueLater("bake", "hunt", 24 * HOUR);
    app.says.bake = "not due";
    app.update();
    app.daily.runNow();
    await advance(45 * MINUTE);
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "done",
      paint: "done",
    });
    expect(app.state()).toMatchObject({ plan: "playing", problem: null });
    // Only that step is left, for half an hour.
    await advance(30 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    expect(app.engine.get().queue.map(({ itemId }) => itemId)).toEqual([hunt]);
  });

  /** Every Run does a part, and a Save has the step due every 5 minutes. */
  const startPartly = async (): Promise<App> => {
    const app = await startToday({
      ends: { bake: Array(50).fill({ onlyJobs: ["bread"] }) },
    });
    app.enqueueLater("bake", "hunt", 24 * HOUR);
    return app;
  };
  const saveEach5Minutes = async (app: App, hours: number): Promise<void> => {
    for (let clock = 1600; clock < 1600 + hours * 3600; clock += 300) {
      app.save(clock, DAY_S - clock);
      await advance(5 * MINUTE);
    }
  };
  /** How often a Run of the plan for `bake` started. */
  const playsOfBake = ({ states }: App): number =>
    states
      .map(({ steps }) => steps.find(({ id }) => id === "bake")!.state)
      .filter((state, i, all) => state === "now" && all[i - 1] !== "now")
      .length;

  test("the button's plan ends though each Run of the step does a part", async () => {
    const app = await startPartly();
    app.daily.runNow();
    await advance(5000);
    expect(app.steps()).toMatchObject({ sweep: "done", paint: "done" });
    const from = 1600;
    for (let clock = from; clock < from + 1800; clock += 300) {
      app.save(clock, DAY_S - clock);
      await advance(5 * MINUTE);
    }
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    await saveEach5Minutes(app, 3);
    expect(playsOfBake(app)).toBeGreaterThan(1);
    expect(playsOfBake(app)).toBeLessThanOrEqual(3);
    expect(app.autos()).toEqual(["bake"]);
  });

  test("the daily plan asks such a step 3 times and leaves it for the day", async () => {
    const app = await startPartly();
    app.daily.setOn(true);
    await saveEach5Minutes(app, 3);
    expect(playsOfBake(app)).toBe(3);
    expect(app.step("bake")).toMatchObject({
      state: "failed",
      isTriedAgain: false,
    });
    expect(app.step("bake").why).toContain("left for today");
    expect(app.state()).toMatchObject({ plan: "over", canRunNow: false });
    expect(onDisk().day!.steps.bake).toMatchObject({ parts: 3 });
  });

  test("also with nothing else of its Script in the Queue", async () => {
    const app = await startToday({
      ends: { bake: Array(50).fill({ onlyJobs: ["bread"] }) },
    });
    app.daily.setOn(true);
    await saveEach5Minutes(app, 3);
    expect(playsOfBake(app)).toBe(3);
    expect(app.step("bake").why).toContain("left for today");
    expect(app.state()).toMatchObject({ plan: "over", canRunNow: false });
  });

  test("a step that did a part is asked again when a later Save has it due, and not on and on", async () => {
    const part = { onlyJobs: ["bread"] };
    const app = await startToday({ ends: { bake: [part, part, part] } });
    app.daily.setOn(true);
    await advance(500);
    app.enqueueLater("bake", "hunt", 24 * HOUR);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    await advance(16 * MINUTE);
    app.update();
    await advance(5000);
    // By the same Save as before.
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    app.save(2300, DAY_S - 2300);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "bake"]);
    await advance(5 * MINUTE);
    app.save(2600, DAY_S - 2600);
    await advance(5000);
    expect(app.ran).toHaveLength(4);
    expect(app.step("bake").state).toBe("waiting");
  });
});

describe("the button", () => {
  test("plays today once with the Daily Auto off, leaves it off, and takes out the Autos it put in", async () => {
    const app = await startToday({ ends: { bake: [failed()] } });
    app.enqueue("sweep");
    await advance(2000);
    app.ran.splice(0);
    app.daily.runNow();
    await advance(1500);
    expect(app.state()).toMatchObject({ isOn: false, plan: "playing" });
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "bake"]);
    expect(app.state()).toMatchObject({
      isOn: false,
      plan: "off",
      canRunNow: false,
    });
    expect(app.autos()).toEqual(["sweep"]);

    app.daily.runNow();
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(100);
    app.ran.splice(0);
    await advance(5000);
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "waiting",
      paint: "waiting",
    });
  });

  test("plays what failed or was skipped, and nothing that is done", async () => {
    const app = await startToday({
      ends: { bake: [failed(), failed()] },
    });
    app.daily.setOn(true);
    await advance(6000);
    expect(app.state().canRunNow).toBe(true);
    app.ran.splice(0);
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(["bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("is dropped when no step could be asked for within half an hour, though the day is known", async () => {
    const app = await startToday({ knowsArgs: false });
    app.daily.runNow();
    await advance(29 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "playing", problem: null });
    await advance(2 * MINUTE);
    expect(app.state()).toMatchObject({
      plan: "off",
      problem: "button-late",
      canRunNow: true,
    });
    app.settingsCome();
    await advance(HOUR);
    expect(app.ran).toEqual([]);
    expect(app.autos()).toEqual([]);

    app.daily.runNow();
    await advance(100);
    expect(app.state().problem).toBeNull();
    await advance(5000);
    expect(app.ran).toEqual([...IDS]);
  });

  test("so too with a list that never tells", async () => {
    const app = await startToday();
    app.tellList({ isUpdating: true });
    app.daily.runNow();
    await advance(31 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    app.tellList();
    await advance(5000);
    expect(app.ran).toEqual([]);
  });

  test.each<[string, (app: App) => void, (app: App) => void]>([
    ["Blocked", (app) => app.block(true), (app) => app.unblock()],
    ["paused", (app) => app.engine.pause(), (app) => app.engine.resume()],
  ])(
    "starts no Run of its plan after 30 minutes on a %s Queue, though it was asked for",
    async (_, stop, goOn) => {
      const app = await startToday();
      stop(app);
      app.daily.runNow();
      await advance(29 * MINUTE);
      expect(app.step("bake").state).toBe("next");
      expect(app.state()).toMatchObject({ plan: "playing", problem: null });
      await advance(31 * MINUTE);
      expect(app.state()).toMatchObject({
        plan: "off",
        problem: "button-late",
        canRunNow: true,
      });
      expect(app.autos()).toEqual([]);
      goOn(app);
      await advance(HOUR);
      expect(app.ran).toEqual([]);

      app.daily.runNow();
      await advance(5000);
      expect(app.ran).toEqual([...IDS]);
    }
  );

  test("nor when a Run of it was stopped by a pause and would come again", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.engine.pause();
    await advance(HOUR);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    app.engine.resume();
    await advance(HOUR);
    expect(app.ran).toEqual(["bake"]);
    expect(app.autos()).toEqual([]);
  });

  test("pressed again after clear all, it lets a Run in progress end, however long that takes", async () => {
    const app = await startToday({ worksFor: { bake: 45 * MINUTE } });
    app.daily.runNow();
    await advance(500);
    app.engine.clear();
    await advance(500);
    app.daily.runNow();
    await advance(40 * MINUTE);
    expect(app.step("bake").state).toBe("now");
    expect(app.state()).toMatchObject({ plan: "playing", problem: null });
    await advance(6 * MINUTE);
    expect(app.ran).toEqual([...IDS]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
    expect(app.autos()).toEqual([]);
  });

  test("nor when the list goes silent after the first step", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.holdAnswers();
    await advance(HOUR);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    app.holdAnswers(false);
    app.tellList();
    await advance(HOUR);
    expect(app.ran).toEqual(["bake"]);
  });

  test("counts the 30 minutes of a step that goes on from the time it asked for", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "moreToday", why: "the oven is full" }] },
    });
    app.daily.runNow();
    await advance(2000);
    app.engine.pause();
    await advance(39 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "playing", problem: null });
    await advance(2 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    expect(app.autos()).toEqual([]);
    app.engine.resume();
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(["bake", ...IDS]);
  });

  test("ends within four hours of the press, though a step goes on and on", async () => {
    const app = await startToday({
      ends: {
        bake: Array(100).fill({ kind: "moreToday", why: "the oven is full" }),
      },
    });
    app.daily.runNow();
    await advance(3.9 * HOUR);
    expect(app.state()).toMatchObject({ plan: "playing", problem: null });
    await advance(0.2 * HOUR);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    expect(app.autos()).toEqual([]);
    app.ran.splice(0);
    await advance(2 * HOUR);
    expect(app.ran).toEqual([]);
  });

  test("ends with a sign-out: the next Save can be another account's", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.saves.put(null, { fromCache: false });
    await advance(2000);
    app.save(5000, DAY_S - 5000);
    app.save(5300, DAY_S - 5300);
    await advance(MINUTE);
    expect(app.ran).toEqual(["bake"]);
    expect(app.state().plan).toBe("off");
    expect(app.autos()).toEqual([]);
  });

  test("a step that waits in line at the reset is taken back: it was for the day before", async () => {
    const app = await startToday(
      { worksFor: { paint: 20 * MINUTE } },
      DAY_S - 600
    );
    app.enqueue("paint", "clean");
    await advance(100);
    app.daily.runNow();
    await advance(100);
    expect(app.step("bake").state).toBe("next");
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(HOUR);
    expect(app.ran).toEqual(["paint:clean"]);
    expect(app.state().plan).toBe("off");
    expect(app.autos()).toEqual([]);
  });

  test("dropped, it leaves the player's own Auto in the Queue, with its own time", async () => {
    const app = await startToday();
    app.enqueue("bake");
    await advance(2000);
    app.block(true);
    app.daily.runNow();
    await advance(31 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    app.unblock();
    await advance(5000);
    expect(app.ran).toEqual(["bake"]);
    await advance(HOUR / 2);
    expect(app.ran).toEqual(["bake", "bake"]);
    expect(app.autos()).toEqual(["bake"]);
  });

  test("waits half an hour for a Save, and no longer", async () => {
    const app = startApp();
    app.daily.runNow();
    expect(app.state().plan).toBe("waitsForSave");
    await advance(HOUR);
    expect(app.state()).toMatchObject({
      plan: "off",
      problem: "button-late",
      canRunNow: true,
    });
    app.save(1000, DAY_S - 1000);
    app.save(1300, DAY_S - 1300);
    await advance(5000);
    expect(app.ran).toEqual([]);
  });

  test("puts no further Auto in after clear all", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.engine.clear();
    await advance(5000);
    expect(app.ran).toEqual(["bake"]);
    expect(app.autos()).toEqual([]);
  });

  test("leaves no Auto of its own on after an app that died", async () => {
    const first = await startToday();
    first.daily.runNow();
    await advance(500);
    expect(first.autos()).toEqual(["bake"]);
    first.crash();
    const second = await startToday();
    await advance(5000);
    expect(second.autos()).toEqual([]);
    expect(second.ran).toEqual([]);
  });

  test("a kept day with a step the app has no more goes on without it", async () => {
    const first = await startToday();
    first.daily.setOn(true);
    await advance(500);
    first.crash();
    const kept = onDisk();
    const { bake } = kept.day!.steps;
    writeFileSync(
      file(),
      JSON.stringify({
        ...kept,
        switches: { ...kept.switches, research: true },
        day: {
          ...kept.day,
          steps: { ...kept.day!.steps, research: { ...bake, state: "asked" } },
        },
      })
    );
    const second = await startToday();
    await advance(20_000);
    expect(second.state()).toMatchObject({ problem: null, plan: "over" });
    expect(second.steps()).toEqual({
      bake: "done",
      sweep: "done",
      paint: "done",
    });
    expect(second.ran).not.toContain("research");
  });

  // #821: the Sushi Station had a step and an Auto (ADR 0119).
  test.each([true, false])(
    "a file from when the Sushi Station had its step loads, and the plan goes on without it (its switch: %p)",
    async (isSwitchedOn) => {
      const SUSHI = "world7.sushiStation.sushi";
      expect(DUE_TABLE.map(({ id }) => id)).not.toContain("sushi");
      const first = await startToday();
      first.daily.setOn(true);
      await advance(500);
      first.crash();
      const kept = onDisk();
      const { bake } = kept.day!.steps;
      writeFileSync(
        file(),
        JSON.stringify({
          ...kept,
          switches: { ...kept.switches, sushi: isSwitchedOn },
          toStart: [...kept.toStart, SUSHI],
          day: {
            ...kept.day,
            steps: { ...kept.day!.steps, sushi: { ...bake, state: "playing" } },
          },
        })
      );
      const second = await startToday();
      await advance(20_000);
      expect(second.state()).toMatchObject({
        isOn: true,
        problem: null,
        plan: "over",
      });
      expect(second.steps()).toEqual({
        bake: "done",
        sweep: "done",
        paint: "done",
      });
      expect(second.ran).not.toContain("sushi");
      expect(second.autos()).not.toContain(SUSHI);
      // The next app start reads what this one wrote.
      second.crash();
      const third = await startToday();
      expect(third.state()).toMatchObject({ isOn: true, problem: null });
    }
  );

  test("nor when what the Daily Auto kept does not read by then", async () => {
    const first = await startToday();
    first.daily.runNow();
    await advance(500);
    expect(first.autos()).toEqual(["bake"]);
    first.crash();
    writeFileSync(file(), "{");
    const second = await startToday();
    await advance(HOUR);
    expect(second.state().problem).toBe("unreadable");
    expect(second.autos()).toEqual([]);
    expect(second.ran).toEqual([]);
  });

  test("a borrowed Auto is the player's once the Daily Auto is turned on, also over an app start", async () => {
    const first = await startToday();
    first.daily.runNow();
    await advance(500);
    expect(keptBake()).toBeUndefined();
    first.daily.setOn(true);
    expect(keptBake()).toMatchObject({ isOn: true });
    first.crash();
    writeFileSync(file(), "{");
    const second = await startToday();
    expect(second.autos()).toContain("bake");
  });

  test("but not one whose step is off by then: that is taken out after its Run", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.daily.setSwitch("bake", false);
    app.daily.setOn(true);
    expect(keptBake()).toBeUndefined();
    await advance(5000);
    expect(app.ran).toEqual([...IDS]);
    expect(app.autos().sort()).toEqual(["paint", "sweep"]);
  });

  test("unless the step is switched on again before that", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.daily.setSwitch("bake", false);
    app.daily.setOn(true);
    app.daily.setSwitch("bake", true);
    expect(keptBake()).toMatchObject({ isOn: true });
    await advance(5000);
    expect(app.autos().sort()).toEqual(["bake", "paint", "sweep"]);
  });

  test.each<[string, End[]]>([
    ["×", []],
    ["a throw", ["throws"]],
  ])(
    "gives back only the item it put in, when that one leaves first by %s",
    async (way, bake) => {
      const app = await startToday({ ends: { bake } });
      app.daily.runNow();
      await advance(500);
      const borrowed = app.itemOf("bake");
      const mine = app.enqueue("bake");
      expect(keptBake()).toMatchObject({ itemId: mine, isOn: true });
      if (way === "×") {
        app.engine.remove(borrowed);
      }
      await advance(10_000);
      expect(app.state().plan).toBe("off");
      expect(app.engine.get().queue.map(({ itemId }) => itemId)).toEqual([
        mine,
      ]);
      expect(app.held("bake")).toBe(false);
      expect(keptBake()).toMatchObject({ itemId: mine, isOn: true });
    }
  );

  test("turned on beside a second Auto of the player's, it leaves one of them", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    const mine = app.enqueue("bake");
    app.daily.setOn(true);
    await advance(5000);
    expect(
      app.engine
        .get()
        .queue.filter(({ scriptName }) => scriptName === "bake")
        .map(({ itemId }) => itemId)
    ).toEqual([mine]);
  });

  test("× on a borrowed Auto turns the player's off that went with the backend", async () => {
    const first = await startToday({ ends: { bake: ["throws"] } });
    first.loseBackend();
    first.enqueue("bake");
    await advance(2000);
    first.loseBackend(false);
    first.enqueue("sweep");
    await advance(2000);
    // Another item of the Script is not its Auto.
    first.engine.remove(first.enqueue("bake", "hunt"));
    first.daily.runNow();
    await advance(500);
    expect(keptBake()).toMatchObject({ isOn: true });
    first.engine.remove(first.itemOf("bake"));
    expect(keptBake()).toMatchObject({ isOn: false });
    first.crash();
    expect((await startToday({}, 2000)).autos()).toEqual(["sweep"]);
  });

  test("borrowing leaves an Auto of the player's as kept that went with the backend", async () => {
    const first = await startToday({ ends: { bake: ["throws"] } });
    first.loseBackend();
    first.enqueue("bake");
    await advance(2000);
    first.loseBackend(false);
    expect(first.autos()).toEqual([]);
    const before = keptBake();
    expect(before).toMatchObject({ isOn: true });
    first.daily.runNow();
    await advance(500);
    expect(first.engine.get().runningItem?.scriptName).toBe("bake");
    expect(keptBake()).toEqual(before!);
    await advance(5000);
    expect(first.ran).toEqual(["bake", ...IDS]);
    expect(first.autos()).toEqual([]);
    expect(keptBake()).toEqual(before!);
    first.crash();
    expect((await startToday({}, 2000)).autos()).toEqual(["bake"]);
  });
});

describe("safety", () => {
  test("it is off by default, and so is a new entry: nothing is asked for", async () => {
    const app = await startToday();
    await advance(HOUR);
    expect(app.state().isOn).toBe(false);
    expect(app.ran).toEqual([]);
    expect(app.autos()).toEqual([]);

    app.crash();
    const other = await startToday({ startsOn: false });
    other.daily.setOn(true);
    other.daily.runNow();
    await advance(HOUR);
    expect(other.ran).toEqual([]);
    expect(other.autos()).toEqual([]);
    expect(other.step("bake").state).toBe("off");
  });

  test("a step whose switch is off is never asked, and its Auto is not started; the switch is kept", async () => {
    const app = await startToday();
    app.daily.setSwitch("sweep", false);
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "paint"]);
    expect(app.autos().sort()).toEqual(["bake", "paint"]);
    app.crash();

    const second = await startToday({}, DAY_S + 100);
    await advance(5000);
    expect(second.step("sweep")).toMatchObject({ isOn: false, state: "off" });
    expect(second.ran).toEqual(["bake", "paint"]);
  });

  /** Every Auto in the Queue has the settings of its page. */
  const settingsOf = (app: ReturnType<typeof startApp>) =>
    app.engine.get().queue.map(({ args }) => args[1]);

  test("turned on, it starts no Auto before the window has told its settings, and holds none meanwhile", async () => {
    const app = await startToday({ knowsArgs: false });
    app.enqueue("paint");
    app.daily.setOn(true);
    await advance(HOUR / 2);
    expect(app.autos()).toEqual(["paint"]);
    // Its own look: it is not held.
    expect(app.ran).toEqual(["paint"]);
    expect(app.step("bake")).toMatchObject({ state: "next" });
    expect(app.step("bake").why).toContain("settings of its Auto");

    app.settingsCome();
    await advance(10);
    expect(settingsOf(app)).toEqual(
      expect.arrayContaining([{ of: "script.bake" }, { of: "script.sweep" }])
    );
    await advance(5000);
    expect(app.ran).toEqual(["paint", "bake", "sweep", "paint"]);
  });

  test("nor does the button, with the Daily Auto off", async () => {
    const app = await startToday({ knowsArgs: false });
    app.daily.runNow();
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([]);
    expect(app.autos()).toEqual([]);
    expect(app.step("bake").why).toContain("settings of its Auto");

    app.settingsCome();
    await advance(10);
    expect(settingsOf(app)).toEqual([{ of: "script.bake" }]);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
    expect(app.autos()).toEqual([]);
  });

  test("nor does an app start that brings the plan back", async () => {
    const first = startApp({ knowsArgs: false });
    first.daily.setOn(true);
    first.crash();
    const second = await startToday({ knowsArgs: false });
    await advance(HOUR / 2);
    expect(second.state().isOn).toBe(true);
    expect(second.ran).toEqual([]);
    expect(second.autos()).toEqual([]);

    second.settingsCome();
    await advance(5000);
    expect(second.ran).toEqual(["bake", "sweep", "paint"]);
    expect(settingsOf(second)).toEqual(
      expect.arrayContaining(IDS.map((id) => ({ of: `script.${id}` })))
    );
  });

  test("a paused Queue starts nothing, and the plan goes on after the resume", async () => {
    const app = await startToday();
    app.engine.pause();
    app.daily.setOn(true);
    await advance(HOUR);
    expect(app.ran).toEqual([]);
    app.engine.resume();
    await advance(500);
    app.engine.pause();
    await advance(HOUR);
    expect(app.ran).toEqual(["bake"]);
    app.engine.resume();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "bake", "sweep", "paint"]);
  });

  test("a Blocked Queue starts nothing", async () => {
    const app = await startToday();
    app.block(true);
    app.daily.setOn(true);
    await advance(HOUR);
    expect(app.ran).toEqual([]);
    app.block(false);
    app.engine.goOn();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
  });

  test("an app that does not own its data folder plays no plan and keeps nothing", async () => {
    const first = await startToday();
    first.daily.setOn(true);
    await advance(5000);
    const before = readFileSync(file(), "utf8");
    const second = await startToday({}, DAY_S + 100);
    second.daily.setOn(false);
    second.daily.setOn(true);
    second.daily.runNow();
    await advance(5000);
    expect(second.ran).toEqual([]);
    expect(second.state()).toMatchObject({
      isOn: false,
      problem: "other-app",
      canRunNow: false,
      steps: [],
    });
    expect(readFileSync(file(), "utf8")).toBe(before);
  });

  test("no step is asked for twice in one Game day over an app start, and the plan goes on where it was", async () => {
    const first = await startToday();
    first.daily.setOn(true);
    await advance(1500);
    expect(first.ran).toEqual(["bake", "sweep"]);
    first.crash();

    const second = await startToday({}, 2000);
    // Its Autos came back; none looks by itself before its step.
    await advance(500);
    expect(second.state().isOn).toBe(true);
    expect(second.step("bake").state).toBe("done");
    expect(second.step("sweep")).toMatchObject({ state: "failed" });
    await advance(10_000);
    const asked = second.states.flatMap(({ steps }) =>
      steps.filter(({ state }) => state === "now").map(({ id }) => id)
    );
    expect(asked).not.toContain("bake");
    expect(second.steps()).toEqual({
      bake: "done",
      sweep: "done",
      paint: "done",
    });
    second.crash();

    const third = await startToday({}, 3000);
    await advance(10_000);
    expect(
      third.states.flatMap(({ steps }) =>
        steps.filter(({ state }) => state === "now" || state === "next")
      )
    ).toEqual([]);
  });

  test("over an app start a step that goes on goes on, and what may not be tried again is not", async () => {
    const first = await startToday({
      ends: {
        bake: [failed(false)],
        sweep: [failed(), failed()],
        paint: [{ kind: "moreToday", why: "it dries" }],
      },
    });
    first.daily.setOn(true);
    await advance(5000);
    expect(first.step("paint").state).toBe("goesOn");
    first.crash();
    const second = await startToday(
      // The first is for its Auto's own look, which its failure let go.
      { ends: { sweep: [failed(), failed()] } },
      2000
    );
    await advance(HOUR / 3);
    const played = second.states.flatMap(({ steps }) =>
      steps.filter(({ state }) => state === "now").map(({ id }) => id)
    );
    expect(new Set(played)).toEqual(new Set(["sweep", "paint"]));
    expect(second.steps()).toEqual({
      bake: "failed",
      sweep: "failed",
      paint: "done",
    });
    second.crash();
    const third = await startToday({}, 3000);
    await advance(HOUR / 3);
    expect(
      third.states.flatMap(({ steps }) =>
        steps.filter(({ state }) => state === "now")
      )
    ).toEqual([]);
  });

  test("a step that was asked for and did not start is asked for again after an app start", async () => {
    const first = await startToday();
    first.engine.pause();
    first.daily.setOn(true);
    await advance(10);
    expect(onDisk().day!.steps.bake!.state).toBe("asked");
    first.crash();
    const second = await startToday({}, 2000);
    second.engine.resume();
    await advance(5000);
    expect(second.ran).toEqual(["bake", "sweep", "paint"]);
  });

  test("a cached Save and one from before the app start start no plan", async () => {
    const first = await startToday();
    first.daily.setOn(true);
    await advance(5000);
    first.crash();

    const app = startApp();
    app.save(DAY_S + 50, DAY_S - 50, true);
    app.daily.runNow();
    await advance(HOUR / 6);
    app.save(DAY_S + 100, DAY_S - 100);
    await advance(HOUR / 6);
    expect(app.ran).toEqual([]);
    expect(app.state()).toMatchObject({
      plan: "waitsForSave",
      isDayKnown: false,
    });
    app.save(DAY_S + 400, DAY_S - 400);
    await advance(5000);
    expect(app.ran).toEqual(["bake", "sweep", "paint"]);
  });

  test("after a sign-out nothing more is asked for", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.saves.put(null, { fromCache: false });
    await advance(5000);
    expect(app.ran.filter((id) => id === "bake")).toHaveLength(1);
    expect(app.step("sweep").state).not.toBe("done");
    expect(app.state().plan).toBe("waitsForSave");
  });

  test("after panic it is off, also after an app start", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.engine.stopAll();
    await advance(HOUR);
    expect(app.ran).toEqual(["bake"]);
    expect(app.autos()).toEqual([]);
    expect(app.state()).toMatchObject({ isOn: false, plan: "off" });
    app.crash();
    const second = await startToday({}, DAY_S + 100);
    await advance(HOUR);
    expect(second.ran).toEqual([]);
    expect(second.state().isOn).toBe(false);
  });

  test("panic ends a plan by the button too", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.engine.stopAll();
    await advance(HOUR);
    expect(app.ran).toEqual(["bake"]);
    expect(app.autos()).toEqual([]);
  });

  test.each<[string, (app: App) => void]>([
    ["the Daily Auto is turned off", (app) => app.daily.setOn(false)],
    ["its switch is", (app) => app.daily.setSwitch("sweep", false)],
    ["the player signs out", (app) => app.daily.signedOut()],
  ])("a step that waits in line is taken back when %s", async (_, turnOff) => {
    const app = await startToday({ worksFor: { paint: 10 * MINUTE } });
    app.says.bake = "not due";
    app.update();
    app.enqueue("sweep");
    await advance(2000);
    app.ran.splice(0);
    const own = app.engine
      .get()
      .queue.find(({ scriptName }) => scriptName === "sweep")!.nextRunAt;
    app.enqueue("paint", "clean");
    await advance(100);
    app.daily.setOn(true);
    await advance(100);
    expect(app.step("sweep").state).toBe("next");
    turnOff(app);
    await advance(100);
    const { nextRunAt } = app.engine
      .get()
      .queue.find(({ scriptName }) => scriptName === "sweep")!;
    expect(nextRunAt).toBe(own);
    await advance(15 * MINUTE);
    expect(app.ran).not.toContain("sweep");
  });

  test.each<[string, (app: App) => void]>([
    ["the Daily Auto is turned off", (app) => app.daily.setOn(false)],
    ["its switch is", (app) => app.daily.setSwitch("bake", false)],
    ["the player signs out", (app) => app.daily.signedOut()],
  ])(
    "a step that a pause stopped does not come again when %s",
    async (_, turnOff) => {
      const app = await startToday();
      app.daily.setOn(true);
      await advance(500);
      app.engine.pause();
      await advance(100);
      expect(app.step("bake").why).toContain("the pause stopped it");
      turnOff(app);
      await advance(100);
      const before = app.states.length;
      app.engine.resume();
      await advance(5000);
      // Its Auto goes on by itself, as after any pause; the plan has no part in
      // it.
      const after = app.states.slice(before);
      const states = after.map(
        ({ steps }) => steps.find(({ id }) => id === "bake")!.state
      );
      expect(states).not.toContain("now");
      expect(states).not.toContain("done");
      expect(app.step("bake").why ?? "").not.toContain("plays again");
    }
  );

  test("a step whose Run is in progress ends and is recorded, though the Daily Auto is turned off", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.daily.setOn(false);
    await advance(2000);
    expect(app.step("bake").state).toBe("done");
    expect(app.step("sweep").state).toBe("waiting");
  });

  test("turned off, it asks for nothing more; the Autos go on by themselves", async () => {
    const app = await startToday();
    app.daily.setOn(true);
    await advance(500);
    app.daily.setOn(false);
    await advance(5000);
    expect(app.steps()).toEqual({
      bake: "done",
      sweep: "waiting",
      paint: "waiting",
    });
    // Each looks by itself at once, and again an hour later.
    expect(app.ran).toEqual([...IDS]);
    await advance(HOUR);
    expect(app.ran).toEqual([...IDS, ...IDS]);
    expect(
      app.states.flatMap(({ steps }) =>
        steps.filter(({ id, state }) => id !== "bake" && state === "now")
      )
    ).toEqual([]);
  });

  test("a step is asked for only once the disk has it, and no Auto is held for a record that cannot be written", async () => {
    const app = await startToday();
    // A folder in the file's place refuses each write.
    mkdirSync(`${file()}.new`);
    app.daily.setOn(true);
    await advance(100);
    expect(app.state().problem).toBe("not-kept");
    expect(app.steps().bake).not.toBe("now");
    const own = app.enqueue("bake");
    await advance(500);
    expect(app.engine.get().runningItem?.itemId).toBe(own);
    rmSync(`${file()}.new`, { recursive: true });
    await advance(10_000);
    expect(app.state()).toMatchObject({ problem: null, plan: "over" });
  });

  test("what does not read turns it off and is put aside", async () => {
    writeFileSync(file(), '{"version":1,"isOn":true}');
    const app = await startToday();
    await advance(5000);
    expect(app.ran).toEqual([]);
    expect(app.state()).toMatchObject({ isOn: false, problem: "unreadable" });
    expect(readFileSync(`${file()}.unreadable`, "utf8")).toContain("isOn");
  });
});

describe("whether the day's plan is still playing (#758)", () => {
  test("no Run is followed by its own next one until the plan is over", async () => {
    const app = await startToday();
    const HELD = "the Daily plan is not over";
    expect(app.daily.isPlaying()).toBe(false);
    app.daily.setOn(true);
    expect(app.daily.isPlaying()).toBe(true);
    await advance(MINUTE);
    // The last step too: it was the plan's Run.
    expect(app.beforeNext).toEqual(IDS.map((id) => [id, HELD]));
    expect(app.state().plan).toBe("over");
    expect(app.daily.isPlaying()).toBe(false);
    // Then an Auto's own Run is.
    app.beforeNext.length = 0;
    await advance(HOUR);
    expect(app.beforeNext.at(-1)).toEqual(["paint", null]);
  });

  test("turned on, it is before the Save that tells of the day", () => {
    const app = startApp();
    app.daily.setOn(true);
    expect(app.daily.isPlaying()).toBe(true);
    app.daily.setOn(false);
    expect(app.daily.isPlaying()).toBe(false);
  });

  /** Every other step is over by then. */
  const onlyBakeIsLeft = (app: App): void => {
    expect(app.steps()).toEqual({
      bake: "waiting",
      sweep: "done",
      paint: "done",
    });
    expect(app.daily.isPlaying()).toBe(true);
  };

  test("a step that waits behind another item of its Script counts", async () => {
    const app = await startToday();
    app.says.bake = "not due";
    app.enqueueLater("bake", "once", HOUR);
    app.update();
    await advance(10);
    app.daily.setOn(true);
    await advance(MINUTE);
    onlyBakeIsLeft(app);
  });

  test("a step that waits for a Save after a part counts", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["dough"] }] } });
    app.daily.setOn(true);
    await advance(MINUTE);
    onlyBakeIsLeft(app);
  });
});

describe("the character stays away between two Runs of an Auto (#758)", () => {
  /** The day's plan is played, `bake` is off as a step, and its Auto goes on
   *  by itself with the character away between its Runs. */
  const duringStay = async (hasRealList: boolean) => {
    const app = await startToday({ bakeStays: true, hasRealList });
    app.daily.setSwitch("bake", false);
    app.enqueue("bake");
    app.daily.setOn(true);
    await advance(10 * MINUTE);
    expect(app.steps()).toEqual({ bake: "off", sweep: "done", paint: "done" });
    expect(app.isAway()).toBe(true);
    app.ran.length = 0;
    return app;
  };

  test.each([
    ["made-up", false],
    ["app's own", true],
  ])(
    "a new day's Save that comes then costs no step its tries, by the %s list",
    async (_name, hasRealList) => {
      const app = await duringStay(hasRealList);
      app.save(DAY_S + 100, DAY_S - 100);
      await advance(30_000);
      expect(app.isAway()).toBe(true);
      // Each asked once, and none of them given up.
      expect(app.ran).toEqual(["sweep", "paint"]);
      expect(app.daily.isPlaying()).toBe(true);
      await advance(6 * MINUTE);
      expect(app.steps()).toEqual({
        bake: "off",
        sweep: "done",
        paint: "done",
      });
      // `bake` came home for them.
      expect(app.ran.slice(0, 5)).toEqual([
        "sweep",
        "paint",
        "bake",
        "sweep",
        "paint",
      ]);
    }
  );

  test("the button's plan keeps its Autos and plays the steps after it", async () => {
    const app = await startToday({ bakeStays: true });
    app.daily.setSwitch("bake", false);
    app.enqueue("bake");
    await advance(30_000);
    expect(app.isAway()).toBe(true);
    app.daily.runNow();
    await advance(30_000);
    expect(app.isAway()).toBe(true);
    expect(app.autos().toSorted()).toEqual(["bake", "paint", "sweep"]);
    await advance(6 * MINUTE);
    expect(app.steps()).toEqual({ bake: "off", sweep: "done", paint: "done" });
    expect(app.autos()).toEqual(["bake"]);
  });

  test("the other steps go on meanwhile, and it is asked for again when its Run said", async () => {
    const app = await startToday({ ends: { bake: [AWAY] } });
    app.daily.setOn(true);
    await advance(MINUTE);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake")).toMatchObject({
      state: "waiting",
      why: expect.stringContaining("took the character"),
      againAt: expect.any(Number),
    });
    expect(app.held("bake")).toBe(true);
    expect(app.daily.isPlaying()).toBe(true);
    await advance(3 * MINUTE);
    expect(app.ran).toEqual([...IDS]);
    await advance(2 * MINUTE);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake")).toMatchObject({ state: "done", againAt: null });
    expect(app.daily.isPlaying()).toBe(false);
  });

  test("also over an app start", async () => {
    const app = await startToday({ ends: { bake: [AWAY] } });
    app.daily.setOn(true);
    await advance(MINUTE);
    app.crash();
    const next = await startToday({}, 2000);
    await advance(MINUTE);
    // The others are over and look by themselves.
    expect(next.ran).toEqual(["sweep", "paint"]);
    expect(next.steps().bake).toBe("waiting");
    await advance(4 * MINUTE);
    expect(next.ran).toEqual(["sweep", "paint", "bake"]);
    expect(next.steps().bake).toBe("done");
  });

  test("an ordinary failure still counts, before and after it", async () => {
    const app = await startToday({
      ends: { bake: [failed(), AWAY, failed()] },
    });
    app.daily.setOn(true);
    await advance(MINUTE);
    // The one more try met the character away.
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(onDisk().day?.steps.bake).toMatchObject({
      state: "waiting",
      failures: 1,
    });
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([...IDS, "bake", "bake"]);
    expect(onDisk().day?.steps.bake).toMatchObject({
      state: "failed",
      failures: 2,
    });
  });

  test("a step whose Auto is taken out meanwhile does not hold the plan open", async () => {
    const app = await startToday({ ends: { bake: [AWAY] } });
    app.daily.setOn(true);
    await advance(MINUTE);
    app.engine.remove(app.itemOf("bake"));
    await advance(MINUTE);
    expect(app.steps().bake).toBe("skipped");
    expect(app.daily.isPlaying()).toBe(false);
  });

  test("the button's plan does not put back an Auto that the player took out meanwhile", async () => {
    const app = await startToday({ ends: { bake: [AWAY] } });
    app.daily.runNow();
    await advance(MINUTE);
    expect(app.step("bake").againAt).not.toBeNull();
    app.engine.remove(app.itemOf("bake"));
    await advance(10 * MINUTE);
    expect(app.ran).toEqual([...IDS]);
    expect(app.step("bake")).toMatchObject({
      state: "skipped",
      why: expect.stringContaining("its Auto was taken out of the Queue"),
      againAt: null,
    });
    expect(app.autos()).toEqual([]);
    // Asked for anew it comes back.
    app.daily.runNow();
    await advance(MINUTE);
    expect(app.ran).toEqual([...IDS, "bake"]);
  });

  test("the button's plan ends 4 hours after the press, however often it was away", async () => {
    const app = await startToday({
      ends: { bake: Array.from({ length: 100 }, () => AWAY) },
    });
    app.daily.runNow();
    await advance(4 * HOUR - 6 * MINUTE);
    expect(app.autos()).toEqual(["bake"]);
    expect(app.step("bake").againAt).not.toBeNull();
    const asks = app.ran.length;
    expect(asks).toBeGreaterThan(40);
    await advance(10 * MINUTE);
    expect(app.autos()).toEqual([]);
    expect(app.state().problem).toBe("button-late");
    const last = app.ran.length;
    await advance(2 * HOUR);
    expect(app.ran).toHaveLength(last);
    expect(app.step("bake")).toMatchObject({ state: "waiting", againAt: null });
  });

  test("turned off, the page does not say that it is asked for again", async () => {
    const app = await startToday({ ends: { bake: [AWAY] }, awayMinutes: 50 });
    app.daily.setOn(true);
    await advance(MINUTE);
    expect(app.step("bake").againAt).not.toBeNull();
    app.daily.setOn(false);
    expect(app.step("bake")).toMatchObject({ state: "waiting", againAt: null });
  });

  const turnOff = (app: App): void => app.daily.setOn(false);
  test.each<[string, (app: App) => void, (app: App) => void]>([
    ["the button", turnOff, (app) => app.daily.runNow()],
    ["turning it on", turnOff, (app) => app.daily.setOn(true)],
    [
      "switching the step on",
      (app) => app.daily.setSwitch("bake", false),
      (app) => app.daily.setSwitch("bake", true),
    ],
  ])(
    "%s asks at once for a step that still waited",
    async (_name, stop, press) => {
      const app = await startToday({ ends: { bake: [AWAY] }, awayMinutes: 50 });
      app.daily.setOn(true);
      await advance(MINUTE);
      stop(app);
      await advance(MINUTE);
      expect(app.ran).toEqual([...IDS]);
      press(app);
      await advance(MINUTE);
      expect(app.ran).toEqual([...IDS, "bake"]);
      expect(app.step("bake").state).toBe("done");
    }
  );

  test("after a part of the step: the part still counts, and its Auto is held", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["dough"] }, AWAY] },
    });
    app.daily.setOn(true);
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([...IDS]);
    const { endedAt } = onDisk().day!.steps.bake!;
    // A later Save still has it due.
    app.save(3000, DAY_S - 3000);
    await advance(MINUTE);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(onDisk().day?.steps.bake).toMatchObject({
      state: "waiting",
      parts: 1,
      failures: 0,
      againAt: expect.any(Number),
      endedAt,
    });
    expect(app.held("bake")).toBe(true);
    await advance(5 * MINUTE);
    expect(app.ran).toEqual([...IDS, "bake", "bake"]);
    expect(onDisk().day?.steps.bake).toMatchObject({ state: "done", parts: 1 });
  });
});

describe("an Auto that the player takes out stays out (#760, #762)", () => {
  /** The Auto of `bake`, not what else of its Script is in the Queue. */
  const autoOfBake = (app: App) =>
    app.engine
      .get()
      .queue.find((i) => i.scriptName === "bake" && i.args[0] === "auto");

  test("the button's plan does not put it back after a part, by a later Save", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("waiting");
    // Only the one that waits is still borrowed.
    expect(app.autos()).toEqual(["bake"]);
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(16 * MINUTE);
    expect(app.autos()).toEqual([]);
    app.save(2300, DAY_S - 2300);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.autos()).toEqual([]);
    expect(app.step("bake")).toMatchObject({
      state: "skipped",
      why: "its Auto was taken out of the Queue; run today's now again to play it",
    });
    // The button is the player's word to bring it back.
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("nor once the other item of its Script has left the Queue", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    const hunt = app.enqueueLater("bake", "hunt", 24 * HOUR);
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("waiting");
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(1000);
    expect(app.ran).toEqual(IDS.slice());
    app.engine.remove(hunt);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.autos()).toEqual([]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("nor does the Daily Auto when it is on, for an Auto that the player had started", async () => {
    const app = await startToday({
      ends: { bake: [{ kind: "done" }, { onlyJobs: ["bread"] }] },
    });
    app.enqueue("bake");
    await advance(2000);
    app.ran.splice(0);
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("waiting");
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(16 * MINUTE);
    app.save(2300, DAY_S - 2300);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.autos()).toEqual(["sweep", "paint"]);
    expect(app.step("bake")).toMatchObject({
      state: "skipped",
      why: "its Auto is off; turn the Daily Auto off and on, or start it on its page and then run today's now",
    });
  });

  /** 16 minutes later a Save still has the step due. */
  const comesDueAnew = async (app: App): Promise<void> => {
    await advance(16 * MINUTE);
    app.save(2300, DAY_S - 2300);
    await advance(5000);
  };
  const startPart = async (options: Parameters<typeof startToday>[0] = {}) => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
      ...options,
    });
    app.daily.runNow();
    await advance(5000);
    expect(app.step("bake").state).toBe("waiting");
    expect(app.ran.at(0)).toBe("bake");
    return app;
  };

  test("nor when it was taken out after the Script had returned and before its Run had ended", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
      checkTakes: 2000,
    });
    app.daily.runNow();
    await advance(1500);
    app.engine.remove(autoOfBake(app)!.itemId);
    expect(app.step("bake").state).toBe("now");
    await advance(MINUTE);
    // It ended as completed, with its part.
    expect(onDisk().day!.steps.bake).toMatchObject({ parts: 1 });
    await comesDueAnew(app);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.autos()).toEqual([]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("the button's plan keeps the Auto it put in, and asks it for the rest by a later Save", async () => {
    const app = await startPart();
    const { itemId } = autoOfBake(app)!;
    await advance(MINUTE);
    expect(autoOfBake(app)!.itemId).toBe(itemId);
    await comesDueAnew(app);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("a step switched off in its Run gives the Auto back at the end, and comes back when it is switched on", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
      worksFor: { sweep: 5 * MINUTE },
    });
    app.daily.runNow();
    await advance(500);
    app.daily.setSwitch("bake", false);
    await advance(5000);
    expect(app.autos()).not.toContain("bake");
    app.daily.setSwitch("bake", true);
    await comesDueAnew(app);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("with the Daily Auto on, its page alone does not bring the step back, and the button then does", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
    });
    app.daily.setOn(true);
    await advance(5000);
    app.engine.remove(autoOfBake(app)!.itemId);
    await comesDueAnew(app);
    expect(app.step("bake").state).toBe("skipped");
    expect(app.state().canRunNow).toBe(false);
    app.enqueue("bake");
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("skipped");
    expect(app.state().canRunNow).toBe(true);
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake", "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("switching the step on after it was skipped brings it back", async () => {
    // The last step is still to come after the skip, and keeps the plan going.
    const app = await startPart({
      worksFor: { sweep: MINUTE, paint: 20 * MINUTE },
    });
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(2 * MINUTE);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("skipped");
    app.daily.setSwitch("bake", false);
    app.daily.setSwitch("bake", true);
    await advance(20 * MINUTE);
    expect(app.step("bake").state).toBe("waiting");
    app.save(2600, DAY_S - 2600);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("one that a dropped plan gave back comes with the next press", async () => {
    const app = await startPart();
    await advance(31 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    expect(app.autos()).toEqual([]);
    app.daily.runNow();
    await advance(5000);
    expect(app.step("bake").state).toBe("waiting");
    app.save(3200, DAY_S - 3200);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test("so does one that was given back as its step was switched off, once that is on again", async () => {
    const app = await startPart({ worksFor: { paint: 20 * MINUTE } });
    app.daily.setSwitch("bake", false);
    await advance(5 * MINUTE);
    expect(app.autos()).toEqual(["paint"]);
    app.daily.setSwitch("bake", true);
    await advance(16 * MINUTE);
    expect(app.step("bake").state).toBe("waiting");
    app.save(2300, DAY_S - 2300);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.step("bake").state).toBe("done");
  });

  test.each([
    ["before", 0],
    ["after", 1000],
  ])(
    "turning the Daily Auto on %s the step was skipped brings it back, also when its settings come later",
    async (when, wait) => {
      const app = await startToday({
        knowsArgs: false,
        ends: { bake: [{ kind: "done" }, { onlyJobs: ["bread"] }] },
      });
      app.enqueue("bake");
      await advance(2000);
      app.daily.runNow();
      await advance(5000);
      expect(app.ran).toEqual(["bake", "bake"]);
      app.engine.remove(autoOfBake(app)!.itemId);
      if (wait > 0) {
        await advance(wait);
      }
      expect(app.step("bake").state).toBe(
        when === "after" ? "skipped" : "waiting"
      );
      app.daily.setOn(true);
      await advance(5000);
      expect(app.step("bake").state).not.toBe("skipped");
      app.settingsCome();
      await comesDueAnew(app);
      // Its own look, which its step does not hold after a part, and the rest.
      expect(app.ran).toEqual([
        "bake",
        "bake",
        ...IDS.slice(1),
        "bake",
        "bake",
      ]);
      expect(app.step("bake").state).toBe("done");
    }
  );

  test("a press while its Auto is still there does not bring it back after that", async () => {
    const app = await startPart({ worksFor: { sweep: 5 * MINUTE } });
    app.daily.runNow();
    app.engine.remove(autoOfBake(app)!.itemId);
    await comesDueAnew(app);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("skipped");
  });

  test("nor does switching another step on", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
      worksFor: { sweep: 5 * MINUTE },
    });
    app.daily.setSwitch("paint", false);
    app.daily.runNow();
    await advance(5000);
    app.engine.remove(autoOfBake(app)!.itemId);
    app.daily.setSwitch("paint", true);
    await comesDueAnew(app);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("skipped");
  });

  test("nor does it come back when the player started it again and took it out again", async () => {
    const app = await startPart();
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(1000);
    app.daily.runNow();
    await advance(1000);
    expect(app.step("bake").state).toBe("waiting");
    app.enqueue("bake");
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake"]);
    app.engine.remove(autoOfBake(app)!.itemId);
    await comesDueAnew(app);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.autos()).toEqual([]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("one that is still there waits on for the later Save", async () => {
    const app = await startPart();
    await advance(5 * MINUTE);
    app.says.bake = "not due";
    app.update();
    await advance(1000);
    expect(app.step("bake").state).toBe("waiting");
    expect(app.autos()).toEqual(["bake"]);
    app.save(1900, DAY_S - 1900);
    await advance(5000);
    expect(app.ran).toEqual(IDS.slice());
    expect(app.step("bake").state).toBe("nothingDue");
    expect(app.autos()).toEqual([]);
  });

  test("the player's own, before its step's first Run: the button's plan plays the others, and a new press brings it back", async () => {
    const app = await startToday();
    app.enqueue("sweep");
    await advance(2000);
    app.ran.splice(0);
    app.daily.runNow();
    await advance(500);
    app.engine.remove(app.itemOf("sweep"));
    await advance(5000);
    expect(app.ran).toEqual(["bake", "paint"]);
    expect(app.autos()).toEqual([]);
    expect(app.step("sweep")).toMatchObject({
      state: "skipped",
      why: "its Auto was taken out of the Queue; run today's now again to play it",
    });
    expect(app.state()).toMatchObject({ plan: "off", problem: null });
    app.daily.runNow();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "paint", "sweep"]);
    expect(app.step("sweep").state).toBe("done");
  });

  test("a borrowed one before its step's first Run", async () => {
    const app = await startToday();
    app.block(true);
    app.daily.runNow();
    await advance(100);
    expect(app.autos()).toEqual(["bake"]);
    app.engine.remove(app.itemOf("bake"));
    app.unblock();
    await advance(5000);
    expect(app.ran).toEqual(["sweep", "paint"]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("after an app start, by a press and a × before the first Save", async () => {
    const first = await startToday();
    first.enqueue("bake");
    await advance(2000);
    first.crash();
    const app = startApp();
    expect(app.autos()).toEqual(["bake"]);
    app.daily.runNow();
    app.engine.remove(app.itemOf("bake"));
    app.save(1600, DAY_S - 1600);
    await advance(10);
    app.save(1900, DAY_S - 1900);
    await advance(5000);
    expect(app.ran).toEqual(["sweep", "paint"]);
    expect(app.step("bake").state).toBe("skipped");
  });

  test("a step that is done stays done", async () => {
    const app = await startToday();
    app.enqueue("bake");
    await advance(2000);
    app.daily.runNow();
    await advance(1500);
    expect(app.step("bake").state).toBe("done");
    app.engine.remove(app.itemOf("bake"));
    await advance(5000);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
  });

  test("a step that is switched off still reads off", async () => {
    const app = await startToday();
    app.enqueue("sweep");
    await advance(2000);
    app.daily.setSwitch("sweep", false);
    app.daily.runNow();
    await advance(500);
    app.engine.remove(app.itemOf("sweep"));
    await advance(5000);
    expect(app.steps()).toEqual({ bake: "done", sweep: "off", paint: "done" });
  });

  test("with the Daily Auto on, a step whose Auto is out is decided at its turn", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }] },
    });
    app.daily.setOn(true);
    await advance(5000);
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(MINUTE);
    expect(app.step("bake").state).toBe("waiting");
    app.says.bake = "not due";
    app.save(1900, DAY_S - 1900);
    await advance(5000);
    expect(app.step("bake").state).toBe("nothingDue");
  });

  test("one that a failed look took out is not the player's ×", async () => {
    const app = await startPart({
      ends: { bake: [{ onlyJobs: ["bread"] }, "throws"] },
      worksFor: { sweep: MINUTE, paint: 20 * MINUTE },
    });
    app.engine.remove(autoOfBake(app)!.itemId);
    await advance(1000);
    // The player starts it again, and its own look fails.
    app.enqueue("bake");
    await advance(25 * MINUTE);
    expect(app.ran).toEqual([...IDS, "bake"]);
    expect(app.autos()).toEqual([]);
    expect(app.step("bake").state).toBe("waiting");
    app.save(2900, DAY_S - 2900);
    await advance(5000);
    expect(app.ran).toEqual([...IDS, "bake", "bake"]);
    expect(app.step("bake").state).toBe("done");
  });
});

// As "stop at home" does it (#753): new args make the item no Auto's, and it
// runs once more right after the Run in progress.
describe("a borrowed Auto that is told to run once more and end", () => {
  const endWithLastRun = (app: App): void => {
    const itemId = app.itemOf("bake");
    expect(app.engine.updateArgs(itemId, ["last"])).toBe(true);
    expect(app.engine.runNext(itemId)).toBe(true);
  };
  /** The button's plan plays `bake`, which is told so in that Run. */
  const startAndEnd = async (options: Parameters<typeof startToday>[0]) => {
    const app = await startToday(options);
    app.daily.runNow();
    await advance(500);
    expect(app.step("bake").state).toBe("now");
    endWithLastRun(app);
    return app;
  };

  test.each<[string, End, "done" | "failed", number]>([
    ["did its work", { kind: "done" }, "done", 0],
    ["failed for good", failed(false), "failed", 1],
  ])(
    "plays that last Run when its step %s, and the plan goes on beside it",
    async (_, end, state, failures) => {
      const app = await startAndEnd({ ends: { bake: [end] } });
      await advance(1000);
      expect(app.ran).toEqual(["bake", "bake:last"]);
      expect(app.engine.get().runningItem?.scriptName).toBe("bake");
      expect(app.step("sweep").state).toBe("next");
      const { bake } = onDisk().day!.steps;
      expect(bake).toMatchObject({ state, failures });
      await advance(5000);
      expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
      // The last Run said nothing of the step.
      expect(onDisk().day!.steps.bake).toEqual(bake!);
      expect(app.steps()).toEqual({
        bake: state,
        sweep: "done",
        paint: "done",
      });
      expect(app.state()).toMatchObject({ plan: "off", problem: null });
      expect(app.autos()).toEqual([]);
      expect(keptBake()).toBeUndefined();
    }
  );

  test("plays it also when the plan is dropped at the end of its step's Run", async () => {
    const app = await startAndEnd({ worksFor: { bake: 5 * HOUR } });
    await advance(5 * HOUR);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    expect(app.ran).toEqual(["bake", "bake:last"]);
    await advance(5 * HOUR);
    expect(app.ran).toEqual(["bake", "bake:last"]);
    expect(app.step("bake").state).toBe("done");
    expect(app.autos()).toEqual([]);
  });

  test("plays it also when the plan is dropped while it waits in line", async () => {
    const app = await startAndEnd({});
    app.block(true);
    await advance(31 * MINUTE);
    expect(app.state()).toMatchObject({ plan: "off", problem: "button-late" });
    // The Auto of the next step is given back as ever.
    expect(app.autos()).toEqual(["bake"]);
    app.unblock();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "bake:last"]);
    expect(app.autos()).toEqual([]);
  });

  test.each<[string, End, object]>([
    ["is done", { kind: "done" }, { state: "done", failures: 0 }],
    ["failed for good", failed(false), { state: "failed", failures: 1 }],
    ["did a part", { onlyJobs: ["bread"] }, { state: "waiting", parts: 1 }],
  ])(
    "its last Run counts as no Run, failure or part of a step that %s, also when the game freezes under it",
    async (_, end, record) => {
      const app = await startAndEnd({
        ends: { bake: [end] },
        startsOver: false,
      });
      app.says.bake = "not due";
      await advance(1000);
      expect(app.ran).toEqual(["bake", "bake:last"]);
      const before = onDisk().day!.steps.bake!;
      expect(before).toMatchObject(record);
      void app.engine.cutOff({ frozeAt: Date.now() });
      await advance(5000);
      expect(app.ran).toEqual(["bake", "bake:last", "sweep", "paint"]);
      expect(onDisk().day!.steps.bake).toEqual(before);
      expect(app.autos()).toEqual([]);
    }
  );

  test("the plan asks for its next step before that last Run has played", async () => {
    const app = await startAndEnd({});
    app.block(true);
    await advance(1000);
    expect(app.ran).toEqual(["bake"]);
    expect(app.step("sweep").state).toBe("next");
    expect(app.autos()).toEqual(["sweep", "bake"]);
    app.unblock();
    await advance(5000);
    // What was asked for last goes first.
    expect(app.ran).toEqual(["bake", "sweep", "bake:last", "paint"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
    expect(app.autos()).toEqual([]);
  });

  test("is not brought back when the app dies in its last Run", async () => {
    const first = await startAndEnd({});
    await advance(1000);
    expect(first.ran).toEqual(["bake", "bake:last"]);
    expect(keptBake()).toBeUndefined();
    first.crash();
    const second = await startToday();
    await advance(5000);
    expect(second.autos()).toEqual([]);
    expect(second.ran).toEqual([]);
  });

  test("but one that only got new settings is still an Auto, and is given back", async () => {
    const app = await startToday();
    app.daily.runNow();
    await advance(500);
    app.engine.updateArgs(app.itemOf("bake"), ["auto", { of: "a new one" }]);
    await advance(1000);
    expect(app.autos()).toEqual(["sweep"]);
    await advance(5000);
    expect(app.ran).toEqual([...IDS]);
    expect(app.autos()).toEqual([]);
    expect(keptBake()).toBeUndefined();
  });
});
