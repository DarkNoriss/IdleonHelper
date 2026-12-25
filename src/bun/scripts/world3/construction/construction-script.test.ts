import { expect, mock, spyOn, test } from "bun:test";
import { bindSave, noSave } from "../../../save/run-save";
import type { SaveSource } from "../../../save/save-holder";
import { getState } from "../../../state-hub";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { type AutoResult, noExit } from "../../define-script";

// Where the Untouched board is kept; there is no app here.
mock.module("electrobun/bun", () => ({
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { default: construction } = await import("./construction-script");

const start = (
  args: unknown[],
  jobs?: readonly string[],
  source: SaveSource = noSave
) => {
  const { game, calls } = createFakeGame();
  const token = createCancellationToken();
  const save = bindSave(source, token);
  const ended = construction.run({
    game,
    token,
    save,
    args,
    jobs,
    onExit: noExit,
  });
  return { calls, ended };
};
const run = async (...given: Parameters<typeof start>) => {
  const { calls, ended } = start(...given);
  return { calls, result: await ended };
};

test("an unknown mode is an error in the log and touches nothing", async () => {
  const error = spyOn(logger, "error").mockImplementation(() => {});
  expect((await run(["dance"])).calls).toEqual([]);
  expect(error).toHaveBeenCalledWith('construction: unknown mode "dance"');
  error.mockRestore();
});

test.each(["buildings", "flags", "collect", "board"])(
  "the %s mode without a Save says so and touches nothing",
  async (mode) => {
    const warn = spyOn(logger, "warn").mockImplementation(() => {});
    expect((await run([mode])).calls).toEqual([]);
    expect(warn.mock.calls.join()).toContain("no Save yet");
    warn.mockRestore();
  }
);

test("the hunt mode with its switch off touches nothing and does not come back", async () => {
  const info = spyOn(logger, "log").mockImplementation(() => {});
  const { calls, result } = await run(["hunt", { hunt: false }]);
  expect(calls).toEqual([]);
  expect(result).toMatchObject({ work: { kind: "nothingDue" } });
  expect(result).not.toHaveProperty("nextRunAt");
  expect(getState("constructionHunt")).toMatchObject({
    running: null,
    nextAt: null,
    ended: { kind: "notStarted" },
  });
  info.mockRestore();
});

test("the hunt mode without a Save looks again in a minute", async () => {
  const info = spyOn(logger, "log").mockImplementation(() => {});
  const { calls, result } = await run(["hunt", undefined, "byHand"]);
  expect(calls).toEqual([]);
  expect(result).toMatchObject({ work: { kind: "moreToday" } });
  construction.onCutOff!(["hunt"], {} as never);
  expect(getState("constructionHunt")).toMatchObject({ nextAt: null });
  info.mockRestore();
});

const TRASH = [
  "trash",
  "auto",
  [{ place: 108, name: "Cog3A00", own: {}, boosts: {} }],
];

test.each([[TRASH], [["board", "auto"]], [["collect"]]])(
  "a one-use mode that moves Cogs fails while a hunt Run goes on: %j",
  async (args) => {
    const logs = (["log", "warn"] as const).map((level) =>
      spyOn(logger, level).mockImplementation(() => {})
    );
    const during: { calls: unknown[]; ended: Promise<unknown> }[] = [];
    await run(["hunt", undefined, "byHand"], undefined, {
      ...noSave,
      // The hunt Run asks for the Save, so it goes on now.
      latest: () => {
        if (during.length === 0) {
          const { calls, ended } = start(args);
          during.push({ calls, ended: ended.catch((error: unknown) => error) });
        }
        return null;
      },
    });
    const [{ calls, ended }] = during as [(typeof during)[number]];
    expect(String(await ended)).toContain("another Run");
    expect(calls).toEqual([]);
    // Once the hunt Run is over it is not refused.
    expect((await run(args)).result).toBeUndefined();
    construction.onCutOff!(["hunt"], {} as never);
    for (const spy of logs) {
      spy.mockRestore();
    }
  }
);

test("the hunt mode does not start while the trash mode is at work", async () => {
  const logs = (["log", "warn"] as const).map((level) =>
    spyOn(logger, level).mockImplementation(() => {})
  );
  const noNewer = Promise.withResolvers<null>();
  const trashing = run(TRASH, undefined, {
    latest: () => null,
    waitForNewer: () => noNewer.promise,
  });
  const refused = await run(["hunt", undefined, "byHand"]);
  expect(refused.calls).toEqual([]);
  expect(refused.result).toMatchObject({
    work: { kind: "failed", mayTryAgain: true },
    jobs: [],
  });

  noNewer.resolve(null);
  await trashing;
  const { result } = await run(["hunt", undefined, "byHand"]);
  expect(result).toMatchObject({ work: { kind: "moreToday" } });
  construction.onCutOff!(["hunt"], {} as never);
  for (const spy of logs) {
    spy.mockRestore();
  }
});

test("the auto mode without a Save touches nothing and comes back in 5 minutes", async () => {
  const info = spyOn(logger, "log").mockImplementation(() => {});
  const before = Date.now();
  const { calls, result } = await run(["auto"]);
  expect(calls).toEqual([]);
  expect(info.mock.calls.join()).toContain("no Save yet");
  const { nextRunAt, work } = result as AutoResult;
  expect(nextRunAt - before).toBeGreaterThanOrEqual(5 * 60_000);
  expect(work).toMatchObject({ kind: "failed", mayTryAgain: true });
  expect(getState("constructionAuto")).toMatchObject({
    running: null,
    next: { why: "newerSave" },
  });
  construction.onCutOff!(["auto"], {} as never);
  expect(getState("constructionAuto")).toMatchObject({ next: null });
  info.mockRestore();
});

test("the auto mode hears for which jobs a Run was asked", async () => {
  const error = spyOn(logger, "error").mockImplementation(() => {});
  const { calls, result } = await run(["auto"], ["dance"]);
  expect(calls).toEqual([]);
  expect((result as AutoResult).work).toMatchObject({
    kind: "failed",
    why: expect.stringContaining("dance"),
    mayTryAgain: false,
  });
  error.mockRestore();
});
