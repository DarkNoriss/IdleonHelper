import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { useCandy } from "../scripts/general/candy/use-candy";
import { createCancellationToken } from "../utils/cancellation-token";
import type { Sighting } from "./game";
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
    resolveImage: (image) => `C:/assets/${image}.png`,
    log: () => {},
  });
  const token = createCancellationToken();
  const game = connection.adapter.create({ runId: "run-1", token });
  return { game, token, sent };
};

const sighting = (x: number, y: number): Sighting => ({
  point: { x, y },
  score: 0.97,
});

const isPng = async (path: string): Promise<boolean> => {
  const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
  return PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
};

describe("record mode", () => {
  test("a script recorded against the game passes when replayed from the Recording", async () => {
    const seen = [sighting(512, 300), sighting(560, 300), null];
    const backend = scriptedBackend((request) =>
      request.op === "clickWhenSeen"
        ? { sighting: seen.shift() ?? null, debugPath: null }
        : null
    );
    const folder = tempFolder();
    const recorder = recordGame(backend.game, folder);
    const openItems = async () => true;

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
});
