// The "LEVEL UP" badge Target (#251) on #209 Frames. `bonus-tab-level-up.png`:
// the BONUS tab (from `06-bonus-tab.png`), black but for the Tier grid, with
// badges on Tiers 61 and 62. The SUSHI-tab fixtures show none. Needs the
// published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { LEVEL_UP_BADGE } from "./knowledge-tab";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the LEVEL UP badge on #209 Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const badges = async (frame: string) => {
    const reply = await backend.send("look", {
      frame: join(FRAMES, frame),
      debug: false,
      targets: {
        badge: {
          ...LEVEL_UP_BADGE,
          image: resolveImagePath(LEVEL_UP_BADGE.image, ASSETS),
          region: LEVEL_UP_BADGE.region ?? null,
        },
      },
    });
    expect(reply.error).toBeUndefined();
    const result = reply.result as {
      sightings: Record<string, { point: { x: number; y: number } }[]>;
    };
    return result.sightings.badge!.map((s) => s.point);
  };

  test("finds the badges on Tiers 61 and 62 of the BONUS tab", async () => {
    const points = await badges("bonus-tab-level-up.png");
    expect(points.map((p) => [p.x, p.y]).sort((a, b) => a[0]! - b[0]!)).toEqual(
      [
        [50, 332],
        [104, 334],
      ]
    );
  });

  test("finds none on Frames without a badge", async () => {
    expect(await badges("tiers-1-63.png")).toEqual([]);
    expect(await badges("board-tiers-35-60.png")).toEqual([]);
    expect(await badges("shop-before-buy.png")).toEqual([]);
  });
});
