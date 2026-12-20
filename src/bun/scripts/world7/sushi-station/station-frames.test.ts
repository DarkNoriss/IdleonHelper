// The "Sushi Station" label the World 7 town shows over the paper stack
// (#294), on Frames of #244 live pass 3. Needs the published backend
// (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { STATION_LABEL } from "./station";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the Sushi Station label in the town", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const labels = async (frame: string) => {
    const reply = await backend.send("look", {
      frame: join(FRAMES, frame),
      debug: false,
      targets: {
        label: {
          image: resolveImagePath(STATION_LABEL.image!, ASSETS),
          matcher: STATION_LABEL.matcher!,
          region: null,
          threshold: 0.925,
        },
      },
    });
    expect(reply.error).toBeUndefined();
    const result = reply.result as {
      sightings: Record<string, { point: { x: number; y: number } }[]>;
    };
    return result.sightings.label!.map((s) => s.point);
  };

  test("seen over the stack with the character left of it, whatever is behind", async () => {
    expect(await labels("town-station-label.png")).toEqual([
      { x: 842, y: 240 },
    ]);
  });

  // Over the stack the game draws a chat bubble instead: the step left shows it.
  test("not seen with the character on the paper stack", async () => {
    expect(await labels("town-on-paper-stack.png")).toEqual([]);
  });

  test("not seen when the window's right edge clips it", async () => {
    expect(await labels("town-station-label-clipped.png")).toEqual([]);
  });

  test("not seen on the open station", async () => {
    expect(await labels("tabs-sushi.png")).toEqual([]);
  });
});
