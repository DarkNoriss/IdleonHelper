import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coinDayOf, createCoinDayStore } from "./coin-day";

const HOUR = 60 * 60_000;
const dirs: string[] = [];
const storeIn = () => {
  const dir = mkdtempSync(join(tmpdir(), "coins-"));
  dirs.push(dir);
  const file = join(dir, "alchemy", "coins.json");
  return { file, store: createCoinDayStore(() => file) };
};
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("the coins of the day on disk", () => {
  test("are there for the next app", () => {
    const { file, store } = storeIn();
    expect(store.read()).toBeNull();
    const day = { reset: 5, atFirstLook: 1000, spent: 30 };
    store.write(day);
    expect(createCoinDayStore(() => file).read()).toEqual(day);
  });

  test.each(["{", "null", '{"reset":5,"atFirstLook":"1000","spent":0}'])(
    "that do not read are an error, never a new day: %s",
    (text) => {
      const { file, store } = storeIn();
      store.write({ reset: 5, atFirstLook: 1000, spent: 30 });
      writeFileSync(file, text);
      expect(() => store.read()).toThrow();
    }
  );
});

test("a day lasts until a Save from after its reset", () => {
  const kept = { reset: 100 * HOUR, atFirstLook: 1000, spent: 30 };
  const at = (reset: number) => coinDayOf(kept, { reset, coins: 5000 });
  expect(at(100 * HOUR)).toBe(kept);
  expect(at(100 * HOUR + 5000)).toBe(kept);
  expect(at(76 * HOUR)).toBe(kept);
  const next = { reset: 124 * HOUR, atFirstLook: 5000, spent: 0 };
  expect(at(124 * HOUR)).toEqual(next);
  expect(coinDayOf(null, { reset: 124 * HOUR, coins: 5000 })).toEqual(next);
});
