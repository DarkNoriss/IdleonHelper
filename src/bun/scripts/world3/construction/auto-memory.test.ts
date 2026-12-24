import { describe, expect, test } from "bun:test";
import type { DueSave, NextRun } from "../../../../shared/construction/due";
import { createAutoMemory } from "./auto-memory";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("what a Run comes for", () => {
  const BOARD: NextRun = { at: 0, jobs: ["board"], why: "newerSave" };

  test("all at first, then what the last one said", () => {
    const auto = createAutoMemory();
    auto.begin("a");
    expect(auto.asked(0)).toBe("all");
    auto.session().lastCycleAt = 0;
    auto.ends(BOARD, null);
    auto.begin("a");
    expect(auto.asked(MINUTE)).toEqual(["board"]);
    // Another Script may have held the Queue until the regular time.
    expect(auto.asked(4 * HOUR)).toBe("all");
  });

  test("all again after a new start", () => {
    const auto = createAutoMemory();
    auto.begin("a");
    auto.ends(BOARD, null);
    auto.begin("b");
    expect(auto.asked(0)).toBe("all");
  });
});

describe("failed jobs", () => {
  test("come back later each time, at most after an hour", () => {
    const auto = createAutoMemory();
    auto.begin("a");
    const minutes = Array.from({ length: 6 }, () => {
      auto.fail(["trash"], ["trash"], 0);
      return auto.session().failed!.at / MINUTE;
    });
    expect(minutes).toEqual([5, 10, 20, 40, 60, 60]);
  });

  test("a Run for one of them leaves the others failed", () => {
    const auto = createAutoMemory();
    auto.begin("a");
    auto.fail(["trash", "board"], "all", 0);
    auto.wentWell(["board"]);
    expect(auto.session().failed?.jobs).toEqual(["trash"]);
    auto.wentWell("all");
    expect(auto.session().failed).toBeNull();
    auto.fail(["trash"], "all", 0);
    expect(auto.session().failed!.at).toBe(5 * MINUTE);
  });

  test("Frozen Frames wait from 1 to 10 minutes", () => {
    const auto = createAutoMemory();
    expect(Array.from({ length: 5 }, auto.frozenMinutes)).toEqual([
      1, 2, 4, 8, 10,
    ]);
  });
});

test("the Save the app started with is no new one, nor is one from the cache", () => {
  const auto = createAutoMemory();
  expect(auto.isNewSave(0)).toBe(false);
  expect(createAutoMemory().isNewSave(7)).toBe(false);
  expect(auto.isNewSave(7)).toBe(true);
  const other = createAutoMemory();
  other.isNewSave(7);
  expect(other.isNewSave(7)).toBe(false);
  expect(other.isNewSave(8)).toBe(true);
});

test("how long a Full Building held its Trimmed slot", () => {
  const auto = createAutoMemory();
  const look = (full: boolean, hours: number | null, receivedAt: number) =>
    ({
      receivedAt,
      buildings: { levelling: [{ building: 3, counts: true, full, hours }] },
    }) as unknown as DueSave;
  auto.sawBuildings(look(false, 1, 0));
  auto.sawBuildings(look(true, null, 2 * HOUR));
  expect(auto.heldFull(3, 3 * HOUR)).toBe(2 * HOUR);
  expect(auto.heldFull(3, 3 * HOUR)).toBeNull();
});
