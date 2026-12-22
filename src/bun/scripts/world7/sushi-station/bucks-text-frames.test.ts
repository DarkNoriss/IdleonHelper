// The bucks line read on the soaks' SUSHI-tab Frames (#349, ADR 0047), black
// but for the bucks panel; together they show all ten digits, the point, "e"
// and the trailing-zero forms "9.3e34", "3e34" and "1e35". Needs the
// published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { ReadTextRequest, TextRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { BUCKS_TEXT_REQUEST, bucksOfText } from "./bucks-text";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

const SHOWN = [
  "1.68e34",
  "1.69e34",
  "2.64e34",
  "1.33e35",
  "7.07e34",
  "5.53e34",
  "2.16e35",
  "9.3e34",
  "3e34",
  "1e35",
];

describe.skipIf(!hasBackend())("the bucks line on the soaks' Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const read = async (
    frame: string,
    request: ReadTextRequest = BUCKS_TEXT_REQUEST
  ): Promise<TextRead> => {
    const reply = await backend.send("readText", {
      ...request,
      glyphs: request.glyphs.map((g) => ({
        ...g,
        image: resolveImagePath(g.image, ASSETS),
      })),
      frame: join(FRAMES, frame),
    });
    expect(reply.error).toBeUndefined();
    return reply.result as TextRead;
  };

  test.each(SHOWN)("bucks-%s.png reads as shown", async (text) => {
    const got = await read(`bucks-${text}.png`);
    expect(got.text).toBe(text);
    expect(bucksOfText(got)!.bucks / Number(text)).toBeCloseTo(1, 12);
    expect(got.places.every((p) => p.best === 0)).toBe(true);
  });

  test("each accepted glyph is at least the margin ahead of the next best", async () => {
    for (const text of SHOWN) {
      const got = await read(`bucks-${text}.png`);
      for (const place of got.places) {
        expect(place.nextBest - place.best).toBeGreaterThanOrEqual(
          BUCKS_TEXT_REQUEST.accept.margin
        );
      }
    }
  });

  test("a line with a glyph missing (no '6') does not read as bucks", async () => {
    const got = await read("bucks-2.16e35.png", {
      ...BUCKS_TEXT_REQUEST,
      glyphs: BUCKS_TEXT_REQUEST.glyphs.filter((g) => g.text !== "6"),
    });
    expect(got.text).toBe("2.1?e35");
    expect(bucksOfText(got)).toBeNull();
  });
});
