// A backend the app did not start itself has no game, also when the real one
// runs on this PC: every op that needs the Game window answers no-game-window.
// Reads of a saved Frame are in offline-frame.test.ts, on the same backend.
// Needs the published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasBackend, startTestBackend, type TestBackend } from "./test-backend";

const image = join(
  import.meta.dir,
  "../../../resources/assets/ui/map/world-7/sushi-station/bucks-text/digit_0.png"
);
const point = { x: 10, y: 10 };
const start = point;
const end = { x: 20, y: 10 };
const region = { x: 0, y: 0, width: 20, height: 20 };
const target = {
  image,
  matcher: { kind: "gray" },
  region: null,
  threshold: 0.9,
};
const poll = { timeoutMs: 1000, intervalMs: 50, debug: false };
const accept = { maxDistance: 1, margin: 1 };
const drag = { start, end, stepSize: 6, stepDelay: 1, holdTime: 1 };

/** The ops that take a Frame, each asked for a fresh one. */
const LOOKS: [op: string, args: object][] = [
  ["look", { targets: { target }, debug: false }],
  ["snapshot", { matcher: null }],
  ["waitFor", { targets: { target }, ...poll }],
  [
    "classify",
    {
      regions: [region],
      templates: [image],
      matcher: {
        kind: "hsv",
        lower: { h: 0, s: 0, v: 200 },
        upper: { h: 180, s: 40, v: 255 },
      },
      threshold: 0.8,
      debug: false,
    },
  ],
  ["template", { region, saveTo: join(tmpdir(), "no-live-game.png") }],
  [
    "readSlots",
    {
      positions: [point],
      label: {
        glyphs: [
          { value: 0, image },
          { value: 1, image },
        ],
        fillV: 185,
        anchor: point,
        gap: 2,
        last: accept,
        more: accept,
        maxGlyphs: 2,
      },
      sample: { x: 0, y: 0 },
      region: { width: 5, height: 5, brightV: 120 },
    },
  ],
  [
    "readText",
    {
      region,
      glyphs: [
        { text: "0", image },
        { text: "1", image },
      ],
      fillV: 200,
      accept,
    },
  ],
  [
    "readTexts",
    {
      regions: [region],
      glyphs: [
        { text: "0", image },
        { text: "1", image },
      ],
      fillV: 200,
      accept,
    },
  ],
];

/** Neither a Game call nor a Probe; all are about the Game window itself. */
const CONTROLS: [op: string, args: object][] = [
  ["stillPicture", {}],
  ["resizeWindow", {}],
  // A process that cannot exist, so it would close nothing were the wall broken.
  // `startGame` is never sent to a backend: it has no harmless arguments. Its
  // refusal is in backend/Protocol/RestartCheck.cs.
  ["closeGame", { process: { id: 2_147_483_647, startedAt: 0 }, frame: "" }],
];

const INPUTS: [op: string, args: object][] = [
  [
    "clickWhenSeen",
    { target, ...poll, click: { times: 1, interval: 1, holdTime: 1 } },
  ],
  ["click", { point, times: 1, interval: 1, holdTime: 1 }],
  ["clickAll", { points: [point], interval: 1, holdTime: 1 }],
  ["drag", { ...drag, interval: 1, instant: true }],
  ["dragFor", { ...drag, durationMs: 1 }],
  ["scroll", { point, delta: -120, times: 1, interval: 1 }],
  ["hover", { point }],
  ["key", { key: 27, holdTime: 1 }],
];

describe.skipIf(!hasBackend())("a backend without the live switch", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  // One test, in this order: were the wall broken, it stops at the first look
  // and sends the real game no input.
  test("has no Game window for any op that needs it", async () => {
    for (const [op, args] of [...LOOKS, ...CONTROLS, ...INPUTS]) {
      const { ok, error } = await backend.send(op, args);
      expect({ op, ok, error }).toEqual({
        op,
        ok: false,
        error: {
          code: "no-game-window",
          message: "This backend has no game: it was not started with --live",
        },
      });
    }
  });
});
