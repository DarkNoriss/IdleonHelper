// The record of a character off its map over an app start (#723, ADR 0110).

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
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
import type { Stranded } from "./go-away";
import {
  createKeptStranded,
  HONOURED_MS,
  type KeptStrandedDeps,
} from "./kept-stranded";

const LEFT: Stranded = { character: 2, on: [300, 251], home: 251, auto: "on" };
const START = 1_800_000_000_000;
let dir = "";
let clock = START;
const logs: string[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kept-stranded-"));
  clock = START;
  logs.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const file = () => join(dir, "research", "left-character.json");
/** What one start of the app has. */
const startApp = (deps: KeptStrandedDeps = {}) =>
  createKeptStranded({
    file,
    now: () => clock,
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    ...deps,
  });

test("the next start of the app has the record and its Queue item", () => {
  startApp().set(LEFT, "item-1");
  const next = startApp();
  expect(next.get()).toEqual(LEFT);
  expect(next.itemId()).toBe("item-1");
  next.set(null, "item-1");
  expect(existsSync(file())).toBe(false);
  expect(startApp().get()).toBeNull();
  expect(logs).toEqual([]);
});

describe("a record is followed for 24 hours", () => {
  const tooOld = () => {
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("its own map was Gooble Goop Creek");
    expect(logs[0]).toContain("AUTO was on");
    expect(existsSync(file())).toBe(false);
  };

  test("from its last write on", () => {
    const first = startApp();
    first.set(LEFT, "item-1");
    clock += HONOURED_MS - 1;
    first.set(LEFT, "item-1");
    clock += HONOURED_MS - 1;
    expect(startApp().get()).toEqual(LEFT);
    clock += 1;
    expect(startApp().get()).toBeNull();
    tooOld();
  });

  test("also when it grows old while the app runs", () => {
    startApp().set(LEFT, "item-1");
    const next = startApp();
    clock += HONOURED_MS;
    expect(next.get()).toBeNull();
    expect(next.get()).toBeNull();
    tooOld();
  });

  test("one from the future is as unsure", () => {
    startApp().set(LEFT, "item-1");
    clock -= HONOURED_MS;
    expect(startApp().get()).toBeNull();
    tooOld();
  });
});

describe("a Game restart marks the record", () => {
  test("in memory and on disk, with the time of its last write", () => {
    const kept = startApp();
    kept.set(LEFT, "item-1");
    clock += HONOURED_MS - 1;
    kept.gameRestarted();
    const marked: Stranded = { ...LEFT, gameRestarted: true };
    expect(kept.get()).toEqual(marked);
    expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({
      version: 1,
      stranded: marked,
      itemId: "item-1",
      writtenAt: START,
    });
    expect(startApp().get()).toEqual(marked);
    clock += 1;
    expect(kept.get()).toBeNull();
    expect(startApp().get()).toBeNull();
  });

  test("until it is written anew", () => {
    const kept = startApp();
    kept.set(LEFT, "item-1");
    kept.gameRestarted();
    kept.set(LEFT, "item-1");
    expect(kept.get()).toEqual(LEFT);
    expect(startApp().get()).toEqual(LEFT);
  });

  test("once, and not without a record", () => {
    const written: string[] = [];
    const kept = startApp({ write: (_, text) => written.push(text) });
    kept.gameRestarted();
    expect(kept.get()).toBeNull();
    expect(written).toEqual([]);
    kept.set(LEFT, "item-1");
    kept.gameRestarted();
    kept.gameRestarted();
    expect(written).toHaveLength(2);
  });
});

test.each([
  '{"version":1,"stranded":{"character":2,"on":[300',
  JSON.stringify({
    version: 1,
    stranded: { ...LEFT, on: [] },
    itemId: "item-1",
    writtenAt: START,
  }),
  JSON.stringify({ version: 2, stranded: LEFT, itemId: "a", writtenAt: START }),
  "null",
])("a file that does not read is dropped, and the log has it: %s", (text) => {
  mkdirSync(join(dir, "research"));
  writeFileSync(file(), text);
  expect(startApp().get()).toBeNull();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toContain("does not read");
  expect(logs[0]).toContain(text);
  expect(existsSync(file())).toBe(false);
});

test("a write that fails is said, and the app still knows the way", () => {
  const kept = startApp({
    write: () => {
      throw new Error("the disk is full");
    },
  });
  kept.set(LEFT, "item-1");
  expect(kept.get()).toEqual(LEFT);
  expect(logs[0]).toContain("the disk is full");
});

test("without a file nothing is written", () => {
  const written: string[] = [];
  const kept = startApp({ file: undefined, write: (_, t) => written.push(t) });
  kept.set(LEFT, "item-1");
  expect(kept.get()).toEqual(LEFT);
  expect(written).toEqual([]);
});

test("a write leaves the whole record under its own name only", () => {
  startApp().set(LEFT, "item-1");
  expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({
    version: 1,
    stranded: LEFT,
    itemId: "item-1",
    writtenAt: START,
  });
  expect(existsSync(`${file()}.new`)).toBe(false);
});
