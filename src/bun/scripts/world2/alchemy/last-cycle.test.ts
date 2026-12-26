import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AlchemyDay } from "../../../../shared/alchemy/due";
import { createLastCycleStore } from "./last-cycle";

const dirs: string[] = [];
const storeIn = () => {
  const dir = mkdtempSync(join(tmpdir(), "last-cycle-"));
  dirs.push(dir);
  const file = join(dir, "alchemy", "last-cycle.json");
  return { file, store: createLastCycleStore(() => file) };
};
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const DAY: AlchemyDay = { reset: 5, fullAt: 3, ended: ["coins", "vials"] };

describe("what was done of the day, on disk", () => {
  test("is there for the next app", () => {
    const { file, store } = storeIn();
    expect(store.read()).toBeNull();
    store.write(DAY);
    expect(createLastCycleStore(() => file).read()).toEqual(DAY);
  });

  test.each(["{", "null", '{"reset":5,"fullAt":"3","ended":[]}'])(
    "is an error when it does not read: %s",
    (text) => {
      const { file, store } = storeIn();
      store.write(DAY);
      writeFileSync(file, text);
      expect(() => store.read()).toThrow();
    }
  );

  test("a part that this version does not know is left out", () => {
    const { file, store } = storeIn();
    store.write(DAY);
    writeFileSync(file, '{"reset":5,"fullAt":null,"ended":["dance","coins"]}');
    expect(store.read()).toEqual({ reset: 5, fullAt: null, ended: ["coins"] });
  });
});
