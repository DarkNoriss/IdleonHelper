// Research Auto after the app died in the middle of a Research Cycle (#723, ADR
// 0110): each start of the app has new memories over the same data folder.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { replaceFile } from "../../../utils/replace-file";
import type { Stranded } from "../../_shared/away/go-away";
import {
  createKeptStranded,
  HONOURED_MS,
} from "../../_shared/away/kept-stranded";
import { FrozenFrames } from "../../_shared/back-off";
import { beforeAuto, runResearchAuto } from "./auto";
import { createAutoMemory } from "./auto-memory";
import { CHARACTER, createAutoSim, SMALL } from "./testing/auto-sim";

const MIN = 60_000;
const HOME = 251;
const TOWN = 300;
const ITEM = "item-1";

let dir = "";
/** Between two starts of the app. */
let later = 0;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "research-start-"));
  later = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const file = () => join(dir, "research", "left-character.json");
const onDisk = () =>
  existsSync(file())
    ? (JSON.parse(readFileSync(file(), "utf8")) as { stranded: Stranded })
        .stranded
    : null;

/** One start of the app, with the game as it stands. */
const startApp = (game: { map?: number; auto?: "on" | "off" } = {}) => {
  let clock = () => 1_800_000_000_000;
  const kept: string[] = [];
  const written: string[] = [];
  const left = createKeptStranded({
    file,
    now: () => clock() + later,
    log: (level, msg) => kept.push(`${level}: ${msg}`),
    write: (to, text) => {
      written.push(text);
      replaceFile(to, text);
    },
  });
  const auto = createAutoMemory(
    () => {},
    () => null,
    left
  );
  const run = createAutoSim({
    points: 0,
    account: SMALL,
    ...game,
    autoMemory: auto,
  });
  clock = run.deps.now;
  run.deps.sessionId = ITEM;
  run.saves.push(...Array<number>(20).fill(MIN));
  /** The next drag of a Lens does this. */
  const onDrag = (then: () => Promise<never>) => {
    const { drag } = run.deps.game;
    run.deps.game.drag = () => {
      run.deps.game.drag = drag;
      return then();
    };
  };
  return { ...run, kept, left, written, onDrag };
};

/** The process is gone while the character stands at the desk: nothing of it
 *  goes on, not even to say so. */
const dieAtDesk = async () => {
  const app = startApp();
  await new Promise<void>((died, failed) => {
    app.onDrag(() => {
      died();
      return new Promise<never>(() => {});
    });
    runResearchAuto(app.deps).then(
      () => failed(new Error("the app did not die")),
      failed
    );
  });
  expect(app.character).toMatchObject({ map: TOWN, auto: "off" });
  return app;
};

describe("the way home on disk", () => {
  test("is there when the game gets the TELEPORT and when AUTO goes off", async () => {
    const app = startApp();
    const { click } = app.deps.game;
    const before: unknown[] = [];
    app.deps.game.click = async (...args) => {
      const { map, auto } = app.character;
      const record = onDisk();
      await click(...args);
      if (app.character.map !== map) {
        before.push(["teleport", record]);
      } else if (app.character.auto !== auto) {
        before.push(["auto", record]);
      }
    };
    await runResearchAuto(app.deps);
    const way = { character: CHARACTER, home: HOME, auto: "on" };
    expect(before).toEqual([
      ["auto", { ...way, on: [HOME] }],
      ["teleport", { ...way, on: [HOME, TOWN] }],
      ["teleport", { ...way, on: [TOWN, HOME] }],
      ["auto", { ...way, on: [TOWN, HOME] }],
    ]);
    expect(onDisk()).toBeNull();
    // ADR 0014: few and small, as each holds the main thread.
    expect(app.written).toHaveLength(4);
    expect(Math.max(...app.written.map((text) => text.length))).toBeLessThan(
      400
    );
  });

  test("brings the character home after the app died, with AUTO on", async () => {
    await dieAtDesk();
    const next = startApp({ map: TOWN, auto: "off" });
    await runResearchAuto(next.deps);
    expect(next.character).toMatchObject({ map: HOME, auto: "on" });
    expect(next.auto.state()!.leftFrom).toBeNull();
    expect(onDisk()).toBeNull();
  });

  test("is not followed when the character stands elsewhere by the screen", async () => {
    await dieAtDesk();
    const next = startApp({ map: 305, auto: "off" });
    await runResearchAuto(next.deps);
    expect(next.character).toMatchObject({ map: 305, auto: "off" });
    expect(onDisk()).toBeNull();
  });

  test("is told at the app start, before the first Run", async () => {
    await dieAtDesk();
    expect(startApp().auto.state()).toMatchObject({
      sessionId: ITEM,
      running: null,
      leftFrom: HOME,
    });
  });

  test("older than 24 hours sends nothing, and the log has the map and AUTO", async () => {
    await dieAtDesk();
    later = HONOURED_MS + MIN;
    const next = startApp({ map: TOWN, auto: "off" });
    expect(next.input()).toEqual([]);
    expect(next.auto.state()).toBeNull();
    expect(next.auto.stranded()).toBeNull();
    expect(next.kept).toHaveLength(1);
    expect(next.kept[0]).toContain("its own map was Gooble Goop Creek");
    expect(next.kept[0]).toContain("AUTO was on");
    expect(onDisk()).toBeNull();
  });

  test("that grows old while the app runs is no longer told", async () => {
    await dieAtDesk();
    const next = startApp();
    later = HONOURED_MS + MIN;
    expect(next.auto.stranded()).toBeNull();
    expect(next.auto.state()!.leftFrom).toBeNull();
  });

  test("that another Auto was the first to find too old is no longer told", async () => {
    await dieAtDesk();
    const next = startApp();
    later = HONOURED_MS + MIN;
    expect(next.left.get()).toBeNull();
    expect(next.auto.state()!.leftFrom).toBe(HOME);
    expect(next.auto.stranded()).toBeNull();
    expect(next.auto.state()!.leftFrom).toBeNull();
  });
});

describe("the way home is gone from the disk", () => {
  test("after the player's stop", async () => {
    const app = startApp();
    app.onDrag(() => Promise.reject(new OperationCancelledError()));
    await expect(runResearchAuto(app.deps)).rejects.toThrow(
      OperationCancelledError
    );
    expect(app.character.map).toBe(TOWN);
    expect(onDisk()).toBeNull();
    app.auto.cutOff(false);
    expect(onDisk()).toBeNull();
  });
});

describe("a Game restart", () => {
  test("keeps the way home for an app that ends before the next Run", async () => {
    const app = startApp();
    app.onDrag(() => Promise.reject(new FrozenFrames("nothing changes")));
    await runResearchAuto(app.deps);
    app.auto.forgetGame();
    expect(onDisk()).toMatchObject({ on: [TOWN], home: HOME });
    expect(onDisk()).toEqual(app.auto.stranded());
    const next = startApp({ map: TOWN, auto: "off" });
    await runResearchAuto(next.deps);
    expect(next.character).toMatchObject({ map: HOME, auto: "on" });
    expect(onDisk()).toBeNull();
  });
});

describe("a Run that a frozen game cut off", () => {
  const cutOff = async () => {
    const app = startApp();
    app.onDrag(() => Promise.reject(new OperationCancelledError()));
    await runResearchAuto(app.deps).catch(() => {});
    app.auto.cutOff(true);
    return app;
  };

  test("keeps its way home for an app that ends before it starts over", async () => {
    await cutOff();
    const next = startApp({ map: TOWN, auto: "off" });
    await runResearchAuto(next.deps);
    expect(next.character).toMatchObject({ map: HOME, auto: "on" });
  });

  test("and a player's stop on that way drops it", async () => {
    const { deps, auto } = await cutOff();
    await expect(
      beforeAuto({ ...deps, auto, keepWayHome: () => {} }, () =>
        Promise.reject(new OperationCancelledError())
      )
    ).rejects.toThrow(OperationCancelledError);
    expect(onDisk()).toBeNull();
    expect(auto.stranded()).toBeNull();
  });
});

describe("a character that another Auto has off its map", () => {
  const AWAY = "Minehead has the character";

  test("is not moved, and Research looks again in 5 minutes", async () => {
    const app = startApp({ map: TOWN, auto: "off" });
    app.deps.awayFor = (character) => (character === CHARACTER ? AWAY : null);
    const { nextRunAt, work } = await runResearchAuto(app.deps);
    expect(app.input()).toEqual([]);
    expect(nextRunAt - app.deps.now()).toBe(5 * MIN);
    expect(work).toEqual({ kind: "failed", why: AWAY, mayTryAgain: true });
  });

  test("goes home first when Research has a way home of its own", async () => {
    await dieAtDesk();
    const next = startApp({ map: TOWN, auto: "off" });
    next.deps.awayFor = () => AWAY;
    await runResearchAuto(next.deps);
    expect(next.character).toMatchObject({ map: HOME, auto: "on" });
  });

  test("is not moved when Research's way home is another character's", async () => {
    const app = startApp({ map: TOWN, auto: "off" });
    const other: Stranded = {
      character: CHARACTER + 1,
      on: [TOWN],
      home: HOME,
      auto: "on",
    };
    app.left.set(other, ITEM);
    app.deps.awayFor = (character) => (character === CHARACTER ? AWAY : null);
    const { work } = await runResearchAuto(app.deps);
    expect(app.input()).toEqual([]);
    expect(work).toEqual({ kind: "failed", why: AWAY, mayTryAgain: true });
    expect(onDisk()).toEqual(other);
  });
});
