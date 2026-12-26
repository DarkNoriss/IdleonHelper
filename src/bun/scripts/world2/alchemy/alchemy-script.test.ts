import { expect, mock, spyOn, test } from "bun:test";
import { bindSave, noSave } from "../../../save/run-save";
import { getState, setState } from "../../../state-hub";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";

mock.module("electrobun/bun", () => ({
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { default: alchemy } = await import("./alchemy-script");

const run = async (args: unknown[]) => {
  const { game, calls } = createFakeGame();
  const token = createCancellationToken();
  await alchemy.run({
    game,
    token,
    save: bindSave(noSave, token),
    args,
    onExit: noExit,
  });
  return calls;
};

test("an unknown mode is an error in the log and touches nothing", async () => {
  const error = spyOn(logger, "error").mockImplementation(() => {});
  expect(await run(["dance"])).toEqual([]);
  expect(error).toHaveBeenCalledWith('alchemy: unknown mode "dance"');
  expect(await run(["toString"])).toEqual([]);
  expect(error).toHaveBeenLastCalledWith('alchemy: unknown mode "toString"');
  error.mockRestore();
});

test.each([
  "particles",
  "bubbles",
  "posts",
  "liquids",
  "prisma",
  "vials",
  "cauldrons",
  "coins",
])("the %s mode without a Save says so and touches nothing", async (mode) => {
  const warn = spyOn(logger, "warn").mockImplementation(() => {});
  expect(await run([mode])).toEqual([]);
  expect(warn.mock.calls.join()).toContain("no Save yet");
  warn.mockRestore();
});

test("the auto mode without a Save touches nothing and comes back", async () => {
  const log = spyOn(logger, "log").mockImplementation(() => {});
  const { game, calls } = createFakeGame();
  const token = createCancellationToken();
  const before = Date.now();
  const result = await alchemy.run({
    game,
    token,
    save: bindSave(noSave, token),
    args: ["auto"],
    onExit: noExit,
  });
  expect(calls).toEqual([]);
  expect(result).toMatchObject({ work: { kind: "failed" } });
  expect((result as { nextRunAt: number }).nextRunAt).toBeGreaterThan(before);
  expect(getState("alchemyAuto")).toMatchObject({
    running: null,
    next: { why: "noSave" },
  });
  alchemy.onCutOff!(["auto"], {} as never);
  expect(getState("alchemyAuto")).toMatchObject({ next: null });
  log.mockRestore();
});

test.each([
  ["liquids", 0],
  ["liquids", 1.5],
  ["liquids", "1"],
  ["liquids", null],
  ["particles", 1],
  ["prisma", 1],
])(
  "the %s mode does not start with a limit of %p clicks",
  async (mode, mostClicks) => {
    const error = spyOn(logger, "error").mockImplementation(() => {});
    const warn = spyOn(logger, "warn").mockImplementation(() => {});
    expect(await run([mode, {}, { mostClicks }])).toEqual([]);
    expect(error.mock.calls.join()).toContain("nothing done");
    // It ended before it looked for a Save.
    expect(warn).not.toHaveBeenCalled();
    error.mockRestore();
    warn.mockRestore();
  }
);

test("a Run with a limit of clicks does not start over", () => {
  expect(alchemy.startsOver?.(["liquids", {}])).toBe(true);
  expect(alchemy.startsOver?.(["liquids", {}, { mostClicks: 1 }])).toBe(false);
});

test("after a Game restart the tile goes back to the Save", () => {
  setState("alchemyParticleUpgrades", { left: 3, seenAt: 1 });
  alchemy.onGameRestarted?.();
  expect(getState("alchemyParticleUpgrades")).toBeNull();
});
