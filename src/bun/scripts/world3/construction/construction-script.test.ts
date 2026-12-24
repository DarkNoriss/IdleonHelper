import { expect, mock, spyOn, test } from "bun:test";
import { bindSave, noSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

// Where the Untouched board is kept; there is no app here.
mock.module("electrobun/bun", () => ({
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { default: construction } = await import("./construction-script");

const run = async (args: unknown[]) => {
  const { game, calls } = createFakeGame();
  const token = createCancellationToken();
  const save = bindSave(noSave, token);
  await construction.run({ game, token, save, args, onExit: noExit });
  return calls;
};

test("an unknown mode is an error in the log and touches nothing", async () => {
  const error = spyOn(logger, "error").mockImplementation(() => {});
  expect(await run(["dance"])).toEqual([]);
  expect(error).toHaveBeenCalledWith('construction: unknown mode "dance"');
  error.mockRestore();
});

test.each(["buildings", "flags", "collect", "board"])(
  "the %s mode without a Save says so and touches nothing",
  async (mode) => {
    const warn = spyOn(logger, "warn").mockImplementation(() => {});
    expect(await run([mode])).toEqual([]);
    expect(warn.mock.calls.join()).toContain("no Save yet");
    warn.mockRestore();
  }
);
