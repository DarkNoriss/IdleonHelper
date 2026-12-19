// The Shaker panel's use counts on #209's SUSHI tab Frame (Salt 11, Pepper
// 12, Saffron 13), black but for the Shakers. Needs the published backend
// (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { SlotsRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { shakerCounts, shakerPanelRequest } from "./shakers";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the Shaker panel on a research Frame", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  test("reads each Shaker's use count with the Tier label glyphs", async () => {
    const request = shakerPanelRequest();
    const reply = await backend.send("readSlots", {
      ...request,
      label: {
        ...request.label,
        glyphs: request.label.glyphs.map((g) => ({
          ...g,
          image: resolveImagePath(g.image, ASSETS),
        })),
      },
      frame: join(FRAMES, "shakers-11-12-13.png"),
    });
    expect(reply.error).toBeUndefined();

    expect(shakerCounts(reply.result as SlotsRead)).toEqual({
      salt: 11,
      pepper: 12,
      saffron: 13,
    });
  });
});
