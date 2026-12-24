import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTrimmedMemory } from "./trimmed-memory";

const root = mkdtempSync(join(tmpdir(), "trimmed-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("the count seen on the screen outlives the app", () => {
  const dir = () => join(root, "a");
  const told: number[] = [];
  const memory = createTrimmedMemory(dir, (count) => told.push(count));
  expect(memory.count()).toBeNull();
  memory.saw(6);
  expect(memory.count()).toBe(6);
  expect(told).toEqual([6]);
  expect(createTrimmedMemory(dir).count()).toBe(6);
});

test.each(["", "{", "9", "-1", '"6"'])(
  "a file that says %j is none",
  (text) => {
    writeFileSync(join(root, "trimmed-slots.json"), text);
    expect(createTrimmedMemory(() => root).count()).toBeNull();
  }
);
