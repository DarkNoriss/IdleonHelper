// The short entries of the Due list as the Daily Auto plays them (#676, ADR
// 0092): when a visit starts, what it asks for, and what keeps it away.
import { describe, expect, jest, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import type { DueState } from "../../shared/due-list";
import type { WorkEnd } from "../scripts/define-script";
import {
  advance,
  AWAY,
  type App,
  DAY_S,
  failed,
  file,
  HOUR,
  MINUTE,
  onDisk,
  startApp,
  startToday,
  useDataFolder,
} from "./testing/app";

useDataFolder();

type Options = NonNullable<Parameters<typeof startToday>[0]>;
type ShortId = NonNullable<Options["shorts"]>[number];

const tell = (app: App, says: Partial<Record<ShortId, DueState>>): void => {
  Object.assign(app.says, says);
  app.update();
};

/** The Daily Auto is on, and today's plan is over. */
const startQuiet = async (
  options: Options = {},
  clock?: number
): Promise<App> => {
  const app = await startToday(
    { shorts: ["crumbs", "dust", "mop", "frame"], ...options },
    clock
  );
  app.daily.setOn(true);
  const works = Object.values(options.worksFor ?? {});
  await advance(works.reduce((sum, ms) => sum + ms, 5000));
  expect(app.state().plan).toBe("over");
  app.ran.splice(0);
  return app;
};

/** The Runs for short entries, without the Autos' own looks. */
const visits = (app: App) => app.ran.filter((name) => name.includes("["));

describe("a visit", () => {
  test("comes when a short entry is due, for its jobs alone", async () => {
    const app = await startQuiet();
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([]);
    tell(app, { crumbs: "due" });
    await advance(500);
    expect(app.ran).toEqual(["bake[crumbs]"]);
    expect(app.short("crumbs").state).toBe("now");
  });

  test("plays all that is due then: one Run for each Script, with its jobs together", async () => {
    const app = await startQuiet();
    tell(app, { crumbs: "due", dust: "due", mop: "due" });
    await advance(5000);
    expect(app.ran).toEqual(["bake[crumbs]", "sweep[dust,mop]"]);
  });

  test("goes on only with what is still due after its first Run", async () => {
    const app = await startQuiet();
    app.holdAnswers();
    app.says.crumbs = "due";
    app.says.dust = "due";
    app.tellList();
    await advance(2 * MINUTE);
    expect(app.ran).toEqual(["bake[crumbs]"]);
    app.says.dust = "not due";
    app.tellList();
    await advance(5000);
    expect(app.ran).toEqual(["bake[crumbs]"]);
  });

  test("goes before the Daily steps, and the gap does not hold those up", async () => {
    const app = await startToday({ shorts: ["frame"] });
    tell(app, { frame: "due" });
    app.daily.setOn(true);
    await advance(5000);
    expect(app.ran).toEqual(["paint[frame]", "bake", "sweep", "paint"]);
  });

  test("goes between two Runs of a step that says more today, for an Auto that is held", async () => {
    const more: WorkEnd = { kind: "moreToday", why: "the time was up" };
    const app = await startToday({ shorts: ["frame"], ends: { bake: [more] } });
    app.daily.setOn(true);
    await advance(2000);
    expect(app.held("paint")).toBe(true);
    tell(app, { frame: "due" });
    await advance(HOUR / 6 + 5000);
    expect(app.ran).toEqual(["bake", "paint[frame]", "bake", "sweep", "paint"]);
  });

  test("is told with what comes next, and what for", async () => {
    const app = await startQuiet();
    expect(app.state().nextVisit).toBeNull();
    const at = Date.now() + 40 * MINUTE;
    app.comesDue.crumbs = at;
    app.comesDue.mop = at + HOUR;
    app.update();
    await advance(100);
    expect(app.state().nextVisit).toEqual({
      at,
      names: ["crumbs"],
      atMost: false,
    });

    tell(app, { frame: "due" });
    await advance(1005);
    const end = Date.now();
    await advance(1000);
    const next = app.state().nextVisit!;
    expect(next.names).toEqual(["frame"]);
    expect(Math.abs(next.at! - end - 15 * MINUTE)).toBeLessThan(1000);
  });
});

describe("the Daily step that a short entry belongs to", () => {
  test("does its work while it is not over; the entry is played by itself after that", async () => {
    const app = await startToday({ shorts: ["dust"] });
    app.says.sweep = "not known";
    tell(app, { dust: "due" });
    app.daily.setOn(true);
    await advance(4 * MINUTE);
    expect(visits(app)).toEqual([]);
    expect(app.short("dust").why).toContain("sweep");
    app.says.sweep = "due";
    app.update();
    await advance(20 * MINUTE);
    expect(app.ran.slice(0, 4)).toEqual([
      "bake",
      "sweep",
      "sweep[dust]",
      "paint",
    ]);
  });

  test("that is off leaves the entry to come by itself", async () => {
    const app = await startToday({ shorts: ["dust"] });
    app.enqueue("sweep");
    await advance(2000);
    app.ran.splice(0);
    app.daily.setSwitch("sweep", false);
    tell(app, { dust: "due" });
    app.daily.setOn(true);
    await advance(500);
    expect(app.ran).toEqual(["sweep[dust]"]);
  });

  test("does not hold the entry back in the last half hour before the reset", async () => {
    // The step goes on every ten minutes, all evening.
    const more: WorkEnd = { kind: "moreToday", why: "the time was up" };
    const app = await startToday(
      { shorts: ["crumbs"], ends: { bake: Array(20).fill(more) } },
      DAY_S - 2 * 3600
    );
    tell(app, { crumbs: "due" });
    app.daily.setOn(true);
    // The Save is of 5 minutes later than that clock.
    await advance(84 * MINUTE);
    expect(visits(app)).toEqual([]);
    await advance(5 * MINUTE);
    expect(visits(app)).toEqual(["bake[crumbs]"]);
  });
});

describe("a visit that brought nothing", () => {
  test("after a failure the entry waits as long as its Auto does; others are played", async () => {
    const app = await startQuiet({ shortEnds: [failed()] });
    tell(app, { crumbs: "due" });
    await advance(30 * MINUTE);
    expect(visits(app)).toEqual(["bake[crumbs]"]);
    expect(app.short("crumbs").why).toContain("a click was lost");
    tell(app, { frame: "due" });
    await advance(5000);
    expect(visits(app)).toEqual(["bake[crumbs]", "paint[frame]"]);
    tell(app, { frame: "not due" });
    // Its Auto comes back an hour after the failure.
    await advance(29 * MINUTE);
    expect(visits(app)).toHaveLength(2);
    await advance(2 * MINUTE);
    expect(visits(app).filter((name) => name === "bake[crumbs]")).toHaveLength(
      2
    );
  });

  test("Runs that found the character with another Auto are no misses", async () => {
    const app = await startQuiet({ shortEnds: [AWAY, AWAY, AWAY] });
    tell(app, { crumbs: "due" });
    await advance(70 * MINUTE);
    expect(visits(app).length).toBeGreaterThan(3);
    expect(onDisk().visits.entries.crumbs).toMatchObject({
      last: "done",
      misses: 0,
      isLeft: false,
    });
  });

  test("a Run that took on none of its jobs is no visit that did them", async () => {
    const app = await startQuiet({ shortEnds: [{ onlyJobs: [] }] });
    tell(app, { crumbs: "due" });
    await advance(2000);
    expect(app.short("crumbs").why).toContain("did not take it on");
    await advance(30 * MINUTE);
    expect(visits(app)).toHaveLength(1);
  });

  test("what may not be tried again today comes again on the next Game day", async () => {
    const app = await startQuiet({ shortEnds: [failed(false)] });
    tell(app, { frame: "due" });
    await advance(5 * HOUR);
    expect(visits(app)).toHaveLength(1);
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(visits(app)).toHaveLength(2);
  });
});

describe("safety of a visit", () => {
  test("off by default: no short entry is played", async () => {
    const app = await startToday({ shorts: ["frame"], startsOn: false });
    app.enqueue("paint");
    await advance(2000);
    tell(app, { frame: "due" });
    app.daily.setOn(true);
    await advance(2 * HOUR);
    expect(visits(app)).toEqual([]);
    expect(app.short("frame").state).toBe("off");
  });

  test("none while the Daily Auto is off, not even by the button", async () => {
    const app = await startToday({ shorts: ["frame"] });
    app.enqueue("paint");
    await advance(2000);
    tell(app, { frame: "due" });
    app.daily.runNow();
    await advance(2 * HOUR);
    expect(app.step("bake").state).toBe("done");
    expect(visits(app)).toEqual([]);
  });

  test("none by an Auto that the button put in the Queue for its step", async () => {
    const app = await startToday({
      shorts: ["frame"],
      worksFor: { paint: MINUTE },
    });
    app.daily.runNow();
    await advance(5000);
    expect(app.step("paint").state).toBe("now");
    app.daily.setSwitch("paint", false);
    app.daily.setOn(true);
    tell(app, { frame: "due" });
    await advance(100);
    expect(app.step("paint").state).toBe("now");
    expect(app.short("frame").why).toBe(
      "its Auto is off; start it on its page"
    );
    await advance(HOUR / 2);
    expect(visits(app)).toEqual([]);
    expect(app.autos()).not.toContain("paint");
    // It was not even asked for.
    expect(app.short("frame").why).toBe(
      "its Auto is off; start it on its page"
    );
  });

  test("a PC clock that is set back keeps the visits away for no longer than the gap", async () => {
    const app = await startQuiet();
    tell(app, { frame: "due" });
    await advance(2000);
    expect(visits(app)).toHaveLength(1);
    jest.setSystemTime(Date.now() - 3 * HOUR);
    app.update();
    await advance(16 * MINUTE);
    app.update();
    await advance(5000);
    expect(visits(app)).toHaveLength(2);
  });

  test("nor does a wait after a failure by the clock from before", async () => {
    const app = await startQuiet({ shortEnds: [failed()] });
    tell(app, { crumbs: "due" });
    await advance(2000);
    jest.setSystemTime(Date.now() - 3 * HOUR);
    app.update();
    await advance(16 * MINUTE);
    expect(visits(app)).toEqual(["bake[crumbs]", "bake[crumbs]"]);
  });

  test("a switched-off entry is never visited, also over an app start", async () => {
    const app = await startQuiet();
    app.daily.setSwitch("frame", false);
    tell(app, { frame: "due" });
    await advance(2 * HOUR);
    expect(visits(app)).toEqual([]);
    app.crash();
    const second = await startToday({ shorts: ["frame"] }, 5000);
    tell(second, { frame: "due" });
    await advance(2 * HOUR);
    expect(visits(second)).toEqual([]);
    second.daily.setSwitch("frame", true);
    await advance(5000);
    expect(visits(second)).toEqual(["paint[frame]"]);
  });

  test.each<[string, (app: App) => void]>([
    ["its switch is off", (app) => app.daily.setSwitch("frame", false)],
    ["the Daily Auto is off", (app) => app.daily.setOn(false)],
    ["it is not due any more", (app) => tell(app, { frame: "not due" })],
    ["the list cannot tell", (app) => tell(app, { frame: "not known" })],
    ["the player signed out", (app) => app.daily.signedOut()],
    ["the list fails", (app) => app.daily.listCame({ kind: "failed" })],
    ["the list is by a kept Save", (app) => app.tellList({ isKeptSave: true })],
    ["the Queue is paused", (app) => app.engine.pause()],
  ])("a Run that waits in line is taken back when %s", async (_, turnOff) => {
    const app = await startQuiet({ worksFor: { bake: 10 * MINUTE } });
    const ownTime = () =>
      app.engine.get().queue.find(({ scriptName }) => scriptName === "paint")!
        .nextRunAt;
    app.enqueue("bake", "clean");
    await advance(100);
    const own = ownTime();
    tell(app, { frame: "due" });
    await advance(100);
    expect(app.short("frame").state).toBe("next");
    turnOff(app);
    // The Run that a pause stops ends 100 ms later, and the list then answers.
    await advance(200);
    expect(ownTime()).toBe(own);
    // Nothing brings it back but the list or the player.
    app.holdAnswers();
    app.daily.listCame({ kind: "failed" });
    app.engine.resume();
    await advance(20 * MINUTE);
    expect(visits(app)).toEqual([]);
  });

  test("no visit sooner than the gap after the last one's end, also over an app start", async () => {
    const app = await startQuiet({ worksFor: { paint: 2 * MINUTE } });
    tell(app, { frame: "due" });
    // Due all the time: 2 minutes of work, then 15 of the gap.
    await advance(16.5 * MINUTE);
    expect(visits(app)).toHaveLength(1);
    await advance(MINUTE);
    expect(visits(app)).toHaveLength(2);
    // The app dies in it.
    await advance(MINUTE);
    app.crash();
    const second = await startToday({ shorts: ["frame"] }, 5000);
    tell(second, { frame: "due" });
    await advance(12 * MINUTE);
    expect(visits(second)).toEqual([]);
    await advance(4 * MINUTE);
    expect(visits(second)).toEqual(["paint[frame]"]);
  });

  test("the gap is a setting that is kept, within its bounds", async () => {
    const app = await startQuiet();
    expect(app.state().gapMinutes).toBe(15);
    for (const minutes of [0, -5, 4, 7.5, Number.NaN, 100_000]) {
      app.daily.setGap(minutes);
      expect(app.state().gapMinutes).toBe(15);
    }
    app.daily.setGap(30);
    tell(app, { frame: "due" });
    await advance(29 * MINUTE);
    expect(visits(app)).toHaveLength(1);
    await advance(2 * MINUTE);
    expect(visits(app)).toHaveLength(2);
    // It counts at once.
    app.daily.setGap(5);
    await advance(6 * MINUTE);
    expect(visits(app)).toHaveLength(3);
    app.crash();
    const second = await startToday({ shorts: ["frame"] }, 9000);
    expect(second.state().gapMinutes).toBe(5);
  });

  test("no visit while nothing is due, or while the list cannot tell", async () => {
    const app = await startQuiet();
    tell(app, { crumbs: "not known", dust: "not due" });
    await advance(50 * MINUTE);
    app.holdAnswers();
    app.says.crumbs = "due";
    app.tellList({ isUpdating: true });
    await advance(5 * MINUTE);
    app.tellList({ isKeptSave: true });
    await advance(MINUTE);
    app.daily.listCame({ kind: "failed" });
    app.daily.listCame({ kind: "reading" });
    await advance(MINUTE);
    expect(visits(app)).toEqual([]);
  });

  test("a paused Queue is asked for nothing; the visit comes after the resume if it is due then", async () => {
    const app = await startQuiet();
    app.engine.pause();
    tell(app, { frame: "due" });
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([]);
    expect(app.short("frame").state).toBe("due");
    tell(app, { frame: "not due" });
    await advance(100);
    app.engine.resume();
    await advance(5000);
    expect(visits(app)).toEqual([]);
    app.engine.pause();
    tell(app, { frame: "due" });
    await advance(100);
    app.engine.resume();
    await advance(5000);
    expect(visits(app)).toEqual(["paint[frame]"]);
  });

  test("a visit in line does not wait for a list that never answers", async () => {
    const app = await startQuiet({ worksFor: { bake: 30 * MINUTE } });
    app.enqueue("bake", "clean");
    await advance(100);
    tell(app, { frame: "due" });
    await advance(100);
    app.tellList({ isUpdating: true });
    app.holdAnswers();
    await advance(14 * MINUTE);
    expect(app.short("frame").state).toBe("next");
    // Taken back by the time alone: the Run before it still plays.
    await advance(2 * MINUTE);
    expect(app.engine.get().runningItem?.scriptName).toBe("bake");
    expect(app.short("frame").state).not.toBe("next");
    await advance(30 * MINUTE);
    expect(visits(app)).toEqual([]);
  });

  test("turned off and on in the middle of a visit, the rest of it keeps the gap", async () => {
    const app = await startQuiet();
    tell(app, { crumbs: "due", dust: "due" });
    await advance(500);
    app.daily.setOn(false);
    await advance(2000);
    app.daily.setOn(true);
    await advance(10 * MINUTE);
    expect(visits(app)).toEqual(["bake[crumbs]"]);
    await advance(6 * MINUTE);
    expect(visits(app).length).toBeGreaterThan(1);
  });

  test("a Blocked Queue plays no visit, and none that is not due by its end", async () => {
    const app = await startQuiet();
    app.block(true);
    tell(app, { frame: "due" });
    await advance(20 * MINUTE);
    expect(app.ran).toEqual([]);
    tell(app, { frame: "not due" });
    await advance(100);
    app.unblock();
    await advance(5000);
    expect(app.ran).toEqual([]);
  });

  test("none in an app that does not own its data folder", async () => {
    await startQuiet({ shorts: ["frame"] });
    const second = await startToday({ shorts: ["frame"] }, 5000);
    second.enqueue("paint");
    await advance(2000);
    second.daily.setOn(true);
    second.daily.setGap(30);
    tell(second, { frame: "due" });
    await advance(20 * MINUTE);
    expect(visits(second)).toEqual([]);
    expect(second.state().shorts).toEqual([]);
    expect(onDisk().visits.gapMinutes).toBe(15);
  });

  test("none on a cached Save, nor on the first of the server", async () => {
    const app = await startQuiet({ shorts: ["frame"] });
    app.crash();
    const second = startApp({ shorts: ["frame"] });
    second.says.frame = "due";
    second.save(5000, DAY_S - 5000, true);
    await advance(10 * MINUTE);
    second.save(5000, DAY_S - 5000);
    await advance(10 * MINUTE);
    expect(second.ran).toEqual([]);
    second.save(5300, DAY_S - 5300);
    await advance(5000);
    expect(visits(second)).toEqual(["paint[frame]"]);
  });

  test("none after panic, also over an app start", async () => {
    const app = await startQuiet({ worksFor: { bake: 10 * MINUTE } });
    app.enqueue("bake", "clean");
    await advance(100);
    tell(app, { frame: "due" });
    await advance(100);
    app.engine.stopAll();
    app.enqueue("paint");
    await advance(HOUR);
    expect(visits(app)).toEqual([]);
    app.crash();
    const second = await startToday({ shorts: ["frame"] }, 9000);
    tell(second, { frame: "due" });
    await advance(HOUR);
    expect(visits(second)).toEqual([]);
  });

  test("a visit starts no Auto: not one that the player took out", async () => {
    const app = await startQuiet();
    app.engine.remove(app.itemOf("paint"));
    tell(app, { frame: "due" });
    await advance(HOUR / 2);
    expect(visits(app)).toEqual([]);
    expect(app.autos()).not.toContain("paint");
    expect(app.short("frame").why).toContain("its Auto is off");
    app.enqueue("paint");
    await advance(5000);
    expect(visits(app)).toEqual(["paint[frame]"]);
  });

  test("nor on kept or missing settings: it waits until the window has told them", async () => {
    const app = await startQuiet({ shorts: ["frame"] });
    app.crash();
    const second = await startToday(
      { shorts: ["frame"], knowsArgs: false },
      5000
    );
    // The Auto is back with the settings it had before.
    expect(second.autos()).toContain("paint");
    tell(second, { frame: "due" });
    await advance(HOUR / 2);
    expect(visits(second)).toEqual([]);
    expect(second.short("frame").why).toContain("window to tell the settings");
    second.settingsCome();
    await advance(5000);
    expect(visits(second)).toEqual(["paint[frame]"]);
  });

  test("nor with other settings than the window told: older ones may spend what is switched off", async () => {
    const app = await startQuiet({ shorts: ["frame"] });
    const id = app.itemOf("paint");
    app.engine.updateArgs(id, ["auto", { of: "an older start" }]);
    tell(app, { frame: "due" });
    await advance(HOUR / 2);
    expect(visits(app)).toEqual([]);
    expect(app.short("frame").why).toContain("other settings");
    app.engine.updateArgs(id, ["auto", { of: "script.paint" }]);
    await advance(5000);
    expect(visits(app)).toEqual(["paint[frame]"]);
  });

  test("waits while something else of its Script is in the Queue", async () => {
    const app = await startQuiet({ worksFor: { paint: MINUTE } });
    const other = app.enqueue("paint", "clean");
    await advance(100);
    tell(app, { frame: "due" });
    await advance(30_000);
    expect(app.short("frame").state).toBe("due");
    app.engine.remove(other);
    await advance(100);
    expect(visits(app)).toEqual(["paint[frame]"]);
  });

  test("entries that are due all the time do not starve the Daily steps, though the list answers late", async () => {
    const app = await startToday({ shorts: ["mop", "frame"] });
    app.holdAnswers();
    app.says.mop = "due";
    app.says.frame = "due";
    app.daily.setOn(true);
    // The list tells only once the next visit could come already.
    for (let i = 0; i < 12; i++) {
      app.tellList();
      await advance(16 * MINUTE);
    }
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
    expect(visits(app).length).toBeGreaterThan(2);
  });

  test("an entry that no Run brings to an end is left after three of them, until the next Game day", async () => {
    const nothing: WorkEnd = { kind: "nothingDue", why: "all is clean" };
    const app = await startQuiet({ shortEnds: Array(50).fill(nothing) });
    tell(app, { frame: "due" });
    await advance(10 * HOUR);
    expect(visits(app)).toHaveLength(3);
    expect(app.short("frame").why).toContain("for today");
    app.save(DAY_S + 60, DAY_S - 60);
    await advance(5000);
    expect(visits(app)).toHaveLength(4);
  });

  test("but not when a Save showed it done in between", async () => {
    const nothing: WorkEnd = { kind: "nothingDue", why: "all is clean" };
    const app = await startQuiet({ shortEnds: Array(50).fill(nothing) });
    for (let i = 0; i < 5; i++) {
      tell(app, { frame: "due" });
      await advance(16 * MINUTE);
      tell(app, { frame: "not due" });
      await advance(16 * MINUTE);
    }
    expect(visits(app).length).toBeGreaterThanOrEqual(5);
  });

  test("there are at most 100 visits in a Game day, also over an app start", async () => {
    const app = await startQuiet();
    app.daily.setGap(5);
    tell(app, { frame: "due" });
    await advance(5 * HOUR);
    const before = visits(app).length;
    expect(before).toBeGreaterThan(50);
    app.crash();
    const second = await startToday({ shorts: ["frame"] }, 30_000);
    tell(second, { frame: "due" });
    await advance(10 * HOUR);
    expect(before + visits(second).length).toBe(100);
    second.save(DAY_S + 60, DAY_S - 60);
    await advance(6 * MINUTE);
    expect(before + visits(second).length).toBeGreaterThan(100);
  });

  test("a visit that a pause stopped comes again once, for its jobs alone", async () => {
    const app = await startQuiet();
    tell(app, { frame: "due" });
    await advance(500);
    app.engine.pause();
    await advance(HOUR / 2);
    app.engine.resume();
    await advance(500);
    expect(app.ran).toEqual(["paint[frame]", "paint[frame]"]);
    app.engine.pause();
    await advance(100);
    app.engine.resume();
    await advance(5000);
    // Its Auto goes on by itself, as after any pause.
    expect(app.ran).toEqual(["paint[frame]", "paint[frame]", "paint"]);
    expect(app.short("frame").why).toContain("stopped");
  });

  test("a frozen visit whose Script does not start over holds nothing up", async () => {
    const app = await startQuiet({ startsOver: false });
    tell(app, { frame: "due", crumbs: "due" });
    await advance(1500);
    void app.engine.cutOff({ frozeAt: Date.now() });
    await advance(30 * MINUTE);
    expect(app.autos()).not.toContain("paint");
    expect(visits(app).slice(0, 3)).toEqual([
      "bake[crumbs]",
      "paint[frame]",
      "bake[crumbs]",
    ]);
  });

  test("a visit is written down before the Queue is asked", async () => {
    const app = await startQuiet();
    app.block(true);
    tell(app, { frame: "due" });
    await advance(100);
    expect(onDisk().visits.count).toBe(1);
    expect(onDisk().visits.endedAt).toBeGreaterThan(0);
  });

  test("what an app from before the short entries kept still reads", async () => {
    const app = await startQuiet();
    app.daily.setSwitch("paint", false);
    await advance(100);
    app.crash();
    const { visits: _, ...old } = JSON.parse(readFileSync(file(), "utf8"));
    writeFileSync(file(), JSON.stringify(old));
    const second = await startToday({}, 5000);
    expect(second.state()).toMatchObject({
      isOn: true,
      problem: null,
      gapMinutes: 15,
    });
    expect(second.step("paint").isOn).toBe(false);
  });
});
