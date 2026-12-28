// The last Run of an Auto that is to stop after its Cycle (#753, ADR 0111).

import { afterAll, expect, mock, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

const userData = mkdtempSync(join(tmpdir(), "sushi-script-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { default: sushi } = await import("./sushi-script");

test("last sends nothing, says that no Cycle ended, and leaves no summary of one", async () => {
  const { game, calls } = createFakeGame(() => []);
  const result = await sushi.run({
    game,
    save: { latest: () => null, waitForNewer: async () => null },
    token: createCancellationToken(),
    onExit: noExit,
    args: ["last"],
  });
  expect(calls).toEqual([]);
  expect(result).toMatchObject({
    work: { kind: "failed", mayTryAgain: true },
  });
  sushi.onCompleted?.(result, { itemId: "item-last" });
  expect(
    existsSync(join(userData, "sushi", "sessions", "item-last.jsonl"))
  ).toBe(false);
});
