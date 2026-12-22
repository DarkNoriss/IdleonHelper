// The fuel line read on soak 6's Frames (#293, ADR 0041), black but for the
// fuel panel: 28.4B with the UPGRADE tab open, 39B (no point), 15.6B and the
// cap's 43.7B. "288B" (ADR 0052: the bigger cap shows three digits and no
// point) was not seen live yet: it is composed from the 28.4B Frame's own
// glyphs at their 8 px pitch, recentred. Needs the published backend (`bun run build:backend`);
// skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { ReadTextRequest, TextRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { FUEL_TEXT_REQUEST, fuelOfText } from "./fuel-text";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the fuel line on soak 6's Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const read = async (
    frame: string,
    request: ReadTextRequest = FUEL_TEXT_REQUEST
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

  test.each([
    ["fuel-28.4B-shop-tab.png", "Fuel:28.4B?", 28.4e9, 0.1e9],
    ["fuel-39B.png", "Fuel:39B?", 39e9, 1e9],
    ["fuel-15.6B.png", "Fuel:15.6B?", 15.6e9, 0.1e9],
    ["fuel-43.7B-cap.png", "Fuel:43.7B?", 43.7e9, 0.1e9],
    ["fuel-288B-composed.png", "Fuel:288B?", 288e9, 1e9],
  ])("%s reads %s", async (frame, text, fuel, step) => {
    const got = await read(frame);
    expect(got.text).toBe(text);
    const shown = fuelOfText(got);
    expect(shown?.fuel).toBeCloseTo(fuel, -6);
    expect(shown?.step).toBeCloseTo(step, -6);
    // Every glyph matched exactly; the flame matched none.
    expect(got.places.slice(0, -1).every((p) => p.best === 0)).toBe(true);
    expect(got.places.at(-1)!.text).toBeNull();
  });

  test("each accepted glyph is at least the margin ahead of the next best", async () => {
    for (const frame of [
      "fuel-28.4B-shop-tab.png",
      "fuel-39B.png",
      "fuel-15.6B.png",
      "fuel-43.7B-cap.png",
      "fuel-288B-composed.png",
    ]) {
      const got = await read(frame);
      for (const place of got.places.slice(0, -1)) {
        expect(place.nextBest - place.best).toBeGreaterThanOrEqual(
          FUEL_TEXT_REQUEST.accept.margin
        );
      }
    }
  });

  test("a line with a glyph missing (no '4') does not read as a fuel", async () => {
    const got = await read("fuel-28.4B-shop-tab.png", {
      ...FUEL_TEXT_REQUEST,
      glyphs: FUEL_TEXT_REQUEST.glyphs.filter((g) => g.text !== "4"),
    });
    expect(got.text).toBe("Fuel:28.?B?");
    expect(fuelOfText(got)).toBeNull();
  });
});
