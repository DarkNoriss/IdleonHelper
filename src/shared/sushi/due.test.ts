import { expect, test } from "bun:test";
import { decideDue, dueWords } from "./due";

const HOUR = 3_600_000;
const RESET = 1_800_000_000_000;
const NOW = RESET - 5 * HOUR;

test("the step is due once in each day from reset to reset", () => {
  const decide = (lastCycleAt: number | null, now = NOW) =>
    decideDue({ lastCycleAt, resetAt: RESET, now }).due;
  expect(decide(null)).toBe(true);
  expect(decide(RESET - 24 * HOUR - 1)).toBe(true);
  expect(decide(RESET - 24 * HOUR)).toBe(false);
  expect(decide(NOW)).toBe(false);
});

test("it is not known without the reset, or once that has passed", () => {
  const unknown = decideDue({ lastCycleAt: NOW, resetAt: null, now: NOW });
  expect(unknown).toEqual({ due: null, why: "resetUnknown" });
  expect(dueWords(unknown).state).toBe("not known");
  expect(
    decideDue({ lastCycleAt: null, resetAt: RESET, now: RESET }).due
  ).toBeNull();
});
