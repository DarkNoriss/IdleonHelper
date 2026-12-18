import { describe, expect, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { createLiveConnection, type LiveConnectionDeps } from "./live-game";

type Wire = Record<string, unknown>;

/**
 * An in-process fake backend stream: what the adapter writes lands in `sent`,
 * and `push` feeds a line back as if the backend had written it to stdout.
 */
const fakeBackend = (deps: Partial<LiveConnectionDeps> = {}) => {
  const sent: Wire[] = [];
  const logs: Wire[] = [];
  const connection = createLiveConnection({
    send: (line) => sent.push(JSON.parse(line) as Wire),
    resolveImage: (image) => `C:\\assets\\${image}.png`,
    log: (event) => logs.push(event),
    ...deps,
  });
  const push = (message: Wire) => connection.receive(JSON.stringify(message));
  const open = (runId: string) => {
    const token = createCancellationToken();
    return {
      token,
      game: connection.adapter.create({ runId, token }),
    };
  };
  /** Lets the adapter write the request a pending call is about to send. */
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { connection, sent, logs, push, open, flush };
};

describe("live Game: replies by id", () => {
  test("a look sends one request and resolves with the Sightings of its reply", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.look({ image: "ui/codex" });
    await backend.flush();
    const request = backend.sent[0]!;
    backend.push({
      id: request.id,
      ok: true,
      result: {
        sightings: { target: [{ point: { x: 10, y: 20 }, score: 0.97 }] },
      },
    });

    expect(await pending).toEqual([{ point: { x: 10, y: 20 }, score: 0.97 }]);
    expect(request).toMatchObject({
      runId: "run-1",
      op: "look",
      targets: {
        target: {
          image: "C:\\assets\\ui/codex.png",
          matcher: { kind: "gray" },
          region: null,
          threshold: 0.925,
        },
      },
      debug: false,
    });
  });
});

const sighting = (x: number, y: number, score = 0.95) => ({
  point: { x, y },
  score,
});

describe("live Game: replies by id", () => {
  test("replies resolve their own request whatever order they arrive in", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const first = game.look({ image: "a" });
    const second = game.look({ image: "b" });
    await backend.flush();
    const [a, b] = backend.sent;
    backend.push({
      id: b!.id,
      ok: true,
      result: { sightings: { target: [sighting(2, 2)] }, debugPaths: null },
    });
    backend.push({
      id: a!.id,
      ok: true,
      result: { sightings: { target: [sighting(1, 1)] }, debugPaths: null },
    });

    expect(await first).toEqual([sighting(1, 1)]);
    expect(await second).toEqual([sighting(2, 2)]);
  });

  test("named Targets come back by the same names", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.waitFor(
      { open: { image: "ui/open" }, closed: { image: "ui/closed" } },
      { timeoutMs: 1000 }
    );
    await backend.flush();
    const request = backend.sent[0]!;
    backend.push({
      id: request.id,
      ok: true,
      result: { sightings: { open: [sighting(5, 6)], closed: [] } },
    });

    expect(await pending).toEqual({ open: [sighting(5, 6)], closed: [] });
    expect(request).toMatchObject({
      op: "waitFor",
      timeoutMs: 1000,
      intervalMs: 50,
    });
    expect(Object.keys(request.targets as object)).toEqual(["open", "closed"]);
  });

  test("clickWhenSeen is one message and returns the Sighting it clicked, or null", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const seen = game.clickWhenSeen(
      { image: "ui/ok" },
      { click: { times: 2 } }
    );
    const unseen = game.clickWhenSeen({ image: "ui/ok" });
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: { sighting: sighting(7, 8), debugPath: null },
    });
    backend.push({
      id: backend.sent[1]!.id,
      ok: true,
      result: { sighting: null, debugPath: null },
    });

    expect(await seen).toEqual(sighting(7, 8));
    expect(await unseen).toBeNull();
    expect(backend.sent).toHaveLength(2);
    expect(backend.sent[0]).toMatchObject({
      op: "clickWhenSeen",
      click: { times: 2, interval: 80, holdTime: 80 },
    });
  });
});

describe("live Game: errors", () => {
  test("an error reply rejects with its code", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.look({ image: "missing" });
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: false,
      error: { code: "not-found-file", message: "Image file not found" },
    });

    await expect(pending).rejects.toMatchObject({
      code: "not-found-file",
      message: "Image file not found",
    });
  });

  test("a cancelled reply rejects the way the queue engine recognises", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.key(13);
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: false,
      error: { code: "cancelled", message: "cancelled" },
    });

    await expect(pending).rejects.toThrow("Operation was cancelled");
  });

  test("a request with no reply fails with timeout after its own deadline plus the grace", async () => {
    const backend = fakeBackend({ timing: { baseMs: 10, graceMs: 10 } });
    const { game } = backend.open("run-1");

    const started = Date.now();
    const pending = game.waitFor({ image: "slow" }, { timeoutMs: 40 });
    await backend.flush();

    expect(backend.sent[0]!.deadlineMs).toBe(50);
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(55);
  });

  test("a closed backend fails every pending request", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.look({ image: "a" });
    await backend.flush();
    backend.connection.close("backend exited");

    await expect(pending).rejects.toThrow("backend exited");
  });

  test("a cancelled Run sends nothing more", async () => {
    const backend = fakeBackend();
    const { game, token } = backend.open("run-1");

    token.cancel();

    await expect(game.click({ x: 1, y: 1 })).rejects.toThrow(
      "Operation was cancelled"
    );
    expect(backend.sent).toEqual([]);
  });
});

describe("live Game: cancel", () => {
  test("cancelling one Run sends a cancel for it and leaves another Run's requests running", async () => {
    const backend = fakeBackend();
    const one = backend.open("run-1");
    const two = backend.open("run-2");

    const dragging = one.game.dragFor({ x: 0, y: 0 }, { x: 9, y: 9 }, 60_000);
    const looking = two.game.waitFor({ image: "a" });
    await backend.flush();
    const [drag, look] = backend.sent;

    backend.connection.adapter.cancel("run-1");
    expect(backend.sent[2]).toEqual({ cancel: "run-1" });

    backend.push({
      id: drag!.id,
      ok: false,
      error: { code: "cancelled", message: "cancelled" },
    });
    backend.push({
      id: look!.id,
      ok: true,
      result: { sightings: { target: [sighting(3, 3)] }, debugPaths: null },
    });

    await expect(dragging).rejects.toThrow("Operation was cancelled");
    expect(await looking).toEqual([sighting(3, 3)]);
  });
});

describe("live Game: log events", () => {
  test("a log event reaches the logger with its Run id, inside that Run's context", async () => {
    const { AsyncLocalStorage } = await import("node:async_hooks");
    const store = new AsyncLocalStorage<string>();
    const seen: { event: Record<string, unknown>; context?: string }[] = [];
    const backend = fakeBackend({
      log: (event) => seen.push({ event, context: store.getStore() }),
    });
    const { game } = backend.open("run-1");

    const pending = store.run("ctx-of-run-1", () => game.look({ image: "a" }));
    await backend.flush();
    backend.push({
      event: "log",
      runId: "run-1",
      level: "warn",
      message: "capture slow",
    });
    backend.push({ event: "log", level: "log", message: "backend ready" });
    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: { sightings: { target: [] }, debugPaths: null },
    });
    await pending;

    expect(seen).toEqual([
      {
        event: {
          event: "log",
          runId: "run-1",
          level: "warn",
          message: "capture slow",
        },
        context: "ctx-of-run-1",
      },
      {
        event: { event: "log", level: "log", message: "backend ready" },
        context: undefined,
      },
    ]);
  });

  test("debug frames the backend saved are logged to the Run", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.look({ image: "a" }, { debug: true });
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: {
        sightings: { target: [] },
        debugPaths: { target: "C:\\debug\\a.png" },
      },
    });
    await pending;

    expect(backend.logs).toEqual([
      {
        event: "log",
        runId: "run-1",
        level: "log",
        message: "game: debug frame for target - C:\\debug\\a.png",
      },
    ]);
  });
});
