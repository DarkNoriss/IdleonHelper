import { describe, expect, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { createLiveConnection, type LiveConnectionDeps } from "./live-game";
import { callProbe, isInputProbe } from "./probe";
import { isCancellation } from "./protocol";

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

    const error = await pending.catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "not-found-file",
      message: "Image file not found",
    });
    expect(isCancellation(error)).toBe(false);
  });

  test("a cancelled reply rejects as a cancellation, keeping the backend's message", async () => {
    const backend = fakeBackend();
    const { game } = backend.open("run-1");

    const pending = game.key(13);
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: false,
      error: { code: "cancelled", message: "Operation was cancelled" },
    });

    const error = await pending.catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "cancelled",
      message: "Operation was cancelled",
    });
    expect(isCancellation(error)).toBe(true);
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

    const error = await game.click({ x: 1, y: 1 }).catch((e: unknown) => e);
    expect(isCancellation(error)).toBe(true);
    expect(backend.sent).toEqual([]);
  });

  test("a cancelled Run's cleanup Game still sends, under its own Run id", async () => {
    const backend = fakeBackend();
    const { token } = backend.open("run-1");
    const cleanup = backend.connection.adapter.cleanup!({
      runId: "run-1",
      token,
    });
    token.cancel();
    backend.connection.adapter.cancel("run-1");

    const click = cleanup.click({ x: 1, y: 1 });
    await backend.flush();

    expect(backend.sent.at(-1)).toMatchObject({
      op: "click",
      runId: "run-1:cleanup",
    });
    // Answer it: an unanswered click's deadline timer would reject ~12 s
    // later, inside whichever test file is running then.
    backend.push({ id: backend.sent.at(-1)!.id, ok: true, result: null });
    await click;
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

    await expect(dragging).rejects.toMatchObject({ code: "cancelled" });
    expect(await looking).toEqual([sighting(3, 3)]);
  });

  test("a cancelled Run's requests fail as cancelled after the grace when the backend does not reply", async () => {
    const backend = fakeBackend({ timing: { baseMs: 10_000, graceMs: 20 } });
    const { game } = backend.open("run-1");

    const started = Date.now();
    const dragging = game.dragFor({ x: 0, y: 0 }, { x: 9, y: 9 }, 60_000);
    await backend.flush();
    backend.connection.adapter.cancel("run-1");

    await expect(dragging).rejects.toMatchObject({ code: "cancelled" });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("a late reply after the cancel grace is ignored", async () => {
    const backend = fakeBackend({ timing: { baseMs: 10_000, graceMs: 10 } });
    const { game } = backend.open("run-1");

    const looking = game.look({ image: "a" });
    await backend.flush();
    backend.connection.adapter.cancel("run-1");
    await expect(looking).rejects.toMatchObject({ code: "cancelled" });

    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: { sightings: { target: [] }, debugPaths: null },
    });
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

  test("a Run whose request timed out no longer tags log events with its context", async () => {
    const { AsyncLocalStorage } = await import("node:async_hooks");
    const store = new AsyncLocalStorage<string>();
    const seen: (string | undefined)[] = [];
    const backend = fakeBackend({
      timing: { baseMs: 5, graceMs: 5 },
      log: () => seen.push(store.getStore()),
    });
    const { game } = backend.open("run-1");

    const pending = store.run("ctx-of-run-1", () => game.look({ image: "a" }));
    await expect(pending).rejects.toMatchObject({ code: "timeout" });
    backend.push({
      event: "log",
      runId: "run-1",
      level: "log",
      message: "late",
    });

    expect(seen).toEqual([undefined]);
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

const openProbe = (backend: ReturnType<typeof fakeBackend>) =>
  backend.connection.probe({
    runId: "probe-1",
    token: createCancellationToken(),
  });

describe("live Game: Probes", () => {
  test("a look carries each Target's best score, even below the threshold", async () => {
    const backend = fakeBackend();
    const probe = openProbe(backend);

    const pending = callProbe(probe, "look", [
      { open: { image: "ui/open" }, closed: { image: "ui/closed" } },
    ]);
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: {
        sightings: { open: [sighting(5, 6, 0.97)], closed: [] },
        best: { open: 0.97, closed: 0.41 },
        debugPaths: null,
      },
    });

    expect(await pending).toEqual({
      sightings: { open: [sighting(5, 6, 0.97)], closed: [] },
      best: { open: 0.97, closed: 0.41 },
      debugPaths: null,
    });
    expect(backend.sent[0]).toMatchObject({ runId: "probe-1", op: "look" });
  });

  test("a single Target is answered unwrapped, with the debug Frame paths", async () => {
    const backend = fakeBackend();
    const probe = openProbe(backend);

    const pending = callProbe(probe, "look", [
      { image: "ui/codex" },
      { debug: true },
    ]);
    await backend.flush();
    backend.push({
      id: backend.sent[0]!.id,
      ok: true,
      result: {
        sightings: { target: [] },
        best: { target: 0.62 },
        debugPaths: { target: "C:\\frames\\target.png" },
      },
    });

    expect(await pending).toEqual({
      sightings: [],
      best: 0.62,
      debugPaths: { target: "C:\\frames\\target.png" },
    });
    expect(backend.sent[0]).toMatchObject({ debug: true });
  });

  test("an input Probe sends the Game method's request and answers null", async () => {
    const backend = fakeBackend();
    const probe = openProbe(backend);

    const pending = callProbe(probe, "click", [{ x: 3, y: 4 }, { times: 2 }]);
    await backend.flush();
    backend.push({ id: backend.sent[0]!.id, ok: true, result: null });

    expect(await pending).toBeNull();
    expect(backend.sent[0]).toMatchObject({
      runId: "probe-1",
      op: "click",
      point: { x: 3, y: 4 },
      times: 2,
    });
  });

  test("a hover Probe is an input Probe: it sends the point and answers null", async () => {
    const backend = fakeBackend();
    const probe = openProbe(backend);

    const pending = callProbe(probe, "hover", [{ x: 604, y: 307 }]);
    await backend.flush();
    backend.push({ id: backend.sent[0]!.id, ok: true, result: null });

    expect(await pending).toBeNull();
    expect(backend.sent[0]).toMatchObject({
      runId: "probe-1",
      op: "hover",
      point: { x: 604, y: 307 },
    });
    expect(isInputProbe("hover")).toBe(true);
  });
});
