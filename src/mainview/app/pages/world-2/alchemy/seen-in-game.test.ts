import { expect, test } from "bun:test";
import { account } from "@/shared/alchemy/testing/account";
import { offToday, withUpgradesSeen } from "./seen-in-game";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const AT = 1_800_000_000_000;

test("what the Script saw counts until a Save can show it", () => {
  const saved = account({ particleUpgradesLeft: 20 });
  const left = (savedAt: number | null) =>
    withUpgradesSeen(saved, savedAt, { left: 3, seenAt: AT })
      .particleUpgradesLeft;
  expect(left(AT - HOUR)).toBe(3);
  expect(left(AT + 4 * MINUTE)).toBe(3);
  expect(left(null)).toBe(3);
  expect(left(AT + 5 * MINUTE)).toBe(20);
});

test("with nothing newer it is the same object, so nothing is planned anew", () => {
  const saved = account({ particleUpgradesLeft: 20 });
  expect(withUpgradesSeen(saved, AT, null)).toBe(saved);
  expect(withUpgradesSeen(saved, AT, { left: 20, seenAt: AT })).toBe(saved);
});

test("a price that was off is told until a Save of the next Game day", () => {
  const off = [{ bubble: 6, shown: "2", worked: "1", at: AT }];
  const resetAt = AT + 2 * HOUR;
  expect(offToday(off, AT - HOUR, resetAt)).toEqual(off);
  expect(offToday(off, AT + HOUR, resetAt)).toEqual(off);
  expect(offToday(off, AT + 3 * HOUR, resetAt)).toEqual([]);
  expect(offToday(off, AT + 3 * HOUR, null)).toEqual(off);
  // By the reset after the next one, too.
  expect(offToday(off, AT + 3 * HOUR, resetAt + 24 * HOUR)).toEqual([]);
});
