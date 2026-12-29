// When the Upgrade and the Spice Script sent input: what hides a Dashboard alert
// until a Save shows it (ADR 0120).

import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

const userData = mkdtempSync(join(tmpdir(), "sushi-sent-"));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));
const { sushiSpice, sushiUpgrade } = await import("./sushi-scripts");
const { sushiSentAt } = await import("./app-memory");
const spice = await import("./spice");
const upgrade = await import("./upgrade");
const trip = await import("./at-station");

const spies = [
  spyOn(trip, "atStation").mockImplementation((async (
    _: unknown,
    work: (onExit: typeof noExit) => Promise<void>
  ) => work(noExit)) as never),
  spyOn(spice, "runSpice").mockImplementation(async (run) => {
    run.onSend?.(70);
    return true;
  }),
  spyOn(upgrade, "runUpgrade").mockImplementation(async (run) => {
    run.onSend?.(80);
    return {} as never;
  }),
];
afterAll(() => {
  for (const spy of spies) {
    spy.mockRestore();
  }
  rmSync(userData, { recursive: true, force: true });
});
const NONE = { upgrade: 0, salt: 0, pepper: 0, saffron: 0 };
beforeEach(() => void Object.assign(sushiSentAt, NONE));

const context = {
  game: createFakeGame(() => []).game,
  save: { latest: () => null, waitForNewer: async () => null },
  token: createCancellationToken(),
  onExit: noExit,
};

test.each(["salt", "pepper", "saffron"] as const)(
  "a Spice Run notes when it sent for its own Shaker alone: %s",
  async (kind) => {
    await sushiSpice.run({ ...context, args: [kind] });
    expect(sushiSentAt).toEqual({ ...NONE, [kind]: 70 });
  }
);

test("an Upgrade Run notes when it sent", async () => {
  await sushiUpgrade.run({ ...context, args: [] });
  expect(sushiSentAt).toEqual({ ...NONE, upgrade: 80 });
});
