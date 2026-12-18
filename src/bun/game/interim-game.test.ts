import { describe, expect, test } from "bun:test";
import { createCancellationToken } from "../utils/cancellation-token";
import { createInterimGame, type InterimSend } from "./interim-game";

type Sent = { command: string; request: Record<string, unknown> };

const ASSETS = "C:\\assets";

/** The old parallel verbs lower-case the first letter of each result key. */
const key = (path: string) => path.charAt(0).toLowerCase() + path.slice(1);

/** A fake backend: records each request and answers from `reply`. */
const fakeBackend = (
  reply: (
    command: string,
    request: Record<string, unknown>
  ) => unknown = () => ({ success: true })
) => {
  const sent: Sent[] = [];
  const send: InterimSend = async (command, request) => {
    const r = request as Record<string, unknown>;
    sent.push({ command, request: r });
    return reply(command, r) as never;
  };
  return { sent, send };
};

const build = (backend: ReturnType<typeof fakeBackend>) => {
  const token = createCancellationToken();
  const logs: string[] = [];
  const game = createInterimGame({
    token,
    send: backend.send,
    assetsDir: () => ASSETS,
    log: (message) => logs.push(message),
  });
  return { game, token, logs };
};

describe("interim Game: look", () => {
  test("a gray Target is one find with look timing and default threshold", async () => {
    const backend = fakeBackend(() => ({
      matches: [{ x: 10, y: 20 }],
      similarities: [0.97],
    }));
    const { game } = build(backend);

    const sightings = await game.look({ image: "ui/codex" });

    expect(sightings).toEqual([{ point: { x: 10, y: 20 }, score: 0.97 }]);
    expect(backend.sent).toEqual([
      {
        command: "find",
        request: {
          imagePath: "C:\\assets\\ui\\codex.png",
          timeoutMs: 50,
          intervalMs: 50,
          threshold: 0.925,
          offset: undefined,
          debug: false,
        },
      },
    ]);
  });
});

const HSV = {
  kind: "hsv" as const,
  lower: { h: 1, s: 2, v: 3 },
  upper: { h: 4, s: 5, v: 6 },
};

describe("interim Game: Targets as data", () => {
  test("an hsv Target with region and threshold is one findHSV with scores", async () => {
    const backend = fakeBackend(() => ({
      matches: [{ x: 5, y: 6 }],
      similarities: [0.99],
    }));
    const { game } = build(backend);

    const sightings = await game.look({
      image: "C:\\elsewhere\\gem.png",
      matcher: HSV,
      region: { x: 100, y: 200, width: 50, height: 60 },
      threshold: 0.8,
    });

    expect(sightings).toEqual([{ point: { x: 5, y: 6 }, score: 0.99 }]);
    expect(backend.sent[0]).toEqual({
      command: "findHSV",
      request: {
        imagePath: "C:\\elsewhere\\gem.png",
        hsvLower: { h: 1, s: 2, v: 3 },
        hsvUpper: { h: 4, s: 5, v: 6 },
        timeoutMs: 50,
        intervalMs: 50,
        threshold: 0.8,
        offset: { left: 100, right: 150, top: 200, bottom: 260 },
        debug: true,
      },
    });
  });

  test("a Target not found gives empty Sightings, and a missing score is NaN", async () => {
    const backend = fakeBackend(() => ({ matches: [{ x: 1, y: 1 }] }));
    const { game } = build(backend);
    const [only] = await game.look({ image: "a" });
    expect(only!.score).toBeNaN();

    const none = fakeBackend(() => ({ matches: [] }));
    expect(await build(none).game.look({ image: "a" })).toEqual([]);
  });

  test("a debug look uses findWithDebug and logs the annotated Frame", async () => {
    const backend = fakeBackend(() => ({
      matches: [{ point: { x: 3, y: 4 }, similarity: 0.95 }],
      debugImagePath: "C:\\shots\\annotated.png",
    }));
    const { game, logs } = build(backend);

    const sightings = await game.look({ image: "a" }, { debug: true });

    expect(sightings).toEqual([{ point: { x: 3, y: 4 }, score: 0.95 }]);
    expect(backend.sent[0]!.command).toBe("findWithDebug");
    expect(logs.join("\n")).toContain("C:\\shots\\annotated.png");
  });
});

describe("interim Game: waitFor", () => {
  test("a single Target waits in the backend with the wait defaults", async () => {
    const backend = fakeBackend(() => ({ matches: [] }));
    const { game } = build(backend);

    await game.waitFor({ image: "a" });
    await game.waitFor({ image: "a" }, { timeoutMs: 900, intervalMs: 30 });

    expect(backend.sent.map((s) => s.request.timeoutMs)).toEqual([5000, 900]);
    expect(backend.sent.map((s) => s.request.intervalMs)).toEqual([50, 30]);
  });

  test("named Targets return Sightings by name, polling until one is seen", async () => {
    let polls = 0;
    const backend = fakeBackend((_command, request) => {
      polls++;
      const paths = request.imagePaths as string[];
      return {
        results: {
          [key(paths[0]!)]: [],
          [key(paths[1]!)]: polls < 3 ? [] : [{ x: 7, y: 8 }],
        },
      };
    });
    const { game } = build(backend);

    const seen = await game.waitFor(
      { open: { image: "ui/open" }, closed: { image: "ui/closed" } },
      { timeoutMs: 1000, intervalMs: 1 }
    );

    expect(seen).toEqual({
      open: [],
      closed: [{ point: { x: 7, y: 8 }, score: Number.NaN }],
    });
    expect(polls).toBe(3);
  });

  test("named Targets with different matchers are looked up per matcher", async () => {
    const backend = fakeBackend((command, request) => ({
      results: Object.fromEntries(
        (request.imagePaths as string[]).map((p) => [
          p,
          [{ x: command === "findHSVParallel" ? 1 : 2, y: 0 }],
        ])
      ),
    }));
    const { game } = build(backend);

    const seen = await game.look({
      plain: { image: "a" },
      coloured: { image: "b", matcher: HSV },
    });

    expect(seen.plain[0]!.point.x).toBe(2);
    expect(seen.coloured[0]!.point.x).toBe(1);
    expect(backend.sent.map((s) => s.command).sort()).toEqual([
      "findHSVParallel",
      "findParallel",
    ]);
  });
});

describe("interim Game: input", () => {
  test("clickWhenSeen waits, clicks the first Sighting and returns it", async () => {
    const backend = fakeBackend((command) =>
      command === "find"
        ? {
            matches: [
              { x: 1, y: 2 },
              { x: 9, y: 9 },
            ],
            similarities: [0.96, 0.93],
          }
        : { success: true }
    );
    const { game } = build(backend);

    const sighting = await game.clickWhenSeen(
      { image: "a" },
      { click: { holdTime: 300 } }
    );

    expect(sighting).toEqual({ point: { x: 1, y: 2 }, score: 0.96 });
    expect(backend.sent[1]).toEqual({
      command: "click",
      request: { point: { x: 1, y: 2 }, times: 1, interval: 80, holdTime: 300 },
    });
  });

  test("clickWhenSeen returns null and clicks nothing when the Target never shows", async () => {
    const backend = fakeBackend(() => ({ matches: [] }));
    const { game } = build(backend);
    expect(await game.clickWhenSeen({ image: "a" })).toBeNull();
    expect(backend.sent.map((s) => s.command)).toEqual(["find"]);
  });

  test("every input step maps onto its old verb with defaults filled", async () => {
    const backend = fakeBackend();
    const { game } = build(backend);
    const p = { x: 1, y: 1 };
    const q = { x: 2, y: 2 };

    await game.clickAll([p, q]);
    await game.drag(p, q);
    await game.dragFor(p, q, 2500);
    await game.scroll(p, -120);
    await game.key(13);

    expect(backend.sent).toEqual([
      {
        command: "clickMany",
        request: { points: [p, q], interval: 80, holdTime: 80 },
      },
      {
        command: "drag",
        request: {
          start: p,
          end: q,
          interval: 80,
          stepSize: 6,
          stepDelay: 2,
          holdTime: 80,
          instant: false,
        },
      },
      {
        command: "dragRepeat",
        request: {
          start: p,
          end: q,
          durationSeconds: 3,
          stepSize: 6,
          stepDelay: 2,
          holdTime: 80,
        },
      },
      {
        command: "scroll",
        request: { point: p, delta: -120, times: 1, interval: 100 },
      },
      { command: "keyPress", request: { key: 13, holdTime: 50 } },
    ]);
  });

  test("a cancelled Run sends nothing more", async () => {
    const backend = fakeBackend();
    const { game, token } = build(backend);
    token.cancel();
    await expect(game.click({ x: 1, y: 1 })).rejects.toThrow(
      "Operation was cancelled"
    );
    await expect(game.look({ image: "a" })).rejects.toThrow(
      "Operation was cancelled"
    );
    expect(backend.sent).toEqual([]);
  });
});

describe("interim Game: classify and snapshot", () => {
  test("classify reads regions and answers one Classification per region", async () => {
    const backend = fakeBackend(() => ({
      results: [
        {
          regionIndex: 1,
          match: "x2",
          similarity: 0.9,
          nonZeroPixels: 40,
          debugImagePath: null,
        },
        {
          regionIndex: 0,
          match: null,
          similarity: 0.1,
          nonZeroPixels: 0,
          debugImagePath: null,
        },
      ],
    }));
    const { game } = build(backend);
    const r = { x: 0, y: 0, width: 5, height: 5 };

    const result = await game.classify({
      regions: [r, r],
      templates: ["farm/x2"],
      matcher: HSV,
    });

    expect(result).toEqual([
      { match: null, score: 0.1, nonZeroPixels: 0 },
      { match: "x2", score: 0.9, nonZeroPixels: 40 },
    ]);
    expect(backend.sent[0]!.request).toMatchObject({
      templates: ["C:\\assets\\farm\\x2.png"],
      threshold: 0.925,
      hsvLower: HSV.lower,
    });
  });

  test("an hsv snapshot saves a colour-filtered Frame and gives its path", async () => {
    const backend = fakeBackend(() => ({ savedPath: "C:\\shots\\hsv.png" }));
    const { game } = build(backend);
    expect(await game.snapshot({ matcher: HSV })).toEqual({
      path: "C:\\shots\\hsv.png",
    });
  });
});
