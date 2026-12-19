import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Game } from "./game";
import { type GameAdapter, openGameRun } from "./game-run";
import { loadRecording } from "./recording";

const recordingAdapter = () => {
  const created: string[] = [];
  const cancelled: string[] = [];
  const adapter: GameAdapter = {
    create: ({ runId }) => {
      created.push(runId);
      return { key: async () => {} } as unknown as Game;
    },
    cancel: (runId) => cancelled.push(runId),
  };
  return { adapter, created, cancelled };
};

describe("openGameRun", () => {
  test("an ad-hoc Run gets its own id, token and Game", () => {
    const { adapter, created } = recordingAdapter();

    const a = openGameRun(adapter);
    const b = openGameRun(adapter);

    expect(a.runId).not.toBe(b.runId);
    expect(created).toEqual([a.runId, b.runId]);
    expect(a.token.isCancelled()).toBe(false);
  });

  test("a Queue Run keeps the id and token it was given", () => {
    const { adapter, created } = recordingAdapter();
    const a = openGameRun(adapter);

    const run = openGameRun(adapter, { runId: "item-1", token: a.token });

    expect(run.runId).toBe("item-1");
    expect(run.token).toBe(a.token);
    expect(created.at(-1)).toBe("item-1");
  });

  test("cancelling a Run cancels its token and only its backend work", () => {
    const { adapter, cancelled } = recordingAdapter();
    const one = openGameRun(adapter, { runId: "one" });
    const two = openGameRun(adapter, { runId: "two" });

    one.cancel();

    expect(one.token.isCancelled()).toBe(true);
    expect(two.token.isCancelled()).toBe(false);
    expect(cancelled).toEqual(["one"]);
  });

  test("a Run opened with recordTo writes a Recording there", async () => {
    const { adapter } = recordingAdapter();
    const folder = mkdtempSync(join(tmpdir(), "game-run-"));
    try {
      const run = openGameRun(adapter, {}, { recordTo: folder });

      await run.game.key(27);
      await run.saved();

      expect(run.recording).toBe(folder);
      expect((await loadRecording(folder)).steps).toEqual([
        { looks: [], input: { op: "key", key: 27 } },
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test("a Run opened without recordTo records nothing", async () => {
    const { adapter } = recordingAdapter();

    const run = openGameRun(adapter);

    expect(run.recording).toBeUndefined();
    await run.saved();
  });
});
