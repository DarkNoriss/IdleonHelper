// The shared protocol fixtures (protocol-fixtures/, one per message kind) are
// what the live adapter writes and reads. The C# backend decodes the same
// files in backend-fixtures.test.ts.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { createCancellationToken } from "../utils/cancellation-token";
import type { Game, ReadSlotsRequest } from "./game";
import { createGameControl, type GameControl } from "./game-control";
import { createLiveConnection } from "./live-game";
import type { Probe } from "./probe";
import { decodeIncoming } from "./protocol";

const FIXTURES = join(import.meta.dir, "../../../protocol-fixtures");

const fixture = async (name: string): Promise<Record<string, unknown>> =>
  (await Bun.file(join(FIXTURES, `${name}.json`)).json()) as Record<
    string,
    unknown
  >;

const fixtureLine = async (name: string): Promise<string> =>
  (await Bun.file(join(FIXTURES, `${name}.json`)).text()).trim();

/** Runs one Game call and returns the request it wrote, with the fixture's id. */
const requestOf = async (
  call: (game: Game) => Promise<unknown>
): Promise<Record<string, unknown>> => {
  const sent: Record<string, unknown>[] = [];
  const connection = createLiveConnection({
    send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
    resolveImage: (image) => `C:/assets/${image}.png`,
    log: () => {},
  });
  const game = connection.adapter.create({
    runId: "run-1",
    token: createCancellationToken(),
  });
  void call(game).catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  connection.close("test over");
  return { ...sent[0], id: "req-1" };
};

const hsv = (h: number, s: number, v: number) => ({ h, s, v });

/** Runs one Probe call on a saved Frame and returns the request it wrote. */
const probeRequestOf = async (
  frame: string,
  call: (probe: Probe) => Promise<unknown>
): Promise<Record<string, unknown>> => {
  const sent: Record<string, unknown>[] = [];
  const connection = createLiveConnection({
    send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
    resolveImage: (image) => `C:/assets/${image}.png`,
    log: () => {},
  });
  const probe = connection.probe(
    { runId: "run-1", token: createCancellationToken() },
    { frame }
  );
  void call(probe).catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  connection.close("test over");
  return { ...sent[0], id: "req-1" };
};

const RECORDED_FRAME = "C:/recordings/run-1/frames/000.png";

describe("protocol fixtures: requests a Probe on a saved Frame writes", () => {
  test("request-look-frame", async () => {
    expect(
      await probeRequestOf(RECORDED_FRAME, (p) =>
        p.look({ image: "ui/codex", threshold: 0.9 })
      )
    ).toEqual(await fixture("request-look-frame"));
  });

  test("request-template", async () => {
    expect(
      await probeRequestOf(RECORDED_FRAME, (p) =>
        p.template({
          region: { x: 100, y: 50, width: 24, height: 20 },
          saveTo: "C:/assets/sushi/new.png",
          matcher: {
            kind: "hsv",
            lower: hsv(0, 0, 200),
            upper: hsv(180, 40, 255),
          },
        })
      )
    ).toEqual(await fixture("request-template"));
  });

  test("request-read-slots", async () => {
    const fixtureRequest = await fixture("request-read-slots");
    const { until, positions, label, sample, region } =
      fixtureRequest as unknown as Required<ReadSlotsRequest>;
    expect(
      await probeRequestOf(RECORDED_FRAME, (p) =>
        p.readSlots({
          positions,
          label: {
            ...label,
            glyphs: [
              { value: 0, image: "digits/0" },
              { value: 1, image: "digits/1" },
            ],
          },
          sample,
          region,
          until: { ...until, intervalMs: 100 },
        })
      )
    ).toEqual(fixtureRequest);
  });

  test("request-read-text", async () => {
    expect(
      await probeRequestOf(RECORDED_FRAME, (p) =>
        p.readText({
          region: { x: 802, y: 209, width: 110, height: 11 },
          glyphs: [
            { text: "4", image: "fuel-text/digit_4" },
            { text: ".", image: "fuel-text/dot" },
          ],
          fillV: 200,
          accept: { maxDistance: 4, margin: 3 },
        })
      )
    ).toEqual(await fixture("request-read-text"));
  });

  test("request-read-texts", async () => {
    expect(
      await probeRequestOf(RECORDED_FRAME, (p) =>
        p.readTexts({
          regions: [
            { x: 11, y: 136, width: 1, height: 10 },
            { x: 17, y: 136, width: 1, height: 10 },
          ],
          glyphs: [
            { text: "1", image: "ui/text/cog/digit_1" },
            { text: "3", image: "ui/text/cog/digit_3" },
          ],
          fillV: 200,
          accept: { maxDistance: 0, margin: 1 },
        })
      )
    ).toEqual(await fixture("request-read-texts"));
  });

  test("a Probe without a Frame file captures the window: no frame field", async () => {
    const sent: Record<string, unknown>[] = [];
    const connection = createLiveConnection({
      send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
      resolveImage: (image) => image,
      log: () => {},
    });
    const probe = connection.probe({
      runId: "run-1",
      token: createCancellationToken(),
    });
    void probe.snapshot().catch(() => {});
    void probe.look({ image: "a" }).catch(() => {});
    await new Promise((r) => setTimeout(r, 0));
    connection.close("test over");
    expect(sent.map((r) => "frame" in r)).toEqual([false, false]);
  });
});

describe("protocol fixtures: requests the live adapter writes", () => {
  const cases: [string, (game: Game) => Promise<unknown>][] = [
    [
      "request-look",
      (g) =>
        g.look({
          image: "ui/codex",
          region: { x: 100, y: 50, width: 200, height: 80 },
          threshold: 0.9,
        }),
    ],
    [
      "request-look-save-frame",
      (g) =>
        g.look(
          { image: "ui/codex" },
          { saveFrameTo: "C:/recordings/run-1/frames/000.png" }
        ),
    ],
    [
      "request-wait-for",
      (g) =>
        g.waitFor(
          {
            open: {
              image: "ui/open",
              matcher: {
                kind: "hsv",
                lower: hsv(10, 20, 30),
                upper: hsv(40, 255, 255),
              },
            },
            closed: { image: "ui/closed" },
          },
          { timeoutMs: 3000, intervalMs: 100, debug: true }
        ),
    ],
    [
      "request-classify",
      (g) =>
        g.classify({
          regions: [
            { x: 0, y: 0, width: 40, height: 40 },
            { x: 40, y: 0, width: 40, height: 40 },
          ],
          templates: ["sushi/1", "sushi/2"],
          matcher: {
            kind: "hsv",
            lower: hsv(0, 0, 200),
            upper: hsv(180, 40, 255),
          },
          threshold: 0.8,
        }),
    ],
    ["request-click", (g) => g.click({ x: 10, y: 20 })],
    [
      "request-click-all",
      (g) =>
        g.clickAll(
          [
            { x: 1, y: 2 },
            { x: 3, y: 4 },
          ],
          { interval: 40, holdTime: 40 }
        ),
    ],
    ["request-click-when-seen", (g) => g.clickWhenSeen({ image: "ui/ok" })],
    ["request-drag", (g) => g.drag({ x: 0, y: 0 }, { x: 60, y: 80 })],
    [
      "request-drag-for",
      (g) => g.dragFor({ x: 0, y: 0 }, { x: 100, y: 0 }, 30_000),
    ],
    ["request-scroll", (g) => g.scroll({ x: 300, y: 200 }, -120, { times: 3 })],
    ["request-hover", (g) => g.hover({ x: 604, y: 307 })],
    ["request-key", (g) => g.key(27)],
    ["request-session-locked", (g) => g.sessionLocked()],
    [
      "request-snapshot",
      (g) =>
        g.snapshot({
          matcher: {
            kind: "hsv",
            lower: hsv(0, 0, 0),
            upper: hsv(180, 255, 255),
          },
        }),
    ],
  ];

  for (const [name, call] of cases) {
    test(name, async () => {
      expect(await requestOf(call)).toEqual(await fixture(name));
    });
  }

  test("cancel", async () => {
    const sent: unknown[] = [];
    const connection = createLiveConnection({
      send: (line) => sent.push(JSON.parse(line)),
      resolveImage: (image) => image,
      log: () => {},
    });
    connection.adapter.cancel("run-1");
    expect(sent).toEqual([await fixture("cancel")]);
  });
});

describe("protocol fixtures: requests the Game control writes", () => {
  const restart = { runId: "run-1", token: createCancellationToken() };
  const cases: [string, (control: GameControl) => Promise<unknown>][] = [
    ["request-still-picture", (c) => c.stillPicture()],
    ["request-keep-name", (c) => c.keepName()],
    ["request-compare-no-name", (c) => c.compareName(null, "panel")],
    ["request-resize-window", (c) => c.resizeWindow()],
    [
      "request-close-game",
      (c) =>
        c.closeGame(restart, {
          process: { id: 4242, startedAt: 1_767_222_000_123 },
          frame: "9f86d081884c7d65",
        }),
    ],
    ["request-start-game", (c) => c.startGame(restart)],
  ];

  for (const [name, call] of cases) {
    test(name, async () => {
      const sent: Record<string, unknown>[] = [];
      const connection = createLiveConnection({
        send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
        resolveImage: (image) => image,
        log: () => {},
      });
      const pending = call(createGameControl(connection)).catch(() => {});
      connection.close("test over");
      await pending;
      const request: Record<string, unknown> = { ...sent[0], id: "req-1" };
      expect(request).toEqual(await fixture(name));
    });
  }
});

test("protocol fixtures: request-compare-name sends the name as reply-keep-name has it", async () => {
  const sent: Record<string, unknown>[] = [];
  const connection = createLiveConnection({
    send: (line) => sent.push(JSON.parse(line) as Record<string, unknown>),
    resolveImage: (image) => image,
    log: () => {},
  });
  const control = createGameControl(connection);
  const answer = async (name: string): Promise<void> =>
    connection.receive(
      JSON.stringify({ ...(await fixture(name)), id: sent.at(-1)!.id })
    );

  const kept = control.keepName();
  await answer("reply-keep-name");
  const compared = control.compareName((await kept)!, "panel");
  await Promise.resolve();
  const request: Record<string, unknown> = { ...sent[1], id: "req-1" };
  expect(request).toEqual(await fixture("request-compare-name"));
  await answer("reply-compare-name");
  expect(await compared).toBe("other");
});

describe("protocol fixtures: messages the backend writes", () => {
  for (const name of [
    "reply-look",
    "reply-classify",
    "reply-click-when-seen",
    "reply-snapshot",
    "reply-template",
    "reply-read-slots",
    "reply-read-text",
    "reply-read-texts",
    "reply-session-locked",
    "reply-still-picture",
    "reply-keep-name",
    "reply-compare-name",
    "reply-close-game",
    "reply-start-game",
    "reply-done",
    "reply-error",
    "event-log",
    "event-picture-still",
  ]) {
    test(`${name} decodes`, async () => {
      expect(decodeIncoming(await fixtureLine(name))).toEqual(
        (await fixture(name)) as never
      );
    });
  }

  test("error-codes: every code the backend has decodes", async () => {
    const codes = (await Bun.file(
      join(FIXTURES, "error-codes.json")
    ).json()) as string[];
    for (const code of codes) {
      const reply = { id: "1", ok: false, error: { code, message: "" } };
      expect(decodeIncoming(JSON.stringify(reply))).toEqual(reply as never);
    }
  });

  test("a line that is not a protocol message is refused", () => {
    expect(() => decodeIncoming('{"hello":1}')).toThrow();
    expect(() => decodeIncoming('{"event":"pictureStill"}')).toThrow();
    expect(() =>
      decodeIncoming(
        '{"id":"1","ok":false,"error":{"code":"nope","message":""}}'
      )
    ).toThrow();
  });
});
