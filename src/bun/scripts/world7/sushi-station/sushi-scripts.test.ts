// The Sushi Scripts (ADR 0119, 0120): what each needs before it does anything.

import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

const userData = mkdtempSync(join(tmpdir(), "sushi-scripts-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { sushiCook, sushiOrganize, sushiSpice, sushiUpgrade } =
  await import("./sushi-scripts");

/** What only looks at the game. */
const LOOKS = new Set(["look", "waitFor", "classify", "readSlots", "readText"]);

test.each([sushiCook, sushiOrganize, sushiUpgrade])(
  "with no Save it sends nothing, and the Run fails: $id",
  async (script) => {
    const { game, calls } = createFakeGame(() => []);
    await expect(
      script.run({
        game,
        save: { latest: () => null, waitForNewer: async () => null },
        token: createCancellationToken(),
        onExit: noExit,
        args: [],
      })
    ).rejects.toThrow("Save");
    expect(calls.filter(({ op }) => !LOOKS.has(op))).toEqual([]);
  }
);

test.each([[["salt"]], [["pepper"]], [["saffron"]], [[]], [["sugar"]]])(
  "Spice sends nothing with no Save, or when it is asked for no Shaker: %j",
  async (args) => {
    const { game, calls } = createFakeGame(() => []);
    await expect(
      sushiSpice.run({
        game,
        save: { latest: () => null, waitForNewer: async () => null },
        token: createCancellationToken(),
        onExit: noExit,
        args: args as ["salt"],
      })
    ).rejects.toThrow(
      args[0] === undefined || args[0] === "sugar" ? "one of salt" : "Save"
    );
    expect(calls.filter(({ op }) => !LOOKS.has(op))).toEqual([]);
  }
);
