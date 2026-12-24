import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUntouchedBoard } from "./untouched-board";

const root = mkdtempSync(join(tmpdir(), "untouched-"));
afterAll(() => rmSync(root, { recursive: true }));

test("the first board is kept, and no later one takes its place", () => {
  const store = createUntouchedBoard(join(root, "construction"));
  expect(store.read()).toBeNull();
  const first = { cogs: [{ place: 3, name: "CogCry0", numbers: null }] };
  store.keep(() => first);
  store.keep(() => ({ cogs: [] }));
  expect(store.read()).toEqual(first);
});
