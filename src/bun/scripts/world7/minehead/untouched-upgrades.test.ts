import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUntouchedUpgrades } from "./untouched-upgrades";

const root = mkdtempSync(join(tmpdir(), "untouched-"));
afterAll(() => rmSync(root, { recursive: true }));

test("the first levels are kept, also over a restart, and none take their place", () => {
  const dir = () => join(root, "minehead");
  const store = createUntouchedUpgrades(dir);
  expect(store.read()).toBeNull();
  const first = { upgradeLevels: [96, null], doubledUpgrades: [4], at: 5 };
  expect(store.keep(first)).toBe("kept");
  const later = { ...first, upgradeLevels: [97, 7], at: 6 };
  expect(store.keep(later)).toBe("there");
  expect(createUntouchedUpgrades(dir).keep(later)).toBe("there");
  expect(store.read()).toEqual(first);
  store.drop();
  expect(store.keep(later)).toBe("kept");
});

test("a file that does not read is left as it is", () => {
  const dir = join(root, "broken");
  mkdirSync(dir);
  writeFileSync(join(dir, "untouched-upgrades.json"), "{");
  const store = createUntouchedUpgrades(() => dir);
  expect(store.keep({ upgradeLevels: [], doubledUpgrades: null, at: 1 })).toBe(
    "there"
  );
  expect(() => store.read()).toThrow();
});
