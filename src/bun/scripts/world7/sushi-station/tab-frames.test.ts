// Which station tab is active (#244), on live Frames black but for the tab
// strip: SUSHI, UPGRADE, and BONUS and SUSHI with the mouse on their label
// (hovered icons grow). The labels' Targets matched UPGRADE on both the SUSHI
// and the UPGRADE tab, so the tab is read from the icons' outline. Needs the
// published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { SlotsRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { activeTabOf, TAB_REQUEST } from "./station";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the active tab on #244 Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const activeOn = async (frame: string) => {
    const reply = await backend.send("readSlots", {
      ...TAB_REQUEST,
      label: {
        ...TAB_REQUEST.label,
        glyphs: TAB_REQUEST.label.glyphs.map((g) => ({
          ...g,
          image: resolveImagePath(g.image, ASSETS),
        })),
      },
      frame: join(FRAMES, frame),
    });
    expect(reply.error).toBeUndefined();
    return activeTabOf(reply.result as SlotsRead);
  };

  test("reads SUSHI, UPGRADE and BONUS, hovered or not", async () => {
    expect(await activeOn("tabs-sushi.png")).toBe("sushi");
    expect(await activeOn("tabs-upgrade.png")).toBe("upgrade");
    expect(await activeOn("tabs-bonus-hovered.png")).toBe("bonus");
    expect(await activeOn("tabs-sushi-hovered.png")).toBe("sushi");
  });
});
