import { describe, expect, it } from "bun:test";
import {
  afterLook,
  HUNT_TIME_MS,
  type HuntCounts,
  huntJobs,
  isHuntLapsed,
  isHuntTimeUp,
  listsDifferAt,
  newHunt,
} from "./hunt";

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const counts = (edit: Partial<HuntCounts> = {}): HuntCounts => ({
  ...newHunt(START),
  startedAt: START,
  rounds: 1,
  hasNewCogs: true,
  collectedLast: 40,
  ...edit,
});
const LOOKED = { isGain: false, room: 40, now: START + 10 * MINUTE };

describe("rounds without gain", () => {
  it("count only when a Save has shown new Cogs", () => {
    expect(afterLook(counts(), LOOKED).withoutGain).toBe(1);
    expect(afterLook(counts({ hasNewCogs: false }), LOOKED).withoutGain).toBe(
      0
    );
    // The same Cogs do not count twice.
    const once = afterLook(counts(), LOOKED);
    expect(afterLook(once, LOOKED).withoutGain).toBe(1);
  });

  it("a gain sets them back to 0", () => {
    const next = afterLook(counts({ withoutGain: 4 }), {
      ...LOOKED,
      isGain: true,
    });
    expect(next).toMatchObject({ withoutGain: 0, closing: null });
  });

  it("the fifth in a row closes the hunt", () => {
    const fourth = afterLook(counts({ withoutGain: 3 }), LOOKED);
    expect(fourth).toMatchObject({ withoutGain: 4, closing: null });
    const fifth = afterLook({ ...fourth, hasNewCogs: true }, LOOKED);
    expect(fifth.closing).toEqual({
      reason: "noGain",
      since: LOOKED.now,
      isLaid: false,
    });
  });
});

describe("the other reasons to end", () => {
  it("60 minutes from its first input", () => {
    const at = (now: number, edit: Partial<HuntCounts> = {}) =>
      afterLook(counts(edit), { ...LOOKED, now }).closing?.reason;
    expect(at(START + HUNT_TIME_MS - 1)).toBeUndefined();
    expect(at(START + HUNT_TIME_MS)).toBe("time");
    // The wait before its first input does not count.
    expect(at(START + HUNT_TIME_MS, { startedAt: null })).toBeUndefined();
  });

  it("fewer than 10 places above those kept free", () => {
    const at = (room: number) =>
      afterLook(counts(), { ...LOOKED, room }).closing?.reason;
    expect(at(10)).toBeUndefined();
    expect(at(9)).toBe("littleRoom");
  });

  it("the round before collected no Cog; one that broke off does not tell", () => {
    const at = (collectedLast: number | null) =>
      afterLook(counts({ hasNewCogs: false, collectedLast }), LOOKED).closing
        ?.reason;
    expect(at(0)).toBe("nothingCollected");
    expect(at(null)).toBeUndefined();
  });

  it("the first that holds is named, and it stays", () => {
    const now = START + HUNT_TIME_MS;
    const closing = afterLook(counts({ withoutGain: 4 }), {
      isGain: false,
      room: 0,
      now,
    });
    expect(closing.closing?.reason).toBe("noGain");
    const later = afterLook(closing, { isGain: true, room: 50, now });
    expect(later.closing).toEqual(closing.closing);
  });
});

describe("the jobs of a Run", () => {
  const closing = (isLaid: boolean) =>
    counts({ closing: { reason: "time", since: START, isLaid } });

  it("a round does what there is to do, and always collects", () => {
    expect(huntJobs(counts(), { isGain: false, trashable: 0 })).toEqual({
      trash: false,
      board: false,
      collect: true,
    });
  });

  it("a closing one collects nothing, and after a laying it only trashes", () => {
    const found = { isGain: true, trashable: 3 };
    expect(huntJobs(closing(false), found)).toEqual({
      trash: true,
      board: true,
      collect: false,
    });
    expect(huntJobs(closing(true), found)).toEqual({
      trash: true,
      board: false,
      collect: false,
    });
  });
});

it("a hunt that never said that it ended is over half an hour after its time", () => {
  const begun = newHunt(START);
  expect(isHuntTimeUp(begun, START + HUNT_TIME_MS)).toBe(true);
  expect(isHuntLapsed(begun, START + HUNT_TIME_MS + 29 * MINUTE)).toBe(false);
  expect(isHuntLapsed(begun, START + HUNT_TIME_MS + 30 * MINUTE)).toBe(true);
});

it("the places that are not on every list", () => {
  const list = (...places: number[]) => ({ goal: "auto" as const, places });
  expect(listsDifferAt([])).toEqual([]);
  expect(listsDifferAt([list(3, 1), list(1, 3)])).toEqual([]);
  expect(listsDifferAt([list(3, 1), list(1), list(1, 2)])).toEqual([2, 3]);
});
