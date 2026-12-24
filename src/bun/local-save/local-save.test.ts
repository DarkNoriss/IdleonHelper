// The Local save's reader (#459, tested as #481 settled): on a LevelDB that
// Chromium wrote, with made-up content (`testing/make-leveldb.ts`). Damage is
// made from those files here; the file functions are handed in, so a test sees
// what was asked for.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  characterPlace,
  createLocalSaveReader,
  type LocalSaveFiles,
  type LocalSaveReading,
  longestWriteGapMs,
  parseLocalSave,
} from "./local-save";
import { madeUpSave, NAMES, SAVES } from "./testing/made-up-saves";

const DATA = path.join(import.meta.dir, "testing", "leveldb");
/** One write each: no save, then the three states of `SAVES`. */
const NO_SAVE = "000005.ldb";
const FIRST = "000008.ldb";
const SECOND = "000011.ldb";
const NEWEST = "000012.log";

const DIR = "C:\\made-up";

const error = (code: string) => Object.assign(new Error(code), { code });

/** The game's folder in memory, with the files a running game has beside the data. */
const folder = (names: readonly string[] = readdirSync(DATA)) => {
  const contents = new Map<string, Buffer>(
    names.map((name) => [name, readFileSync(path.join(DATA, name))])
  );
  for (const name of ["CURRENT", "LOCK", "LOG", "LOG.old", "MANIFEST-000002"]) {
    contents.set(name, Buffer.from("not for the reader"));
  }
  const changedAt = new Map<string, number>();
  const asked: string[] = [];
  const reads: string[] = [];
  const get = (file: string): Buffer => {
    expect(path.dirname(file)).toBe(DIR);
    const name = path.basename(file);
    asked.push(name);
    const bytes = contents.get(name);
    if (bytes === undefined) {
      throw error("ENOENT");
    }
    return bytes;
  };
  const files: LocalSaveFiles = {
    list: () => [...contents.keys()],
    stat: (file) => ({
      size: get(file).length,
      mtimeMs: changedAt.get(path.basename(file)) ?? 0,
    }),
    read: (file) => {
      reads.push(path.basename(file));
      return get(file);
    },
  };
  return { contents, changedAt, asked, reads, files };
};

const read = (files: LocalSaveFiles): LocalSaveReading =>
  createLocalSaveReader(files)(DIR);

const flipped = (bytes: Buffer, at: number): Buffer => {
  const copy = Buffer.from(bytes);
  copy[at]! ^= 0xff;
  return copy;
};

const NEWEST_SAVE = {
  heartbeat: 1_700_000_360_750,
  cloudsaveTimer: 1360,
  character: "Zoë Test",
  names: [...NAMES],
};
const SECOND_SAVE = {
  heartbeat: 1_700_000_180_500,
  cloudsaveTimer: 1180,
  character: "Sample3",
};

describe("the Local save", () => {
  test("gives the newest write's values and its size", () => {
    expect(read(folder().files)).toEqual({
      ok: true,
      // The text and Chromium's one byte before it.
      save: { ...NEWEST_SAVE, bytes: SAVES[2]!.length + 1 },
    });
  });

  test("is read from the tables too, which Chromium packed", () => {
    const { contents, files } = folder([NO_SAVE, FIRST, SECOND]);
    expect(contents.get(SECOND)!.length).toBeLessThan(SAVES[1]!.length * 0.8);
    expect(read(files)).toMatchObject({ ok: true, save: SECOND_SAVE });
  });

  test("LOCK is never opened, nor any file but the data", () => {
    const { asked, files } = folder();
    read(files);
    expect([...new Set(asked)].sort()).toEqual([
      NO_SAVE,
      FIRST,
      SECOND,
      NEWEST,
    ]);
  });
});

describe("only when the files changed", () => {
  test("no file is read again while they stand still", () => {
    const { reads, files } = folder();
    const reader = createLocalSaveReader(files);
    const first = reader(DIR);
    const before = reads.length;
    expect(reader(DIR)).toEqual(first);
    expect(reads).toHaveLength(before);
  });

  test("a new file, a new size or a new time is a change", () => {
    const { contents, changedAt, reads, files } = folder([NO_SAVE, FIRST]);
    const reader = createLocalSaveReader(files);
    expect(reader(DIR)).toMatchObject({ save: { cloudsaveTimer: 1000 } });

    contents.set(SECOND, readFileSync(path.join(DATA, SECOND)));
    expect(reader(DIR)).toMatchObject({ save: SECOND_SAVE });

    const log = readFileSync(path.join(DATA, NEWEST));
    contents.set(NEWEST, log.subarray(0, 1000));
    expect(reader(DIR)).toMatchObject({ save: SECOND_SAVE });
    contents.set(NEWEST, log);
    expect(reader(DIR)).toMatchObject({ save: NEWEST_SAVE });

    const before = reads.length;
    changedAt.set(NEWEST, 1);
    expect(reader(DIR)).toMatchObject({ save: NEWEST_SAVE });
    expect(reads.length).toBeGreaterThan(before);
  });
});

describe("damage", () => {
  test("a last write cut in half: the version before it counts", () => {
    const { contents, files } = folder();
    const log = contents.get(NEWEST)!;
    // In its first log block, and in its second.
    for (const half of [log.length / 4, log.length - 2000]) {
      contents.set(NEWEST, log.subarray(0, half));
      expect(read(files)).toMatchObject({ ok: true, save: SECOND_SAVE });
    }
  });

  test("a wrong checksum in the last write: the version before it counts", () => {
    const { contents, files } = folder();
    const log = contents.get(NEWEST)!;
    for (const at of [1000, 35_000]) {
      contents.set(NEWEST, flipped(log, at));
      expect(read(files)).toMatchObject({ ok: true, save: SECOND_SAVE });
    }
  });

  test("a table that fails its checksum or is cut may hide the newest version: damaged", () => {
    const { contents, files } = folder();
    const table = contents.get(SECOND)!;
    for (const broken of [
      flipped(table, 1000),
      table.subarray(0, 1000),
      Buffer.alloc(0),
    ]) {
      contents.set(SECOND, broken);
      expect(read(files)).toMatchObject({ ok: false, problem: "damaged" });
    }
  });

  test("a table that is still being written is there at the second try", () => {
    const { contents, files } = folder();
    const table = contents.get(SECOND)!;
    contents.set(SECOND, table.subarray(0, 1000));
    let lists = 0;
    const reading = read({
      ...files,
      list: (dir) => {
        if (++lists === 2) {
          contents.set(SECOND, table);
        }
        return files.list(dir);
      },
    });
    expect(reading).toMatchObject({ ok: true, save: NEWEST_SAVE });
  });

  test("a file that disappears while reading: one more try", () => {
    const { contents, files } = folder();
    let lists = 0;
    const reading = read({
      list: (dir) => {
        lists++;
        return files.list(dir);
      },
      stat: files.stat,
      read: (file) => {
        // The game packed its tables together meanwhile.
        contents.delete(FIRST);
        return files.read(file);
      },
    });
    expect(reading).toMatchObject({ ok: true, save: NEWEST_SAVE });
    expect(lists).toBe(2);
  });

  test("a file that cannot be read twice: unreadable, and not kept as the answer", () => {
    const { files } = folder();
    let refusals = 0;
    let refuse = true;
    const reader = createLocalSaveReader({
      ...files,
      read: (file) => {
        if (refuse) {
          refusals++;
          throw error("EBUSY");
        }
        return files.read(file);
      },
    });
    expect(reader(DIR)).toEqual({
      ok: false,
      problem: "unreadable",
      detail: "a file cannot be read (EBUSY)",
    });
    expect(refusals).toBe(2);
    refuse = false;
    expect(reader(DIR)).toMatchObject({ ok: true });
  });

  test("no folder", () => {
    // On the disk itself: the reader's own file functions.
    expect(createLocalSaveReader()(path.join(DATA, "not-there"))).toMatchObject(
      { ok: false, problem: "no-folder" }
    );
  });

  test("no save", () => {
    expect(read(folder([NO_SAVE]).files)).toMatchObject({
      ok: false,
      problem: "no-save",
    });
    expect(read(folder([]).files)).toMatchObject({
      ok: false,
      problem: "no-save",
    });
  });

  test("a save without a Heartbeat says so, and no value", () => {
    const save = madeUpSave({
      minimizeTime: null,
      cloudsaveTimer: 1,
      character: "Mock_One",
      names: NAMES,
    });
    expect(() => parseLocalSave(save)).toThrow("MinimizeTime is no number");
    expect(() => parseLocalSave("n")).toThrow("the save is no object");
  });

  test("a save without the game's own clock can be read", () => {
    const save = madeUpSave({
      minimizeTime: "i1700000000",
      cloudsaveTimer: null,
      character: "Mock_One",
      names: NAMES,
    });
    expect(parseLocalSave(save)).toMatchObject({
      heartbeat: 1_700_000_000_000,
      cloudsaveTimer: null,
      character: "Mock_One",
    });
  });

  test("a save cut anywhere throws, and the message names nobody", () => {
    const save = madeUpSave({
      minimizeTime: "z",
      cloudsaveTimer: 1,
      character: "Mock_One",
      names: NAMES,
    });
    for (let length = 0; length < save.length; length++) {
      let message = "";
      try {
        parseLocalSave(save.slice(0, length));
      } catch (thrown) {
        message = (thrown as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toMatch(/Mock|Zo|Sample/);
    }
  });
});

describe("the character in play", () => {
  test("has its place in the list", () => {
    expect(characterPlace(NEWEST_SAVE)).toBe(1);
  });

  test("has none when its name is not in the list", () => {
    const reading = read(folder([NO_SAVE, FIRST]).files);
    expect(reading).toMatchObject({
      ok: true,
      save: { character: "Nobody_Here", names: [...NAMES] },
    });
    expect(reading.ok && characterPlace(reading.save)).toBeNull();
  });

  test("has none when nobody is picked", () => {
    for (const character of [null, ""]) {
      const save = parseLocalSave(
        madeUpSave({
          minimizeTime: "i1700000000",
          cloudsaveTimer: 1,
          character,
          names: ["", ...NAMES],
        })
      );
      expect(save.character).toBeNull();
      expect(characterPlace(save)).toBeNull();
    }
  });
});

test("the longest gap between two writes grows with the save", () => {
  // Measured: 177 s for 5.15 MB (#224, #452).
  expect(Math.round(longestWriteGapMs(5_155_000) / 1000)).toBe(177);
  expect(longestWriteGapMs(10_310_000)).toBe(2 * longestWriteGapMs(5_155_000));
  expect(longestWriteGapMs(1000)).toBe(60_000);
});
