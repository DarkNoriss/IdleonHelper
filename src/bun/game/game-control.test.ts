import { describe, expect, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { createGameControl, type PictureStillEvent } from "./game-control";
import { createLiveConnection } from "./live-game";
import { isProbeOp } from "./probe";

/** A Game control over a backend that answers each op as given. */
const controlOver = (answer: (op: string) => object) => {
  const connection = createLiveConnection({
    send: (line) => {
      const { id, op } = JSON.parse(line) as { id: string; op: string };
      queueMicrotask(() =>
        connection.receive(JSON.stringify({ id, ...answer(op) }))
      );
    },
    resolveImage: (image) => image,
    log: () => {},
  });
  return { control: createGameControl(connection), connection };
};

const still = {
  frame: "9f86d081884c7d65",
  since: 1_767_225_600_000,
  process: { id: 4242, startedAt: 1_767_222_000_123 },
};

describe("the Game control", () => {
  test("answers the still picture and resizes the window", async () => {
    const { control } = controlOver((op) => ({
      ok: true,
      result: op === "stillPicture" ? still : null,
    }));
    expect(await control.stillPicture()).toEqual(still);
    expect(await control.resizeWindow()).toBeUndefined();
  });

  test("closes and starts the game in the Run it is given", async () => {
    const sent: Record<string, unknown>[] = [];
    const connection = createLiveConnection({
      send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
      resolveImage: (image) => image,
      log: () => {},
    });
    const control = createGameControl(connection);
    const run = { runId: "restart-1", token: createCancellationToken() };
    const closed = {
      askMs: 10_000,
      forceMs: 900,
      forcedChildren: 0,
      steamMs: 2400,
      steamStillCounts: false,
    };

    // A proof is a still picture; how long it stood is not the backend's business.
    const close = control.closeGame(run, still);
    // The panic hotkey: the close that has begun still answers.
    run.token.cancel();
    connection.adapter.cancel(run.runId);
    const { id, runId, op, process, frame } = sent[0]!;
    expect({ runId, op, process, frame }).toEqual({
      runId: "restart-1",
      op: "closeGame",
      process: still.process,
      frame: still.frame,
    });
    expect("since" in sent[0]!).toBe(false);
    expect(sent[1]).toEqual({ cancel: "restart-1" });
    connection.receive(JSON.stringify({ id, ok: true, result: closed }));
    expect(await close).toEqual(closed);

    // Nothing is started for a Run that was cancelled.
    await expect(control.startGame(run)).rejects.toThrow();
    expect(sent).toHaveLength(2);
  });

  test("fails with the backend's error code", async () => {
    const { control } = controlOver(() => ({
      ok: false,
      error: { code: "no-game-window", message: "gone" },
    }));
    await expect(control.stillPicture()).rejects.toMatchObject({
      code: "no-game-window",
    });
  });

  test("hears a still picture until it unsubscribes", () => {
    const { control, connection } = controlOver(() => ({}));
    const heard: PictureStillEvent[] = [];
    const stop = control.onPictureStill((event) => heard.push(event));
    const event = { event: "pictureStill", frame: "a", since: 1 } as const;
    connection.receive(JSON.stringify(event));
    stop();
    connection.receive(JSON.stringify(event));
    expect(heard).toEqual([event]);
  });

  test("none of its ops is on the Game or a Probe", () => {
    const { connection, control } = controlOver(() => ({}));
    const game = connection.adapter.create({
      runId: "run-1",
      token: { throwIfCancelled: () => {} } as never,
    });
    for (const op of Object.keys(control)) {
      expect({ op, probe: isProbeOp(op), game: op in game }).toEqual({
        op,
        probe: false,
        game: false,
      });
    }
  });
});
