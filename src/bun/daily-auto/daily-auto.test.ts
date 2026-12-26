// The Daily Auto on the real Queue engine, with made-up Scripts, entries, Saves
// and a clock (#675, user stories 46 to 48 of #669): which Runs were asked for,
// in what order, and what the day's record says.

import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DailyAutoState } from "../../shared/daily-auto";
import type { DueEntry, DueListState, DueState } from "../../shared/due-list";
import type { RawJson } from "../../types/raw-json";
import type { AppState, ScriptMap } from "../../types/scripts";
import { createDueList } from "../due-list/due-list";
import type { DueListThread } from "../due-list/due-list-thread";
import type { DueFacts, DueRow } from "../due-list/entry";
import { sushiDue } from "../due-list/sushi";
import type { DueRequest } from "../due-list/work-out";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import { createQueueEngine } from "../queue/engine";
import { createKeptAutos, KEPT_AUTOS_FILE } from "../queue/kept-autos";
import { onNewGameClock } from "../queue/new-game-clock";
import { type OwnerMark, takeOwnerMark } from "../queue/owner-mark";
import { secondsToResetOf } from "../save/game-clock";
import { createSaveHolder } from "../save/save-holder";
import {
  type AutoResult,
  defineScript,
  type WorkEnd,
} from "../scripts/define-script";
import { createCancellationToken, delay } from "../utils/cancellation-token";
import { createDailyAuto, type DailyStep } from "./daily-auto";
import { KEPT_DAILY_FILE, type KeptDaily } from "./kept-daily";

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAY_S = 86_400;
const IDS = ["bake", "sweep", "paint"] as const;
type Id = (typeof IDS)[number];

let dir = "";
const apps: { crash: () => void }[] = [];
beforeEach(() => {
  jest.useFakeTimers();
  dir = mkdtempSync(join(tmpdir(), "daily-auto-"));
});
afterEach(() => {
  for (const app of apps.splice(0)) {
    app.crash();
  }
  jest.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const file = () => join(dir, KEPT_DAILY_FILE);
const onDisk = () => JSON.parse(readFileSync(file(), "utf8")) as KeptDaily;

/** What the kept Autos say of `bake`. */
const keptBake = () => {
  const path = join(dir, KEPT_AUTOS_FILE);
  // It is not written before there is something to keep.
  if (!existsSync(path)) {
    return undefined;
  }
  const { autos } = JSON.parse(readFileSync(path, "utf8")) as {
    autos: { scriptId: string; itemId: string; isOn: boolean }[];
  };
  return autos.find(({ scriptId }) => scriptId === "script.bake");
};

/** How the next Runs of each Script end; "done" when none is left. */
type End = WorkEnd | "throws" | "nothingSaid" | { onlyJobs: string[] };
type Ends = Partial<Record<Id, End[]>>;

const failed = (mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why: "a click was lost",
  mayTryAgain,
});

/**
 * One start of the app on the test's data folder: the Queue engine, the kept
 * Autos and the Daily Auto, wired as the app does it. Each Script works for a
 * second and its Auto comes back in an hour, or in ten minutes when more is
 * left. The Due list follows by hand; `answer` settles it at once by default.
 */
const startApp = ({
  ends = {},
  startsOn = true,
  knowsArgs = true,
  mark = takeOwnerMark(dir),
  hasRealList = false,
  bakeIsSushi = false,
  startsOver = true,
  worksFor = {},
}: {
  ends?: Ends;
  startsOn?: boolean;
  knowsArgs?: boolean;
  mark?: OwnerMark;
  /** The app's own Due list, with a made-up worker. */
  hasRealList?: boolean;
  /** With the app's list: `bake` is due by the Sushi Station's rule. */
  bakeIsSushi?: boolean;
  /** Whether a Script starts over after a freeze. */
  startsOver?: boolean;
  /** How long the Runs of a Script take; a second by default. */
  worksFor?: Partial<Record<Id, number>>;
} = {}) => {
  const ran: string[] = [];
  /** What each Run of an Auto heard comes before its own next one, were that
   *  due at once. */
  const beforeNext: [id: string, before: string | null | undefined][] = [];
  const says: Record<string, DueState> = {};
  const byRun = new Set<string>();
  let hasSettings = knowsArgs;
  let isBlocked = false;
  let isDead = false;
  let isBackendGone = false;
  let holdsAnswer = false;
  let receivedAt = 0;
  let list: DueListState = { kind: "noSave" };
  const states: DailyAutoState[] = [];
  const saves = createSaveHolder();
  const kept = createKeptAutos({
    file: join(dir, KEPT_AUTOS_FILE),
    mark,
    publishNote: () => {},
    log: () => {},
    isBorrowed: (itemId) => daily.isBorrowed(itemId),
  });
  const steps: DailyStep[] = IDS.map((id) => ({
    id,
    name: id,
    page: "somewhere",
    spends: "flour",
    script: { id: `script.${id}`, jobs: "all" },
    startsOn,
  }));
  const engine = createQueueEngine({
    openRun: (run, options) =>
      openGameRun(
        { create: () => ({}) as Game, cancel: () => {} },
        run,
        options
      ),
    openProbeRun: () => {
      throw new Error("no Probes in this test");
    },
    emit: (snapshot) => {
      if (!isDead) {
        kept.keep(snapshot);
        dueList?.queueChanged();
        daily.queueChanged();
      }
    },
    addNotice: () => {},
    isBlocked: () => isBlocked,
    isHeld: (item) => daily.isHeld(item),
    isDayPlaying: () => daily.isPlaying(),
    onPanic: () => {
      if (!isDead) {
        daily.panic();
      }
    },
    onCleared: () => {
      kept.forgetLost();
      daily.queueCleared();
    },
    onRemoved: (item) => {
      if (engine.isAuto(item)) {
        kept.turnedOff(item.scriptId);
      }
    },
    onEmptied: () => {
      if (!isDead) {
        kept.forgetLost();
      }
    },
    onFailedOut: (itemId) => {
      if (isBackendGone) {
        kept.lose(itemId);
      }
    },
    onRunEnded: (run) => {
      dueList?.runEnded(run);
      if (!isDead && !hasRealList) {
        update();
      }
    },
    transcript: { begin: () => {}, end: () => {} },
  });
  const daily = createDailyAuto({
    steps,
    queue: engine,
    argsOf: (id) => (hasSettings ? ["auto", { of: id }] : null),
    onBorrowedKept: () => kept.keepAgain(),
    file: file(),
    mark,
    publish: (state) => states.push(state),
    log: () => {},
    writeAgainMs: 1000,
  });
  const entries = (): DueEntry[] =>
    steps.map(({ id, name }) => ({
      id,
      kind: "step",
      step: null,
      name,
      page: "somewhere",
      spends: "flour",
      state: says[id] ?? "due",
      isByRun: byRun.has(id),
      why: [`the list says ${says[id] ?? "due"}`],
      next: null,
    }));
  const tellList = (given: Partial<DueListState> = {}): void => {
    list = {
      kind: "ready",
      entries: entries(),
      receivedAt,
      isKeptSave: false,
      isUpdating: false,
      ...given,
    } as DueListState;
    daily.listCame(list);
  };
  /** The list looks again: its answer comes a moment later. */
  const update = (): void => {
    tellList({ isUpdating: true });
    if (!holdsAnswer) {
      setTimeout(() => !isDead && tellList(), 5);
    }
  };
  engine.registerScripts(
    IDS.map((id) =>
      defineScript<unknown[], unknown>({
        id: `script.${id}`,
        name: id,
        isAuto: ([mode]) => mode === "auto",
        startsOver: () => startsOver,
        run: async ({ args, token, beforeNextRun }) => {
          ran.push(args[0] === "auto" ? id : `${id}:${String(args[0])}`);
          await delay(worksFor[id] ?? 1000, token);
          if (args[0] !== "auto") {
            return undefined;
          }
          beforeNext.push([id, beforeNextRun?.(Date.now())]);
          const end = ends[id]?.shift() ?? { kind: "done" };
          if (end === "throws") {
            throw new Error("the game is gone");
          }
          if (typeof end === "object" && "onlyJobs" in end) {
            return {
              nextRunAt: Date.now() + HOUR,
              work: { kind: "done" },
              jobs: end.onlyJobs,
            } satisfies AutoResult;
          }
          const nextRunAt =
            Date.now() +
            (end !== "nothingSaid" && end.kind === "moreToday"
              ? HOUR / 6
              : HOUR);
          return end === "nothingSaid"
            ? { nextRunAt }
            : ({ nextRunAt, work: end } satisfies AutoResult);
        },
      })
    )
  );
  const worker = { fails: false };
  const dueList = hasRealList
    ? createDueList({
        saves,
        openThread: () => ({
          answer: (async (request: DueRequest) => {
            await delay(5, createCancellationToken());
            if (worker.fails) {
              throw new Error("no worker");
            }
            return IDS.map((id) => ({
              id,
              told:
                bakeIsSushi && id === "bake"
                  ? sushiDue({
                      save: JSON.parse(request.text) as RawJson,
                      receivedAt: request.receivedAt,
                      now: request.now,
                      lastDoneAt: request.lastDoneAt["script.bake"] ?? null,
                    } as DueFacts)
                  : {
                      parts: [
                        {
                          label: id,
                          does: ["all"],
                          state: says[id] ?? "due",
                          why: `the Save says ${says[id] ?? "due"}`,
                        },
                      ],
                      next: [],
                    },
              error: null,
              lacksPlan: null,
            }));
          }) as unknown as DueListThread["answer"],
          dispose: () => {},
        }),
        state: () => ({}) as AppState,
        autos: () => ({}),
        lastDoneAt: () => ({}),
        publish: (state) => daily.listCame(state),
        log: () => {},
        table: steps.map(({ id, name, script }): DueRow => ({
          id,
          kind: "step",
          name,
          script: { id: script.id as keyof ScriptMap, jobs: "all" },
          due: () => null,
          spends: "flour",
          startsOn,
          page: "dashboard",
          summary: () => "",
        })),
      })
    : null;
  kept.bringBack(engine);
  daily.bringBack();
  onNewGameClock(saves, (save, clock) => {
    engine.releaseReturned();
    daily.saveCame({ clock, resetAt: clock + secondsToResetOf(save)! });
  });
  saves.onCleared(daily.signedOut);
  // As in the app: the list looks at a Save before the Daily Auto hears of it.
  if (dueList === null) {
    saves.onSave((save) => {
      receivedAt = save.receivedAt;
      update();
    });
  } else {
    dueList.start();
  }

  const app = {
    engine,
    daily,
    saves,
    ran,
    beforeNext,
    says,
    states,
    byRun,
    worker,
    /** The window tells the settings of the Autos. */
    settingsCome: () => {
      hasSettings = true;
      daily.settingsCame();
    },
    update,
    tellList,
    state: () => states.at(-1)!,
    steps: () =>
      Object.fromEntries(states.at(-1)!.steps.map((s) => [s.id, s.state])),
    step: (id: Id) => states.at(-1)!.steps.find((s) => s.id === id)!,
    autos: () => engine.get().queue.map(({ scriptName }) => scriptName),
    itemOf: (id: Id) =>
      engine.get().queue.find((i) => i.scriptName === id)!.itemId,
    /** Whether its Auto may not look by itself now. */
    held: (id: Id) =>
      daily.isHeld({
        itemId:
          engine.get().queue.find((i) => i.scriptName === id)?.itemId ?? "",
        scriptId: `script.${id}` as keyof ScriptMap,
        args: ["auto"],
      }),
    enqueue: (id: Id, mode = "auto") =>
      engine.enqueue(`script.${id}` as keyof ScriptMap, [mode]).itemId,
    /** The list keeps its answer back until `tellList`. */
    holdAnswers: (is = true) => {
      holdsAnswer = is;
    },
    block: (is: boolean) => {
      isBlocked = is;
    },
    unblock: () => {
      isBlocked = false;
      engine.goOn();
    },
    loseBackend: (is = true) => {
      isBackendGone = is;
    },
    /** A Save of the game's clock; the reset is `toReset` seconds away. */
    save: (clock: number, toReset: number, fromCache = false) => {
      saves.put(
        JSON.stringify({
          data: {
            Sushi: [],
            TimeAway: JSON.stringify({
              GlobalTime: clock,
              ShopRestock: toReset,
            }),
          },
        }),
        { fromCache }
      );
    },
    crash: () => {
      if (isDead) {
        return;
      }
      isDead = true;
      dueList?.stop();
      daily.stop();
      kept.stop();
      engine.stopAll();
      if (mark.isOwner) {
        mark.release();
      }
    },
  };
  apps.push(app);
  return app;
};

type App = ReturnType<typeof startApp>;

/** The app is started and the game wrote a Save after that. */
const startToday = async (
  options: Parameters<typeof startApp>[0] = {},
  clock = 1000
) => {
  const app = startApp(options);
  app.save(clock, DAY_S - clock);
  await advance(10);
  app.save(clock + 300, DAY_S - clock - 300);
  await advance(10);
  return app;
};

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

  test("keeps a step open whose Run did a part of its jobs, and tries it once more at the end", async () => {
    const app = await startToday({
      ends: { bake: [{ onlyJobs: ["bread"] }], sweep: [{ onlyJobs: [] }] },
    });
    app.daily.setOn(true);
    await advance(1500);
    expect(app.step("bake")).toMatchObject({
      state: "failed",
      isTriedAgain: true,
    });
    await advance(8000);
    expect(app.ran).toEqual(["bake", "sweep", "paint", "bake", "sweep"]);
    expect(app.steps()).toEqual({ bake: "done", sweep: "done", paint: "done" });
  });

  test("asks again after a part once the other item of that Script is gone", async () => {
    const app = await startToday({ ends: { bake: [{ onlyJobs: ["bread"] }] } });
    app.daily.setOn(true);
    await advance(500);
    const hunt = app.enqueue("bake", "hunt");
    app.block(true);
    await advance(5000);
    expect(app.step("bake").state).toBe("next");
    expect(app.step("bake").why).toContain("what else of its Script");
    app.engine.remove(hunt);
    app.block(false);
    app.engine.goOn();
    await advance(5000);
    expect(app.ran).toEqual(["bake", "bake", "sweep", "paint"]);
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

  test("of the app: a Run of the Sushi Station's rule over the reset does not count for the new day", async () => {
    const app = startApp({ hasRealList: true, bakeIsSushi: true });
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
    app.engine.pause();
    const hunt = app.enqueue("bake", "hunt");
    app.says.bake = "not due";
    app.update();
    app.daily.setOn(true);
    await advance(5000);
    expect(app.step("bake").state).toBe("next");
    expect(app.step("bake").why).toContain("what else of its Script");

    app.engine.resume();
    await advance(500);
    expect(app.engine.get().runningItem?.itemId).toBe(hunt);
    expect(app.step("bake").state).toBe("next");
    app.says.bake = "due";
    await advance(5000);
    expect(app.ran).toEqual(["bake:hunt", "bake", "sweep", "paint"]);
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

test("no Run is followed by its own next one until the day's plan is over (#758)", async () => {
  const app = await startToday();
  const HELD = "the Daily plan is not over";
  expect(app.daily.isPlaying()).toBe(false);
  app.daily.setOn(true);
  expect(app.daily.isPlaying()).toBe(true);
  await advance(60_000);
  // The last step too: it was the plan's Run.
  expect(app.beforeNext).toEqual(IDS.map((id) => [id, HELD]));
  expect(app.state().plan).toBe("over");
  expect(app.daily.isPlaying()).toBe(false);
  // Then an Auto's own Run is.
  app.beforeNext.length = 0;
  await advance(HOUR);
  expect(app.beforeNext.at(-1)).toEqual(["paint", null]);
});

test("turned on, it counts as playing before the Save that tells of the day (#758)", () => {
  const app = startApp();
  app.daily.setOn(true);
  expect(app.daily.isPlaying()).toBe(true);
  app.daily.setOn(false);
  expect(app.daily.isPlaying()).toBe(false);
});
