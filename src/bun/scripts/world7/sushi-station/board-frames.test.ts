// The backend's readSlots on research Frames (#208, #207 and the Tier Vision
// check), cropped to the Sushi Station panel so they hold no account values.
// The panel crops start at Game y = 40, so Slot centres sit at
// (49 + 47c, 45 + 47r). `tiers-1-63.png` is #208's one-Slot-per-Tier sheet at
// Frame scale: 48 x 57 px tiles with the Slot centre at (23, 23).
// `fires-green-blue-pink-orange.png` is a full-window Frame left black but for
// the Fire row (y 442-481): #209's green Fires, with columns 2-4 pasted from
// #208's Fire cycle (blue, pink, orange) and column 14 blanked (no Fire).
// Needs the published backend (`bun run build:backend`); skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { parseBoard, position as at } from "@/shared/sushi/board";
import type { RawJson } from "../../../../types/raw-json";
import type { ReadSlotsRequest, SlotsRead } from "../../../game/game";
import { resolveImagePath } from "../../../game/image-path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import {
  boardFromRead,
  boardRequest,
  slotPositions,
  sushiSaveOf,
} from "./board-reader";
import { fireRequest, firesOf, firesReadRequest, giftBannerOf } from "./fires";

const ASSETS = join(import.meta.dir, "../../../../../resources/assets");
const FRAMES = join(import.meta.dir, "frames");
const SAMPLE_SAVE = join(
  import.meta.dir,
  "../../../../../docs/game-data/sample-save.json"
);
const PANEL_FIRST_SLOT = { x: 49, y: 45 };

/** Rows 3 to 6 are regular Plates up to r6c9; r6c10 on and row 7 are locked. */
const REGULAR_ROWS = [
  ". . . . . . . . . . . . . . .",
  ". . . . . . . . . . . . . . .",
  ". . . . . . . . . . . . . . .",
  ". . . . . . . . . . # # # # #",
];

describe.skipIf(!hasBackend())("readSlots on research Frames", () => {
  let backend: TestBackend;

  beforeAll(() => {
    backend = startTestBackend();
  });

  afterAll(async () => {
    await backend.stop();
  });

  /** The request as the live adapter sends it, on a fixture Frame. */
  const send = (frame: string, request: ReadSlotsRequest) =>
    backend.send("readSlots", {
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

  const read = async (
    frame: string,
    request: ReadSlotsRequest
  ): Promise<SlotsRead> => {
    const reply = await send(frame, request);
    expect(reply.error).toBeUndefined();
    return reply.result as SlotsRead;
  };

  const boardOf = async (frame: string) =>
    boardFromRead(
      await read(frame, boardRequest(slotPositions(PANEL_FIRST_SLOT))),
      null
    );

  test("Tiers 35-60 on blue, gold and red Plates, an empty red Slot, regular and locked positions", async () => {
    const reading = await boardOf("board-tiers-35-60.png");
    expect(reading.board.positions).toEqual(
      parseBoard([
        "60 57 60 56 60 55 60 53 60 52 60 51 60 50 60",
        "49 60 48 60 47 60 46 60 45 60 44 60 43 42 41",
        "40 39 38 37 36 36 36 35 35 . . . . . .",
        ...REGULAR_ROWS,
      ]).positions
    );
    expect(reading.tierVisionOff).toBe(false);
  });

  // #259: the Slots of the last drag read as Unreadable for a few hundred ms
  // after it. Live park Frames (#244), panel crops: the swap r2c3 -> r0c1
  // draws both its sushi scaled up, the label ~3 px up and left of its
  // anchor (`board-drop-swap-animating.png`, 120 ms after the drag), and
  // reads as a Tier 80 ms later (`board-drop-swap-settled.png`). A click
  // elsewhere right after a drag dims the last drag's two sushi below the
  // label's fill V for a moment (`board-drop-dimmed.png`, r2c3 and r0c12).
  // The hover is not it: the posted mouse stays on the drop target, which
  // reads once the animation ends.
  test("a drop animation hides the Tier labels of the drag's Slots; they read once it ends (#259)", async () => {
    const sushiAt = (
      reading: Awaited<ReturnType<typeof boardOf>>,
      position: number
    ) => {
      const p = reading.board.positions[position];
      return p?.kind === "slot" ? p.sushi : p?.kind;
    };
    const animating = await boardOf("board-drop-swap-animating.png");
    expect(animating.unreadable.map((u) => u.position)).toEqual([at(2, 3)]);
    const settled = await boardOf("board-drop-swap-settled.png");
    expect(settled.unreadable).toEqual([]);
    expect(sushiAt(settled, at(2, 3))).toBe(36);
    const dimmed = await boardOf("board-drop-dimmed.png");
    expect(dimmed.unreadable.map((u) => u.position)).toEqual([
      at(0, 12),
      at(2, 3),
    ]);
  });

  // #319: Kept Frames of live Unreadable Slots (b5cb6769 and c879cfec),
  // panel crops. A neighbour's drop bounce draws its sushi scaled up over
  // the label's outer outline: the T38 at r3c9 (the 37 beside it), the T41
  // at r4c4 (the 40), the T32 at r1c6 (the 33). The label itself is whole,
  // so it reads: the glyph masks care only for the dark ring next to the fill.
  test("a neighbour's drop bounce over a Tier label's outline: the label still reads (#319)", async () => {
    const t38 = await boardOf("board-t38-sprite-on-label.png");
    const t41 = await boardOf("board-t41-sprite-on-label.png");
    const t32 = await boardOf("board-t32-sprite-on-label.png");
    for (const reading of [t38, t41, t32]) {
      expect(reading.unreadable).toEqual([]);
    }
    const sushi = (reading: typeof t38, position: number) => {
      const p = reading.board.positions[position];
      return p?.kind === "slot" ? p.sushi : p?.kind;
    };
    expect([8, 9, 10, 11].map((c) => sushi(t38, at(3, c)))).toEqual([
      39, 38, 37, 36,
    ]);
    expect([3, 4, 5].map((c) => sushi(t41, at(4, c)))).toEqual([42, 41, 40]);
    expect([5, 6].map((c) => sushi(t32, at(1, c)))).toEqual([33, 32]);
  });

  // #319: in `board-drop-bounce-green-50.png` the T34 at r2c3 is drawn 2 px
  // up and 1 left of its anchor (a drop bounce: it reads there), and r3c10 is
  // a fading drag source. Both stay Unreadable until the animation ends
  // (#259). The T50 with a green label at r3c11 reads.
  test("a label off its anchor and a fading drag source stay Unreadable; a green label reads (#319)", async () => {
    const reading = await boardOf("board-drop-bounce-green-50.png");
    expect(reading.unreadable.map((u) => u.position)).toEqual([
      at(2, 3),
      at(3, 10),
    ]);
    const p = (position: number) => reading.board.positions[position];
    expect(p(at(3, 11))).toMatchObject({ sushi: 50 });
    expect(p(at(3, 12))).toMatchObject({ sushi: 49 });
    // The same bounce on a T52 at r2c14 (`board-drop-bounce-52.png`).
    const t52 = await boardOf("board-drop-bounce-52.png");
    expect(t52.unreadable.map((u) => u.position)).toEqual([at(2, 14)]);
  });

  // #319: trimming the masks to the ring next to the fill must not bring two
  // glyphs closer than the read rule can tell apart: the tens accept needs
  // the next-best at least 5 worse, so every read ones digit keeps that too.
  test("every Tier read on the research boards keeps its next-best glyph at least 5 worse", async () => {
    for (const frame of [
      "board-tiers-35-60.png",
      "board-tiers-9-61.png",
      "board-drop-swap-settled.png",
      "board-t38-sprite-on-label.png",
      "board-t41-sprite-on-label.png",
      "board-t32-sprite-on-label.png",
      "board-drop-bounce-green-50.png",
    ]) {
      const { slots } = await read(
        frame,
        boardRequest(slotPositions(PANEL_FIRST_SLOT))
      );
      for (const slot of slots.filter((s) => s.value !== null)) {
        expect(slot.nextBest - slot.best).toBeGreaterThanOrEqual(5);
      }
    }
  });

  test("the Sample Save, taken with the same board, agrees and gives the Plates", async () => {
    const sample = (await Bun.file(SAMPLE_SAVE).json()) as RawJson;
    const save = sushiSaveOf({
      save: sample,
      lastUpdated: null,
      receivedAt: 1,
      fromCache: false,
    });
    const reading = boardFromRead(
      await read(
        "board-tiers-35-60.png",
        boardRequest(slotPositions(PANEL_FIRST_SLOT))
      ),
      save
    );
    expect(reading.disagreements).toEqual({
      slotsNotInSave: [],
      slotsOnlyInSave: [],
      ownedCount: null,
      tiers: [],
    });
    // Cold (2) r0c0-c7, Milktoast (3) to r1c4, Hot (1) to r2c9, then regular.
    expect(reading.board.positions.slice(6, 10)).toEqual([
      { kind: "slot", plate: 2, sushi: 60 },
      { kind: "slot", plate: 2, sushi: 53 },
      { kind: "slot", plate: 3, sushi: 60 },
      { kind: "slot", plate: 3, sushi: 52 },
    ]);
    expect(reading.board.positions[39]).toEqual({
      kind: "slot",
      plate: 1,
      sushi: null,
    });
  });

  test("each read carries its Frame's hash: equal for the same Frame, different for another (Frozen Frames, #243)", async () => {
    const request = boardRequest(slotPositions(PANEL_FIRST_SLOT));
    const first = await read("board-tiers-35-60.png", request);
    const again = await read("board-tiers-35-60.png", request);
    const other = await read("board-tiers-9-61.png", request);
    expect(first.frame).toMatch(/^[0-9a-f]{16}$/);
    expect(again.frame).toBe(first.frame!);
    expect(other.frame).not.toBe(first.frame!);
  });

  test("Tiers 9-61, with empty Cold (blue) Slots whose border glints", async () => {
    const reading = await boardOf("board-tiers-9-61.png");
    expect(reading.board.positions).toEqual(
      parseBoard([
        ". 57 61 56 . 55 61 53 60 52 60 51 60 50 60",
        "49 60 48 60 47 60 46 60 45 60 44 60 43 42 12",
        "42 37 36 35 12 11 10 9 . . . . . . .",
        ...REGULAR_ROWS,
      ]).positions
    );
  });

  test("Tier Vision off: every sushi is unreadable, and the reading says so", async () => {
    const reading = await boardOf("board-tier-vision-off.png");
    expect(reading.board.positions).toEqual(
      parseBoard([
        "? ? ? ? ? ? ? ? ? ? ? ? ? ? ?",
        "? ? ? ? ? ? ? ? ? ? ? ? ? ? .",
        "? ? ? ? ? ? ? ? ? ? . . . . .",
        ...REGULAR_ROWS,
      ]).positions
    );
    expect(reading.tierVisionOff).toBe(true);
  });

  test("every Tier seen live, 1 to 63, the 20-29 band included", async () => {
    const tiers = [
      ...Array.from({ length: 34 }, (_, i) => i + 1),
      37,
      38,
      39,
      40,
      45,
      46,
      47,
      48,
      49,
      50,
      51,
      52,
      53,
      55,
      56,
      57,
      60,
      61,
      62,
      63,
    ];
    const positions = tiers.map((_, i) => ({
      x: 48 * (i % 12) + 23,
      y: 57 * Math.floor(i / 12) + 23,
    }));
    const { slots } = await read("tiers-1-63.png", {
      ...boardRequest(positions),
    });
    expect(slots.map((s) => s.value)).toEqual(tiers);
    // Each Tier's glyphs stay at least 5 apart (#319: the trimmed masks).
    for (const slot of slots) {
      expect(slot.nextBest - slot.best).toBeGreaterThanOrEqual(5);
    }
  });

  test("until on a Frame file answers at once: changed when a watched position differs", async () => {
    const request = boardRequest(slotPositions(PANEL_FIRST_SLOT));
    const before = await read("board-tiers-35-60.png", request);
    const same = await read("board-tiers-35-60.png", {
      ...request,
      until: { previous: before.slots, watch: [0, 1], timeoutMs: 5000 },
    });
    expect(same.timedOut).toBe(true);
    expect(same.slots).toEqual(before.slots);

    // r0c0 holds 60 in one Frame and is empty in the other.
    const changed = await read("board-tiers-9-61.png", {
      ...request,
      until: { previous: before.slots, watch: [0], timeoutMs: 5000 },
    });
    expect(changed.timedOut).toBe(false);
    expect(changed.slots[0]!.value).toBeNull();
    expect(changed.slots).toHaveLength(120);
  });

  test("a previous read of the wrong length is a bad request", async () => {
    const reply = await send("board-tiers-35-60.png", {
      ...boardRequest([{ x: 49, y: 45 }]),
      until: { previous: [], watch: [0], timeoutMs: 100 },
    });
    expect(reply.error?.code).toBe("bad-request");
  });

  test("the Fires by the colour of their flames: green, blue, pink, orange, and none where nothing burns", async () => {
    const flames = await read(
      "fires-green-blue-pink-orange.png",
      fireRequest()
    );
    expect(firesOf(flames, 15)).toEqual([
      1, 2, 3, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, 1,
    ]);
  });

  test("the daily gift banner under the Fires (#244 live pass 2), and none with the chat tab there", async () => {
    // Both Frames are the strip x 0-400, y 430-512 of a live Frame; the
    // flames right of it are read at its corner.
    const strip = (): ReadSlotsRequest => {
      const request = firesReadRequest();
      return {
        ...request,
        positions: request.positions.map((p) =>
          p.x < 380 ? { x: p.x, y: p.y - 430 } : { x: 0, y: 0 }
        ),
      };
    };
    const banner = await read("fires-daily-gift-banner.png", strip());
    expect(giftBannerOf(banner)).toBe(true);
    // Column 3 caught mid-way through its clicks to pink.
    expect(firesOf(banner, 4)).toEqual([1, 3, 2, 0]);
    const none = await read("fires-no-gift-banner.png", strip());
    expect(giftBannerOf(none)).toBe(false);
  });
});
