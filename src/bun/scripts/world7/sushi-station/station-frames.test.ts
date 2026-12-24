// The "Sushi Station" label the World 7 town shows over the paper stack
// (#294), on Frames of #244 live pass 3. Needs the published backend
// (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { gameDefaults } from "../../../game/game-defaults";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { LAVA_MESSAGE, lavaMessageX } from "../../game-nav/lava-message";
import { PAPER_STACK, STATION_LABEL } from "../../game-nav/world-7-town";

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

  // #244 pass 4: after the station closed, the game hid the label behind a
  // chat bubble with the character beside the stack; a click on the stack
  // brought it back.
  test("hidden beside the stack, shown again after a click on the stack", async () => {
    expect(await labels("town-label-hidden-by-stack.png")).toEqual([]);
    expect(await labels("town-label-after-stack-click.png")).toEqual([
      { x: 763, y: 243 },
    ]);
  });
});

describe.skipIf(!hasBackend())("the paper stack in the town", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const stacks = async (frame: string) => {
    const reply = await backend.send("look", {
      frame: join(FRAMES, frame),
      debug: false,
      targets: {
        stack: {
          image: resolveImagePath(PAPER_STACK.image!, ASSETS),
          matcher: PAPER_STACK.matcher!,
          region: null,
          threshold: PAPER_STACK.threshold!,
        },
      },
    });
    expect(reply.error).toBeUndefined();
    const result = reply.result as {
      sightings: Record<string, { point: { x: number; y: number } }[]>;
    };
    return result.sightings.stack!.map((s) => s.point);
  };

  test("seen beside the character, with its bubble or its labels over it", async () => {
    expect(await stacks("town-label-hidden-by-stack.png")).toEqual([
      { x: 623, y: 268 },
    ]);
    expect(await stacks("town-on-paper-stack.png")).toHaveLength(1);
    expect(await stacks("town-station-label.png")).toHaveLength(1);
  });

  test("not seen with the character standing on it, nor on the open station", async () => {
    expect(await stacks("town-standing-on-stack.png")).toEqual([]);
    expect(await stacks("tabs-sushi.png")).toEqual([]);
  });
});

// #393, soak 13: the message sat over the Sushi Station label.
describe.skipIf(!hasBackend())("the Lava message", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  const messages = async (frame: string) => {
    const reply = await backend.send("look", {
      frame: join(FRAMES, frame),
      debug: false,
      targets: {
        message: {
          image: resolveImagePath(LAVA_MESSAGE.image, ASSETS),
          matcher: { kind: "gray" },
          region: null,
          threshold: gameDefaults.threshold,
        },
      },
    });
    expect(reply.error).toBeUndefined();
    const result = reply.result as {
      sightings: Record<string, { point: { x: number; y: number } }[]>;
    };
    return result.sightings.message!.map((s) => s.point);
  };

  test("seen over the town, its X where soak 13 clicked it", async () => {
    const [point, ...more] = await messages("town-lava-message.png");
    expect(more).toEqual([]);
    expect(lavaMessageX(point!)).toEqual({ x: 613, y: 52 });
  });

  test("not seen once closed, nor on the open station", async () => {
    expect(await messages("town-lava-message-closed.png")).toEqual([]);
    expect(await messages("board-tiers-35-60.png")).toEqual([]);
    expect(await messages("shop-research-banners.png")).toEqual([]);
  });
});
