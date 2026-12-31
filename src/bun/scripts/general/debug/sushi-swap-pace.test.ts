// The Swap pace Script: what it takes, and that only a person starts it.

import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

const userData = mkdtempSync(join(tmpdir(), "sushi-swap-pace-script-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: script } = await import("./sushi-swap-pace");

const start = (args: unknown[]) => {
  const { game, calls } = createFakeGame(() => []);
  return {
    calls,
    result: script.run({
      game,
      save: { latest: () => null, waitForNewer: async () => null },
      token: createCancellationToken(),
      onExit: noExit,
      args,
    }),
  };
};

test.each([
  [[{ blocks: 0 }]],
  [[{ blocks: 51 }]],
  [[{ blocks: 1.5 }]],
  [[{ blocks: "1" }]],
  [[{ block: 1 }]],
  [[1]],
  [[null]],
  [[{}, {}]],
  [[{ gaps: [] }]],
  [[{ gaps: 60 }]],
  [[{ gaps: [19] }]],
  [[{ gaps: [401] }]],
  [[{ gaps: [60, 60] }]],
  [[{ gaps: [60.5] }]],
  [[{ gaps: ["60"] }]],
  [[{ gaps: [20, 30, 40, 50, 60, 70, 80, 90, 100] }]],
])(
  "the arguments %j are refused before anything is looked at",
  async (args) => {
    const { result, calls } = start(args);
    await expect(result).rejects.toThrow('{ "blocks": 1 to 50, "gaps": [');
    expect(calls).toEqual([]);
  }
);

test.each([[[]], [[{}]], [[{ blocks: 1 }]], [[{ gaps: [20, 400] }]]])(
  "the arguments %j are taken: with no Save it sends nothing",
  async (args) => {
    const { result, calls } = start(args);
    await expect(result).rejects.toThrow("Save");
    const looks = new Set(["look", "waitFor", "readSlots", "readText"]);
    expect(calls.filter(({ op }) => !looks.has(op))).toEqual([]);
  }
);

test("nothing but a person starts it, and it never starts over", () => {
  expect(script.recurring).toBe(false);
  expect(script.isAuto?.([])).toBe(false);
  expect(script.startsOver?.([])).toBe(false);
});
