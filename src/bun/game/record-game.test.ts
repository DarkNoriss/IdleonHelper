import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { useCandy } from "../scripts/general/candy/use-candy";
import { createCancellationToken } from "../utils/cancellation-token";
import type { Sighting, Target } from "./game";
import { gameDefaults } from "./game-defaults";
import { openGameRun } from "./game-run";
import { createLiveConnection } from "./live-game";
import { recordGame } from "./record-game";
import { loadRecording } from "./recording";
import { createReplayGame } from "./replay-game";

type Wire = Record<string, unknown>;

/** The 8-byte signature every PNG file starts with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A 1x1 PNG, standing in for the Frame the backend would capture. */
const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

const folders: string[] = [];
const tempFolder = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "record-game-"));
  folders.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of folders.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * An in-process fake backend stream that answers every request itself, as
 * the C# backend would: `answer` gives each op's result, and a request's
 * `saveFrameTo` gets a PNG written to it before the reply.
 */
const scriptedBackend = (answer: (request: Wire) => unknown) => {
  const sent: Wire[] = [];
  const connection = createLiveConnection({
    send: (line) => {
      const request = JSON.parse(line) as Wire;
      sent.push(request);
      if (typeof request.saveFrameTo === "string") {
        mkdirSync(dirname(request.saveFrameTo), { recursive: true });
        writeFileSync(request.saveFrameTo, ONE_PIXEL_PNG);
      }
      setTimeout(() =>
        connection.receive(
          JSON.stringify({ id: request.id, ok: true, result: answer(request) })
        )
      );
    },
    // As the app's resolver: an absolute image is kept as it is.
    resolveImage: (image) =>
      image.startsWith("C:/") ? image : `C:/assets/${image}.png`,
    log: () => {},
  });
  const token = createCancellationToken();
  const game = connection.adapter.create({ runId: "run-1", token });
  return { game, token, sent, adapter: connection.adapter, connection };
};

const sighting = (x: number, y: number): Sighting => ({
  point: { x, y },
  score: 0.97,
});

/** Stands in for the game-nav step that opens the Items screen. */
const openItems = async () => true;

const isPng = async (path: string): Promise<boolean> => {
  const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
  return PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
};

describe("record mode", () => {
  test("readSlots is recorded with its answer and Frame, and replay serves it", async () => {
    const read = {
      slots: [
        {
          value: 12,
          best: 0,
          nextBest: 9,
          nearest: 2,
          hsv: { h: 175, s: 207, v: 106 },
          bright: 400,
        },
      ],
      timedOut: false,
    };
    const backend = scriptedBackend((request) =>
      request.op === "readSlots" ? read : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const request = {
      positions: [{ x: 49, y: 85 }],
      label: {
        glyphs: [
          { value: 1, image: "digits/1" },
          { value: 2, image: "digits/2" },
        ],
        fillV: 185,
        anchor: { x: 19, y: 9 },
        gap: 2,
        last: { maxDistance: 2, margin: 0 },
        more: { maxDistance: 6, margin: 5 },
        maxGlyphs: 2,
      },
      sample: { x: -17, y: -17 },
      region: { width: 31, height: 31, brightV: 120 },
    };

    expect(await recorder.game.readSlots(request)).toEqual(read);
    await recorder.saved();

    const recording = await loadRecording(folder);
    const [look] = recording.steps[0]!.looks;
    expect(look).toMatchObject({ op: "readSlots", request, result: read });
    expect(await isPng(look!.frame!)).toBe(true);
    const replay = createReplayGame(recording);
    expect(await replay.game.readSlots(request)).toEqual(read);
    await expect(
      replay.game.readSlots({ ...request, positions: [] })
    ).rejects.toThrow(/step 0 has no recorded readSlots/);
  });

  test("readTexts is recorded with its answer and Frame, and replay serves it", async () => {
    const read = { texts: ["1", ""], frame: "9f2c4e0a1b3d5f67" };
    const backend = scriptedBackend((request) =>
      request.op === "readTexts" ? read : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const request = {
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
    };

    expect(await recorder.game.readTexts(request)).toEqual(read);
    await recorder.saved();

    const recording = await loadRecording(folder);
    const [look] = recording.steps[0]!.looks;
    expect(look).toMatchObject({ op: "readTexts", request, result: read });
    expect(await isPng(look!.frame!)).toBe(true);
    const replay = createReplayGame(recording);
    expect(await replay.game.readTexts(request)).toEqual(read);
    // What was not read is not "nothing printed".
    await expect(
      replay.game.readTexts({ ...request, regions: [] })
    ).rejects.toThrow(/step 0 has no recorded readTexts/);
  });

  test("a look that asks for its Frame at a path of its own gets it there too (#244: the Unreadable Slots' Frame)", async () => {
    const read = { slots: [], timedOut: false };
    const backend = scriptedBackend((request) =>
      request.op === "readSlots" ? read : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const own = join(tempFolder(), "kept", "unreadable-000.png");
    const request = {
      positions: [],
      label: {
        glyphs: [],
        fillV: 185,
        anchor: { x: 0, y: 0 },
        gap: 2,
        last: { maxDistance: 2, margin: 0 },
        more: { maxDistance: 6, margin: 5 },
        maxGlyphs: 2,
      },
      sample: { x: 0, y: 0 },
      region: { width: 1, height: 1, brightV: 120 },
    };

    await recorder.game.readSlots(request, { saveFrameTo: own });
    await recorder.saved();

    expect(await isPng(own)).toBe(true);
    const recording = await loadRecording(folder);
    expect(await isPng(recording.steps[0]!.looks[0]!.frame!)).toBe(true);
  });

  test("a script recorded against the game passes when replayed from the Recording", async () => {
    const seen = [sighting(512, 300), sighting(560, 300), null];
    const backend = scriptedBackend((request) =>
      request.op === "clickWhenSeen"
        ? { sighting: seen.shift() ?? null, debugPath: null }
        : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);

    await useCandy({
      token: backend.token,
      game: recorder.game,
      candyType: "1",
      openItems,
    });
    await recorder.saved();

    const recording = await loadRecording(folder);
    const replay = createReplayGame(recording);
    await useCandy({
      token: createCancellationToken(),
      game: replay.game,
      candyType: "1",
      openItems,
    });

    expect(replay.input).toEqual([
      { op: "click", point: { x: 512, y: 300 }, options: { holdTime: 300 } },
      { op: "click", point: { x: 560, y: 300 }, options: { holdTime: 300 } },
    ]);
    expect(recording.steps).toHaveLength(3);
    for (const step of recording.steps) {
      expect(step.frame).toBeDefined();
      expect(await isPng(step.frame!)).toBe(true);
    }
  });

  test("every look saves its own Frame; input and named Targets are kept as called", async () => {
    const backend = scriptedBackend((request) =>
      request.op === "look"
        ? {
            sightings: { open: [sighting(5, 6)], closed: [] },
            debugPaths: null,
          }
        : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const screens = {
      open: { image: "ui/open" },
      closed: { image: "ui/closed" },
    };

    await recorder.game.look(screens);
    await recorder.game.look(screens);
    await recorder.game.key(27, { holdTime: 40 });
    await recorder.saved();

    const recording = await loadRecording(folder);
    const [step] = recording.steps;
    expect(recording.steps).toHaveLength(1);
    expect(step!.input).toEqual({
      op: "key",
      key: 27,
      options: { holdTime: 40 },
    });
    expect(step!.looks).toHaveLength(2);
    const [first, second] = step!.looks;
    expect(first).toMatchObject({
      op: "look",
      targets: screens,
      sightings: { open: [sighting(5, 6)], closed: [] },
    });
    expect(first!.frame).not.toBe(second!.frame);
    expect(step!.frame).toBe(first!.frame!);
    expect(await isPng(second!.frame!)).toBe(true);

    const replay = createReplayGame(recording);
    expect(await replay.game.look(screens)).toEqual({
      open: [sighting(5, 6)],
      closed: [],
    });
  });

  test("a hover is recorded as the input that ends its step, and replay takes it", async () => {
    const backend = scriptedBackend((request) =>
      request.op === "look"
        ? { sightings: { target: [sighting(5, 6)] }, debugPaths: null }
        : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const panel = { image: "ui/panel" };

    await recorder.game.hover({ x: 604, y: 307 });
    await recorder.game.look(panel);
    await recorder.saved();

    const recording = await loadRecording(folder);
    expect(recording.steps).toHaveLength(2);
    expect(recording.steps[0]!.input).toEqual({
      op: "hover",
      point: { x: 604, y: 307 },
    });

    const replay = createReplayGame(recording);
    await replay.game.hover({ x: 604, y: 307 });
    expect(await replay.game.look(panel)).toEqual([sighting(5, 6)]);
    expect(replay.input).toEqual([{ op: "hover", point: { x: 604, y: 307 } }]);
  });

  test("a snapshot is copied into the Recording", async () => {
    const backend = scriptedBackend(() => null);
    const shot = join(tempFolder(), "shot.png");
    writeFileSync(shot, ONE_PIXEL_PNG);
    const recorder = recordGame(
      { ...backend.game, snapshot: async () => ({ path: shot }) },
      tempFolder()
    );

    await recorder.game.snapshot();
    await recorder.saved();

    const recording = await loadRecording(recorder.folder);
    const { path } = await createReplayGame(recording).game.snapshot();
    expect(path.startsWith(recorder.folder)).toBe(true);
    expect(await isPng(path)).toBe(true);
  });

  test("a Run that is not recorded asks the backend for no Frame", async () => {
    const backend = scriptedBackend((request) =>
      request.op === "clickWhenSeen"
        ? { sighting: null, debugPath: null }
        : { sightings: { target: [] }, debugPaths: null }
    );

    await backend.game.look({ image: "ui/codex" });
    await backend.game.waitFor({ image: "ui/codex" }, { timeoutMs: 10 });
    await backend.game.clickWhenSeen({ image: "ui/ok" }, { timeoutMs: 10 });

    expect(backend.sent).toHaveLength(3);
    for (const request of backend.sent) {
      expect(request).not.toHaveProperty("saveFrameTo");
    }
  });
});

describe("record mode: what each look searched for", () => {
  test("a recorded look holds its resolved Target, Sightings and Frame, so a Probe on that Frame repeats the search", async () => {
    const backend = scriptedBackend((request) =>
      request.op === "clickWhenSeen"
        ? { sighting: null, debugPath: null }
        : { sightings: { target: [] }, best: { target: 0.4 }, debugPaths: null }
    );
    const folder = tempFolder();
    const run = openGameRun(backend.adapter, undefined, { recordTo: folder });
    const codex = {
      image: "ui/codex",
      region: { x: 100, y: 50, width: 200, height: 80 },
    };

    expect(await run.game.look(codex)).toEqual([]);
    await run.game.waitFor(
      { ok: { image: "ui/ok", threshold: 0.8 } },
      { timeoutMs: 10 }
    );
    await run.game.clickWhenSeen({ image: "ui/ok" }, { timeoutMs: 10 });
    await run.saved();

    const recording = await loadRecording(folder);
    const [look, waitFor, clickWhenSeen] = recording.steps[0]!.looks;
    expect(look).toMatchObject({
      op: "look",
      target: codex,
      searched: {
        image: "C:/assets/ui/codex.png",
        matcher: { kind: "gray" },
        region: codex.region,
        threshold: gameDefaults.threshold,
      },
      sightings: [],
    });
    expect(await isPng(look!.frame!)).toBe(true);
    expect(waitFor).toMatchObject({
      searched: {
        ok: {
          image: "C:/assets/ui/ok.png",
          matcher: { kind: "gray" },
          threshold: 0.8,
        },
      },
    });
    expect(clickWhenSeen).toMatchObject({
      searched: { image: "C:/assets/ui/ok.png" },
    });

    // The agent's replay: POST /game/look { args: [searched], frame }.
    const probe = backend.connection.probe(
      { runId: "probe-1", token: createCancellationToken() },
      { frame: look!.frame! }
    );
    const replayed = await probe.look((look as { searched: Target }).searched);
    const [original, again] = [backend.sent[0]!, backend.sent.at(-1)!];
    expect(again.targets).toEqual(original.targets);
    expect(again.frame).toBe(look!.frame);
    expect(replayed).toEqual({ sightings: [], best: 0.4, debugPaths: null });
  });
});
