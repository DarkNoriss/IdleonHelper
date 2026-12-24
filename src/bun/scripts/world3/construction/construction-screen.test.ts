// The Construction screen read on real Frames (#466). Those named "made-" are
// real ones too, with one drawing of the game's own font images painted in: no
// Frame shows it yet. They need the published backend (`bun run
// build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  type BuildingMark,
  readBars,
  readBuildSlots,
  readDisplay,
  readMarks,
  readPage,
  readPanel,
  readSelected,
  readSwitch,
  readTab,
} from "./construction-screen";

const FRAMES = join(import.meta.dir, "frames");

describe.skipIf(!hasBackend())("the Construction screen", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(backend, join(FRAMES, `${frame}.png`));

  test("the open tab, on every Frame", async () => {
    for (const file of readdirSync(FRAMES)) {
      const frame = file.replace(".png", "");
      const expected = frame.startsWith("cogs-")
        ? "cogs"
        : /^(building|made-)/.test(frame)
          ? "buildings"
          : null;
      expect([frame, await readTab(on(frame))]).toEqual([frame, expected]);
    }
  });

  test.each([
    ["cogs-page-1", "off", "off", "off"],
    ["cogs-shelf-open", "on", "off", "off"],
    ["cogs-flags-on", "off", "on", "off"],
    ["buildings-bars-on", null, null, null],
    ["codex-quick-ref", null, null, null],
  ] as const)(
    "%s: Cog shelf %p, Place Flags %p, trash %p",
    async (frame, shelf, placeFlags, trash) => {
      expect({
        shelf: await readSwitch(on(frame), "shelf"),
        placeFlags: await readSwitch(on(frame), "placeFlags"),
        trash: await readSwitch(on(frame), "trash"),
      }).toEqual({ shelf, placeFlags, trash });
    }
  );

  test.each([
    ["cogs-page-1", "none"],
    ["cogs-display-build", "buildRate"],
    ["cogs-display-flaggy", "flaggyRate"],
    ["cogs-display-exp", "exp"],
    ["buildings-bars-on", null],
  ] as const)("%s displays %p", async (frame, display) => {
    expect(await readDisplay(on(frame))).toBe(display);
  });

  test("the page of the Spare places", async () => {
    expect(await readPage(on("cogs-page-1"))).toBe(1);
    expect(await readPage(on("cogs-page-8"))).toBe(8);
    for (let page = 2; page <= 7; page++) {
      expect(await readPage(on(`cogs-left-page-${page}`))).toBe(page);
    }
    expect(await readPage(on("buildings-bars-on"))).toBeNull();
  });

  test.each([
    ["buildings-bars-on", "on"],
    ["buildings-bars-off", "off"],
    ["cogs-page-1", null],
    ["codex-quick-ref", null],
  ] as const)("%s: progress bars %p", async (frame, bars) => {
    expect(await readBars(on(frame))).toBe(bars);
  });

  test("the mark over each Building", async () => {
    const marks: BuildingMark[] = [
      ...Array.from({ length: 9 }, () => "highest" as const),
      ...(["short", "short", "full", "full", "short", "short"] as const),
      ...(["short", "full", "building"] as const),
      ...(["highest", "short"] as const),
      ...Array.from({ length: 7 }, () => "highest" as const),
    ];
    expect(await readMarks(on("buildings-bars-on"))).toEqual(marks);
    const green = marks.map((mark, i) => (i === 9 ? "payable" : mark));
    // Of that Frame only the upper two rows are left.
    expect((await readMarks(on("made-mark-payable"))).slice(0, 18)).toEqual(
      green.slice(0, 18)
    );
    expect(new Set(await readMarks(on("codex-quick-ref")))).toEqual(
      new Set([null])
    );
  });

  test("the Build slots, and which of them are Trimmed", async () => {
    const trimmed = Array.from({ length: 6 }, (_, slot) => ({
      trimmed: true,
      taken: slot < 4,
    }));
    const plain = { trimmed: false, taken: false };
    expect(await readBuildSlots(on("buildings-bars-on"))).toEqual([
      ...trimmed,
      plain,
      plain,
    ]);
    expect(new Set(await readBuildSlots(on("cogs-page-1")))).toEqual(
      new Set([null])
    );
  });

  test.each([
    ["building-panel-full", 11, { level: 172, button: "build" }],
    ["building-panel-short-of-salts", 9, { level: 142, button: "short" }],
    ["made-panel-stop", 11, { level: 172, button: "stop" }],
    ["made-panel-upgrade", 11, { level: 172, button: "upgrade" }],
    ["made-panel-max", 11, { level: 172, button: "highest" }],
    ["building-panel-stop", 16, { level: 186, button: "stop" }],
    ["building-panel-upgrade", 11, { level: 172, button: "upgrade" }],
    // The arrow of the Building beside it is drawn over its upper left corner.
    ["building-panel-beside-arrow", 23, { level: 210, button: "build" }],
  ] as const)("%s: Building %d, %p", async (frame, building, panel) => {
    expect(await readSelected(on(frame))).toBe(building);
    expect(await readPanel(on(frame), building)).toEqual(panel);
    expect(await readPanel(on(frame), building + 1)).toBeNull();
  });

  test("the green arrow over a payable level", async () => {
    const marks = await readMarks(on("buildings-green-arrows"));
    expect(marks.flatMap((mark, i) => (mark === "payable" ? [i] : []))).toEqual(
      [25, 26]
    );
    expect(marks[22]).toBe("full");
  });

  test("no Building is selected, or it cannot be told", async () => {
    expect(await readSelected(on("buildings-bars-on"))).toBe("none");
    expect(await readSelected(on("buildings-bars-off"))).toBe("none");
    expect(await readSelected(on("cogs-page-1"))).toBeNull();
    expect(await readSelected(on("codex-quick-ref"))).toBeNull();
  });
});
