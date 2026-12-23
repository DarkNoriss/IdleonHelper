// The shapes mode's panel read on real Frames (#365), black but for its lines
// and the total rate. They need the published backend (`bun run
// build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { readLine } from "./research-screen";
import { readShapePanel, shapeNamed } from "./shape-screen";

describe.skipIf(!hasBackend())("the shapes mode's panel", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, `frames/${frame}.png`));

  test.each([
    ["shapes-green-selected", 2, 416, 145, 13_305_367],
    ["shapes-cyan-moved", 3, 488, 295, 12_109_129],
    ["shapes-blue-cut-short", 1, 114, 242, null],
  ] as const)("%s", async (frame, shape, x, y, rate) => {
    expect(await readShapePanel(on(frame))).toMatchObject({
      kind: "selected",
      shape,
      x,
      y,
      angle: 0,
    });
    const { value } = await readLine(on(frame), "total");
    expect(value).toBe(rate ?? value);
  });

  test("tells that no shape is selected from a screen without the mode", async () => {
    expect(await readShapePanel(on("shapes-none-selected"))).toMatchObject({
      kind: "none",
    });
    expect(await readShapePanel(on("research-total"))).toBeNull();
  });
});

describe("a Grid shape's name", () => {
  test("is told by the letters that read", () => {
    expect(shapeNamed("GREEN?ICR0S?UARE")).toBe(2);
    expect(shapeNamed("C?ANHEXAG0N")).toBe(3);
    expect(shapeNamed("??UECIRC?E")).toBe(1);
  });

  test("is not guessed from too few, or from another word", () => {
    expect(shapeNamed("????CIR???")).toBeNull();
    expect(shapeNamed("???????????")).toBeNull();
    expect(shapeNamed("GREENEXAG0N")).toBeNull();
    expect(shapeNamed("")).toBeNull();
  });
});
