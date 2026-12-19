// The shop's reads on #209 Frames (#239), full-window and black but for the
// upgrade list. `shop-before-buy.png` / `shop-after-buy.png`: rows 34-39 in
// view, Customer Surcharge IV (visible row 3) at Lv 1, then Lv 2 after one
// click. `shop-research-banners.png`: row 40 open, rows 41-45 under
// "RESEARCH LV N REQUIRED" banners. Needs the published backend
// (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { ReadSlotsRequest, SlotsRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { bannerRows, lvRequest, RESEARCH_BANNER } from "./shop";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the shop on research Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const read = async (
    frame: string,
    request: ReadSlotsRequest
  ): Promise<SlotsRead> => {
    const reply = await backend.send("readSlots", {
      ...request,
      label: {
        ...request.label,
        glyphs: request.label.glyphs.map((g) => ({
          ...g,
          image: resolveImagePath(g.image, ASSETS),
        })),
      },
      ...(request.until
        ? { until: { intervalMs: 100, ...request.until } }
        : {}),
      frame: join(FRAMES, frame),
    });
    expect(reply.error).toBeUndefined();
    return reply.result as SlotsRead;
  };

  test("a purchase changes the row's Lv mask; a row not bought keeps its own", async () => {
    const before = await read("shop-before-buy.png", lvRequest(3));
    const after = await read("shop-after-buy.png", lvRequest(3));
    expect(before.slots[0]!.bright).toBeGreaterThan(0);
    expect(after.slots[0]!.mask).not.toBe(before.slots[0]!.mask);

    const other = await read("shop-before-buy.png", lvRequest(1));
    const otherAfter = await read("shop-after-buy.png", lvRequest(1));
    expect(otherAfter.slots[0]!.mask).toBe(other.slots[0]!.mask);
  });

  test("the confirm read compares pixels: changed on the after Frame, timed out on the same one", async () => {
    const before = await read("shop-before-buy.png", lvRequest(3));
    const until = {
      previous: before.slots,
      watch: [0],
      timeoutMs: 1000,
      compare: "pixels" as const,
    };
    expect(
      (await read("shop-after-buy.png", { ...lvRequest(3), until })).timedOut
    ).toBe(false);
    expect(
      (await read("shop-before-buy.png", { ...lvRequest(3), until })).timedOut
    ).toBe(true);
    // The label compare cannot see it: "Lv 1" and "Lv 2" both have bright pixels.
    const { compare: _, ...labelUntil } = until;
    expect(
      (await read("shop-after-buy.png", { ...lvRequest(3), until: labelUntil }))
        .timedOut
    ).toBe(true);
  });

  const banners = async (frame: string): Promise<number[]> => {
    const reply = await backend.send("look", {
      frame: join(FRAMES, frame),
      debug: false,
      targets: {
        banner: {
          image: resolveImagePath(RESEARCH_BANNER.image!, ASSETS),
          matcher: { kind: "gray" },
          region: null,
          threshold: 0.925,
        },
      },
    });
    expect(reply.error).toBeUndefined();
    const result = reply.result as {
      sightings: Record<string, { point: { x: number; y: number } }[]>;
    };
    return bannerRows(result.sightings.banner!);
  };

  test("the RESEARCH banners sit on visible rows 1-5; open rows show none", async () => {
    expect(await banners("shop-research-banners.png")).toEqual([1, 2, 3, 4, 5]);
    expect(await banners("shop-before-buy.png")).toEqual([]);
  });
});
