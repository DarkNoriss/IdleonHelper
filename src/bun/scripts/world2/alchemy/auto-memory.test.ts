import { describe, expect, test } from "bun:test";
import type { AlchemyDay } from "../../../../shared/alchemy/due";
import type { AlchemyAutoState } from "../../../../types/scripts";
import { createAutoMemory } from "./auto-memory";

const MINUTE = 60_000;
const NEXT = { at: 7, why: "regular" } as const;

const setUp = (kept: AlchemyDay | null | "unreadable" = null) => {
  const writes: AlchemyDay[] = [];
  const states: AlchemyAutoState[] = [];
  const logs: string[] = [];
  let reads = 0;
  const auto = createAutoMemory({
    store: {
      read: () => {
        reads++;
        if (kept === "unreadable") {
          throw new Error("no access");
        }
        return kept;
      },
      write: (day) => writes.push(day),
    },
    publish: (state) => states.push(state),
    log: (_, msg) => logs.push(msg),
  });
  return { auto, writes, states, logs, reads: () => reads };
};

describe("what was done of the day", () => {
  const DAY: AlchemyDay = { reset: 5, fullAt: 3, ended: ["coins"] };

  test("is read from disk once, and written only when it changed", () => {
    const { auto, writes, reads } = setUp(DAY);
    expect(auto.day(5)).toEqual(DAY);
    expect(auto.day(null)).toEqual(DAY);
    auto.keepDay({ ...DAY });
    expect(writes).toEqual([]);
    const next = { ...DAY, fullAt: 4 };
    auto.keepDay(next);
    expect(writes).toEqual([next]);
    expect(auto.day(5)).toEqual(next);
    expect(reads()).toBe(1);
  });

  test("counts as a new day when it does not read, and says so", () => {
    const { auto, logs } = setUp("unreadable");
    expect(auto.day(5)).toEqual({ reset: 5, fullAt: null, ended: [] });
    expect(logs.join()).toContain("no access");
  });

  test("outlives a Game restart", () => {
    const { auto } = setUp(DAY);
    auto.day(5);
    auto.fail(["vials"], 0);
    auto.forgetGame();
    expect(auto.day(5)).toEqual(DAY);
    expect(auto.session().failed).toBeNull();
  });
});

describe("what went wrong", () => {
  test("comes back later each time, at most after an hour", () => {
    const { auto } = setUp();
    auto.begin("a", false);
    expect(
      Array.from({ length: 6 }, () => auto.fail(["vials"], 0) / MINUTE)
    ).toEqual([5, 10, 20, 40, 60, 60]);
    auto.wentWell();
    expect(auto.session().failed).toBeNull();
    expect(auto.fail(["vials"], 0)).toBe(5 * MINUTE);
    // A new start of the Auto forgets it.
    auto.begin("b", false);
    expect(auto.session().failed).toBeNull();
    expect(auto.fail(["vials"], 0)).toBe(5 * MINUTE);
  });

  test("Frozen Frames wait from 1 to 10 minutes", () => {
    const { auto } = setUp();
    expect(
      Array.from({ length: 5 }, () => auto.frozenUntil(0) / MINUTE)
    ).toEqual([1, 2, 4, 8, 10]);
  });
});

describe("when it comes back", () => {
  test("a Run asked for some jobs keeps it, also when that Run is cut off", () => {
    const { auto, states } = setUp();
    expect(auto.begin("a", false)).toBe(true);
    auto.ends(NEXT, null);
    expect(auto.begin("a", true)).toBe(false);
    expect(auto.planned()).toEqual(NEXT);
    auto.ends(null, null);
    auto.begin("a", true);
    expect(auto.planned()).toEqual(NEXT);
    auto.ends(NEXT, "no");
    expect(states.at(-1)).toEqual({
      sessionId: "a",
      running: null,
      next: NEXT,
      failure: "no",
    });
    auto.begin("b", false);
    expect(auto.planned()).toBeNull();
  });
});
