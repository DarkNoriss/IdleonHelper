// What an app start brings back of the Queue (#673, ADR 0091): app starts on
// one data folder, each with the real Queue engine, on Scripts without a game.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QueueNote } from "../../shared/queue-note";
import type { ScriptMap } from "../../types/scripts";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import { createSaveHolder } from "../save/save-holder";
import { createSessionStore } from "../scripts/_shared/session-store";
import { defineScript } from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { runContext } from "../utils/run-context";
import { createQueueEngine } from "./engine";
import { createKeptAutos, KEPT_AUTOS_FILE } from "./kept-autos";
import { endWithLastRun } from "./last-run";
import { onNewGameClock } from "./new-game-clock";
import { takeOwnerMark } from "./owner-mark";

const HOUR = 3_600_000;
let dir = "";
const apps: { crash: () => void }[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-start-"));
});
afterEach(() => {
  for (const app of apps.splice(0)) {
    app.crash();
  }
  rmSync(dir, { recursive: true, force: true });
});

const file = () => join(dir, KEPT_AUTOS_FILE);
const onDisk = () => JSON.parse(readFileSync(file(), "utf8")) as unknown;
/** Lets the Queue start and end what it can. */
const settle = () => Bun.sleep(15);

type Ran = { id: string; itemId: string | undefined; args: unknown[] };

/**
 * One start of the app on the test's data folder. The Scripts: `sushi` and
 * `research` have an Auto that comes back in an hour, and one-use modes;
 * `long` has one that works until it is stopped, `broken` one that throws.
 */
const startApp = () => {
  const ran: Ran[] = [];
  const notes: (QueueNote | null)[] = [];
  const saves = createSaveHolder();
  const sessions = createSessionStore<{ start: number; end: number }>({
    dir: join(dir, "sessions"),
  });
  let isBackendGone = false;
  let isDead = false;
  const mark = takeOwnerMark(dir);
  const kept = createKeptAutos({
    file: file(),
    mark,
    publishNote: (note) => notes.push(note),
    log: () => {},
    writeAgainMs: 30,
  });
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
      }
    },
    addNotice: () => {},
    isBlocked: () => false,
    onEmptied: () => {
      if (!isDead) {
        kept.forgetLost();
      }
    },
    onCleared: kept.forgetLost,
    onFailedOut: (itemId) => {
      if (isBackendGone && !isDead) {
        kept.lose(itemId);
      }
    },
    transcript: { begin: () => {}, end: () => {} },
  });
  const script = (
    id: string,
    work: (token: Parameters<typeof delay>[1]) => Promise<void>
  ) =>
    defineScript<unknown[], unknown>({
      id,
      name: id,
      isAuto: ([mode]) => mode === "auto",
      run: async ({ args, token }) => {
        const itemId = runContext.getStore()?.runId;
        ran.push({ id, itemId, args });
        await work(token);
        if (args[0] !== "auto") {
          return undefined;
        }
        sessions.append(itemId!, { start: Date.now(), end: Date.now() });
        return { nextRunAt: Date.now() + HOUR };
      },
    });
  engine.registerScripts([
    script("sushi", async () => {}),
    script("research", async () => {}),
    script("long", (token) => delay(HOUR, token)),
    script("broken", async () => {
      throw new Error("the game is gone");
    }),
  ]);
  kept.bringBack(engine);
  onNewGameClock(saves, engine.releaseReturned);
  const app = {
    engine,
    kept,
    saves,
    sessions,
    ran,
    /** What the player reads at the Queue now. */
    note: () => notes.at(-1) ?? null,
    items: () => engine.get().queue.map((i) => [i.itemId, i.args] as const),
    enqueue: (id: string, args: unknown[]) =>
      engine.enqueue(id as keyof ScriptMap, args).itemId,
    save: (clock: number, fromCache = false) =>
      saves.put(
        JSON.stringify({
          data: { TimeAway: JSON.stringify({ GlobalTime: clock }) },
          lastUpdated: Date.now(),
        }),
        { fromCache }
      ),
    /** The backend dies, and its Runs fail; the app is there yet. */
    loseBackend: () => {
      isBackendGone = true;
    },
    /** The process is gone, with no word to anybody; the mark is free. */
    crash: () => {
      isDead = true;
      engine.stopAll();
      if (mark.isOwner) {
        mark.release();
      }
    },
  };
  apps.push(app);
  return app;
};

/** A start of the app after which the Save shows that the game went on. */
const startWithNewSave = async () => {
  const app = startApp();
  app.save(100);
  app.save(200);
  await settle();
  return app;
};

describe("an app start", () => {
  test("brings back the Autos that were on, as the same items, after a crash", async () => {
    const first = startApp();
    const sushi = first.enqueue("sushi", ["auto", { reserveHours: 2 }]);
    const research = first.enqueue("research", ["auto", { buy: false }]);
    await settle();
    first.crash();

    const second = startApp();
    expect(new Map(second.items())).toEqual(
      new Map<string, unknown[]>([
        [sushi, ["auto", { reserveHours: 2 }]],
        [research, ["auto", { buy: false }]],
      ])
    );
  });

  test("keeps the id, the settings and whether it is on, and whether the Queue is paused", async () => {
    const app = startApp();
    const itemId = app.enqueue("sushi", ["auto", { reserveHours: 2 }]);
    const kept = {
      scriptId: "sushi",
      itemId,
      args: ["auto", { reserveHours: 2 }],
    };
    expect(onDisk()).toEqual({
      version: 1,
      isPaused: false,
      autos: [{ ...kept, isOn: true }],
    });

    app.engine.pause();
    app.engine.remove(itemId);
    expect(onDisk()).toEqual({
      version: 1,
      isPaused: true,
      autos: [{ ...kept, isOn: false }],
    });
  });

  test("still knows the settings of an Auto that is off", async () => {
    const first = startApp();
    const id = first.enqueue("research", ["auto", { buy: false }]);
    await settle();
    first.engine.remove(id);
    first.crash();
    const { kept } = startApp();
    expect(kept.argsOf("research")).toEqual(["auto", { buy: false }]);
    expect(kept.argsOf("sushi")).toBeNull();
  });

  test("goes on in the old session", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    first.crash();

    const second = await startWithNewSave();
    expect(second.ran.map((r) => r.itemId)).toEqual([itemId]);
    expect(second.sessions.read(itemId)).toHaveLength(2);
  });

  test("brings back an Auto that was at work when the app was closed", async () => {
    const first = startApp();
    const itemId = first.enqueue("long", ["auto"]);
    await settle();
    first.crash();

    expect((await startWithNewSave()).ran.map((r) => r.itemId)).toEqual([
      itemId,
    ]);
  });

  test("brings back no one-use mode", async () => {
    const first = startApp();
    first.enqueue("long", ["auto"]);
    first.enqueue("sushi", ["merge"]);
    await settle();
    first.crash();

    expect(
      startApp()
        .items()
        .map(([, args]) => args)
    ).toEqual([["auto"]]);
  });

  test("brings back the settings that were changed last, also from an app without a page open", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto", { reserveHours: 2 }]);
    await settle();
    first.engine.updateArgs(itemId, ["auto", { reserveHours: 5 }]);
    first.crash();
    // Nobody opens the page here.
    startApp().crash();

    expect((await startWithNewSave()).ran).toEqual([
      { id: "sushi", itemId, args: ["auto", { reserveHours: 5 }] },
    ]);
  });

  test("brings back one that ran again after an earlier app start", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    first.crash();
    (await startWithNewSave()).crash();

    expect(
      startApp()
        .items()
        .map(([id]) => id)
    ).toEqual([itemId]);
  });
});

describe("the player's last word", () => {
  test("a paused Queue is still paused, and starts nothing by any Save", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    first.engine.pause();
    first.crash();

    const second = await startWithNewSave();
    expect(second.engine.get().engineState).toBe("paused");
    expect(second.items().map(([id]) => id)).toEqual([itemId]);
    expect(second.ran).toEqual([]);

    second.engine.resume();
    await settle();
    expect(second.ran.map((r) => r.itemId)).toEqual([itemId]);
    second.crash();
    expect(startApp().engine.get().engineState).toBe("idle");
  });

  test("a Queue paused with nothing in it is still paused", () => {
    const first = startApp();
    first.engine.pause();
    first.crash();
    expect(startApp().engine.get().engineState).toBe("paused");
  });

  test.each([
    ["×", (app, itemId) => app.engine.remove(itemId)],
    ["clear all", (app) => app.engine.clear()],
    ["panic", (app) => void app.engine.stopAll()],
  ] as [string, (app: ReturnType<typeof startApp>, itemId: string) => void][])(
    "an Auto taken out by %s does not come back",
    async (_name, takeOut) => {
      const first = startApp();
      const itemId = first.enqueue("sushi", ["auto"]);
      await settle();
      takeOut(first, itemId);
      first.crash();

      const second = await startWithNewSave();
      expect(second.items()).toEqual([]);
      expect(second.ran).toEqual([]);
    }
  );

  test.each([
    ["×", (app, itemId) => app.engine.remove(itemId)],
    ["panic", (app) => void app.engine.stopAll()],
  ] as [string, (app: ReturnType<typeof startApp>, itemId: string) => void][])(
    "one stopped at work by %s does not come back",
    async (_name, takeOut) => {
      const first = startApp();
      const itemId = first.enqueue("long", ["auto"]);
      await settle();
      takeOut(first, itemId);
      first.crash();
      expect(startApp().items()).toEqual([]);
    }
  );

  test("one that was to end with a last Run does not come back when the app ends before that Run", async () => {
    const first = startApp();
    const itemId = first.enqueue("long", ["auto", { reserveHours: 2 }]);
    await settle();
    endWithLastRun(first.engine, itemId, ["last"]);
    expect(first.items()).toEqual([[itemId, ["last"]]]);
    first.crash();

    const second = await startWithNewSave();
    expect(second.items()).toEqual([]);
    expect(second.ran).toEqual([]);
    // Its settings are still known for the next time.
    expect(second.kept.argsOf("long")).toEqual(["auto", { reserveHours: 2 }]);
  });

  test("one that came back and is taken out before it ran stays off", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    first.crash();
    const second = startApp();
    second.engine.remove(itemId);
    second.save(100);
    second.save(200);
    await settle();
    expect(second.ran).toEqual([]);
    second.crash();
    expect(startApp().items()).toEqual([]);
  });

  test("one that ended by its own fault stays off, as its page shows it", async () => {
    const first = startApp();
    first.enqueue("broken", ["auto"]);
    await settle();
    first.crash();
    expect(startApp().items()).toEqual([]);
  });
});

describe("a pause while an Auto works", () => {
  test("does not turn it off, in its first Run either", async () => {
    const first = startApp();
    const itemId = first.enqueue("long", ["auto"]);
    await settle();
    first.engine.pause();
    await settle();
    first.crash();

    const second = await startWithNewSave();
    expect(second.items().map(([id]) => id)).toEqual([itemId]);
    expect(second.ran).toEqual([]);
  });
});

describe("the end of the app", () => {
  test("turns nothing off, whatever its Runs do then", async () => {
    const first = startApp();
    const itemId = first.enqueue("long", ["auto"]);
    await settle();
    first.kept.stop();
    first.engine.stopAll();
    await settle();
    first.crash();
    expect(
      startApp()
        .items()
        .map(([id]) => id)
    ).toEqual([itemId]);
  });
});

describe("an Auto that ends because the backend is gone", () => {
  test("was not turned off, and comes back", async () => {
    const first = startApp();
    first.loseBackend();
    const itemId = first.enqueue("broken", ["auto"]);
    await settle();
    expect(first.items()).toEqual([]);
    expect(first.note()).toBe("backend-gone");
    first.crash();
    expect(
      startApp()
        .items()
        .map(([id]) => id)
    ).toEqual([itemId]);
  });

  test("stays off after clear all, also while another item runs", async () => {
    const first = startApp();
    first.loseBackend();
    first.enqueue("broken", ["auto"]);
    first.enqueue("long", ["merge"]);
    await settle();
    first.engine.clear();
    expect(first.note()).toBeNull();
    first.crash();
    expect(startApp().items()).toEqual([]);
  });

  test("stays off after a panic", async () => {
    const first = startApp();
    first.loseBackend();
    first.enqueue("broken", ["auto"]);
    await settle();
    first.engine.stopAll();
    first.crash();
    expect(startApp().items()).toEqual([]);
  });
});

describe("a returned Auto waits for a Save of after the app start", () => {
  const returned = async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    first.crash();
    return { app: startApp(), itemId };
  };

  test("no Save starts it but one whose game clock moved on", async () => {
    const { app } = await returned();
    await settle();
    expect(app.ran).toEqual([]);
    expect(app.engine.get().queue[0]?.waitsForSave).toBe(true);

    // The view's kept Save, then what the server has: written before.
    app.save(50, true);
    app.save(100);
    await settle();
    expect(app.ran).toEqual([]);

    // The same game data again, with a fresh `lastUpdated`.
    await Bun.sleep(2);
    app.save(100);
    await settle();
    expect(app.ran).toEqual([]);

    app.save(400);
    await settle();
    expect(app.ran).toHaveLength(1);
    expect(app.engine.get().queue[0]?.waitsForSave).toBeUndefined();
  });

  test("the server's first Save counts, though the view calls it cached at first", async () => {
    const { app } = await returned();
    const put = (clock: number, fromCache: boolean) =>
      app.saves.put(
        JSON.stringify({ data: { TimeAway: { GlobalTime: clock } } }),
        { fromCache }
      );
    put(50, true);
    put(100, true);
    put(100, false);
    await settle();
    expect(app.ran).toEqual([]);
    put(400, false);
    await settle();
    expect(app.ran).toHaveLength(1);
  });

  test("a Save from the cache does not count, however new its clock", async () => {
    const { app } = await returned();
    app.save(100);
    app.save(400, true);
    await settle();
    expect(app.ran).toEqual([]);
  });

  test("the first Save of another account does not count", async () => {
    const { app } = await returned();
    app.save(100);
    app.saves.put(null, { fromCache: false });
    app.save(400);
    await settle();
    expect(app.ran).toEqual([]);
    app.save(500);
    await settle();
    expect(app.ran).toHaveLength(1);
  });

  test("asked to run next, it still waits", async () => {
    const { app, itemId } = await returned();
    app.engine.runNext(itemId);
    await settle();
    expect(app.ran).toEqual([]);
  });

  test("what the player starts by hand does not wait", async () => {
    const { app } = await returned();
    app.enqueue("research", ["auto"]);
    await settle();
    expect(app.ran.map((r) => r.id)).toEqual(["research"]);
  });
});

describe("what is on disk does not read", () => {
  const GOOD = {
    scriptId: "sushi",
    itemId: "item-1",
    args: ["auto"],
    isOn: true,
  };
  test.each([
    ["half a file", '{"version":1,"isPaused":false,"autos":[{"scr'],
    ["an empty file", ""],
    [
      "another version",
      JSON.stringify({ version: 2, isPaused: false, autos: [GOOD] }),
    ],
    ["no word on the pause", JSON.stringify({ version: 1, autos: [GOOD] })],
    [
      "one bad item among good ones",
      JSON.stringify({
        version: 1,
        isPaused: false,
        autos: [GOOD, { ...GOOD, itemId: "../else" }],
      }),
    ],
  ])("%s starts nothing and says so", async (_name, text) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file(), text);
    const app = await startWithNewSave();
    expect(app.items()).toEqual([]);
    expect(app.ran).toEqual([]);
    expect(app.note()).toBe("unreadable");
  });

  test("no file at all is a first start and says nothing", () => {
    const app = startApp();
    expect(app.items()).toEqual([]);
    expect(app.note()).toBeNull();
  });

  test("a panic after it holds, even when the file would read later", async () => {
    writeFileSync(file(), "{");
    const app = startApp();
    app.engine.stopAll();
    app.crash();
    const next = startApp();
    expect(next.items()).toEqual([]);
    expect(next.note()).toBeNull();
  });

  test("an item that is no Auto, or of no Script, is left out", () => {
    writeFileSync(
      file(),
      JSON.stringify({
        version: 1,
        isPaused: false,
        autos: [
          GOOD,
          { ...GOOD, itemId: "item-2", args: ["merge"] },
          { ...GOOD, itemId: "item-3", scriptId: "gone" },
        ],
      })
    );
    expect(
      startApp()
        .items()
        .map(([id]) => id)
    ).toEqual(["item-1"]);
    // A build that knows them brings them back.
    expect(onDisk()).toMatchObject({
      autos: [
        { itemId: "item-1", isOn: true },
        { itemId: "item-3", isOn: true },
      ],
    });
  });
});

describe("a change that cannot be written", () => {
  test("is told to the player, and written once it can be", async () => {
    const app = startApp();
    app.enqueue("sushi", ["auto"]);
    await settle();
    rmSync(file());
    mkdirSync(join(file(), "in-the-way"), { recursive: true });
    app.engine.stopAll();
    expect(app.note()).toBe("not-kept");

    rmSync(file(), { recursive: true });
    await Bun.sleep(100);
    expect(app.note()).toBeNull();
    app.crash();
    expect(startApp().items()).toEqual([]);
  });
});

describe("a second app on the same data folder", () => {
  test("brings nothing back, says so, and writes nothing", async () => {
    const first = startApp();
    const itemId = first.enqueue("sushi", ["auto"]);
    await settle();
    const before = readFileSync(file(), "utf8");
    const filesBefore = readdirSync(dir).sort();

    const second = await startWithNewSave();
    expect(second.items()).toEqual([]);
    expect(second.ran).toEqual([]);
    expect(second.note()).toBe("other-app");

    second.enqueue("research", ["auto"]);
    second.engine.pause();
    second.engine.stopAll();
    await settle();
    expect(readFileSync(file(), "utf8")).toBe(before);
    expect(
      readdirSync(dir)
        .filter((f) => f !== "sessions")
        .sort()
    ).toEqual(filesBefore.filter((f) => f !== "sessions"));

    second.crash();
    first.crash();
    expect(
      startApp()
        .items()
        .map(([id]) => id)
    ).toEqual([itemId]);
  });
});
