// The Construction screen read on real Frames (#466). Those named "made-" are
// real ones too, with one drawing of the game's own font images painted in: no
// Frame shows it yet. They need the published backend (`bun run
// build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { printedNumber } from "../../../../shared/construction/totals";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { readGiftBar } from "../../_shared/gift-bar";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  type BuildingMark,
  readBars,
  readBuildSlots,
  readCogSlots,
  readDisplay,
  readFlagBox,
  readFlagsPlaced,
  readMarks,
  readPage,
  readPanel,
  readPrice,
  readSelected,
  readSpares,
  readSwitch,
  readTab,
  readTotals,
  readWaiting,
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
      const expected = /^(made-)?cogs-/.test(frame)
        ? "cogs"
        : /^(building|made-)/.test(frame)
          ? "buildings"
          : null;
      expect([frame, await readTab(on(frame))]).toEqual([frame, expected]);
    }
  });

  test("a Building Full in its Build slot at the first look: BUILD, and the slot is taken", async () => {
    const frame = on("building-panel-full-in-slot");
    // The Clover Shrine, just put in.
    expect(await readPanel(frame, 22)).toEqual({
      level: 212,
      button: "build",
    });
    expect((await readBuildSlots(frame))[0]).toEqual({
      trimmed: true,
      taken: true,
    });
  });

  test("the daily gift bar does not show through the screen, and the Build slots still read", async () => {
    const frame = on("building-over-gift-bar");
    expect(await readGiftBar(frame)).toBe(false);
    expect(await readBuildSlots(frame)).toEqual(
      Array.from({ length: 8 }, (_, slot) => ({
        trimmed: slot < 6,
        taken: slot < 6,
      }))
    );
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

  const EVERY_SLOT = Array.from({ length: 120 }, (_, slot) => slot);
  /** All of them, but only what is not open. */
  const notOpen = async (frame: string) =>
    Object.fromEntries(
      (await readCogSlots(on(frame), EVERY_SLOT)).flatMap((state, slot) =>
        state === "open" ? [] : [[slot, state]]
      )
    );
  const ON_THE_FRAMES = {
    // An Excogia beside each is drawn over them.
    61: null,
    65: null,
    115: "flag",
    116: "flag",
    117: "flag",
    118: "flag",
    119: "locked",
  } as const;

  test("every Cog slot: open under a Cog, locked, or with a Flag", async () => {
    expect(await notOpen("cogs-page-1")).toEqual(ON_THE_FRAMES);
    expect(await notOpen("cogs-flags-on")).toEqual(ON_THE_FRAMES);
    expect(await notOpen("cogs-locked")).toEqual({
      ...ON_THE_FRAMES,
      118: "locked",
    });
    expect(await notOpen("made-cogs-locked")).toEqual({
      ...ON_THE_FRAMES,
      0: "locked",
      2: "flag",
      3: "flag",
      12: "locked",
      96: "locked",
      97: "flag",
      98: "flag",
    });
    expect(
      new Set(await readCogSlots(on("buildings-bars-on"), EVERY_SLOT))
    ).toEqual(new Set([null]));
  });

  test("the box over the selected Flag", async () => {
    expect(await readFlagBox(on("made-cogs-flag-box"), EVERY_SLOT)).toBe(115);
    expect(await readFlagBox(on("cogs-flag-box"), EVERY_SLOT)).toBe(119);
    expect(await readFlagBox(on("cogs-flags-on"), EVERY_SLOT)).toBe("none");
    expect(await readFlagBox(on("buildings-bars-on"), EVERY_SLOT)).toBeNull();
  });

  test.each([
    ["cogs-page-1", 4],
    ["cogs-flags-on", 4],
    ["cogs-locked", 3],
    ["buildings-bars-on", null],
  ] as const)("%s: %p Flags placed", async (frame, placed) => {
    expect(await readFlagsPlaced(on(frame))).toBe(placed);
  });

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

  test("the Spare places of a page, by their pictures", async () => {
    const count = async (frame: string) => {
      const seen = await readSpares(on(frame));
      return Object.fromEntries(
        [...new Set(seen)].map((one) => [
          one,
          seen.filter((other) => other === one).length,
        ])
      );
    };
    expect(await count("cogs-page-1")).toEqual({ jewel: 13, cog: 2 });
    expect(await count("cogs-left-page-6")).toEqual({
      small: 8,
      jewel: 6,
      cog: 1,
    });
    expect(await readSpares(on("cogs-left-page-7"))).toEqual([
      ...Array.from({ length: 4 }, () => "jewel" as const),
      ...(["cog", "cog", "small", "small"] as const),
      ...Array.from({ length: 7 }, () => "empty" as const),
    ]);
    expect(await count("cogs-page-8")).toEqual({ empty: 9, small: 6 });
    // An Ulti Cog with an arrow to the left.
    expect(await count("cogs-shelf-new-cog")).toEqual({
      cog: 1,
      empty: 8,
      small: 6,
    });
  });

  test("the three totals", async () => {
    const texts = {
      buildRate: printedNumber("1.04QQ")!,
      playerExp: printedNumber("1.12M")!,
      flaggyRate: printedNumber("15.9Q")!,
    };
    for (const frame of ["cogs-page-1", "cogs-shelf-open", "cogs-flags-on"]) {
      expect(await readTotals(on(frame))).toEqual(texts);
    }
    expect(await readTotals(on("buildings-bars-on"))).toBeNull();
  });

  test("how many Cogs wait at each maker", async () => {
    const waiting = async (frame: string) => {
      const counts = [];
      for (let maker = 0; maker < 4; maker++) {
        counts.push(await readWaiting(on(frame), maker));
      }
      return counts;
    };
    expect(await waiting("cogs-shelf-open")).toEqual([55, 34, 26, 18]);
    expect(await waiting("cogs-shelf-none")).toEqual([55, 34, 26, 0]);
    expect(await waiting("cogs-shelf-new-cog")).toEqual([55, 34, 26, 12]);
    expect(await waiting("made-cogs-shelf-counts")).toEqual([90, 7, 100, 0]);
    // The shelf is shut.
    expect(await waiting("cogs-page-1")).toEqual([null, null, null, null]);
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

  test.each([
    ["building-panel-short-of-salts", 9, 88],
    ["building-panel-upgrade", 11, 214],
    // No level waits for its salts there.
    ["building-panel-stop", 16, null],
  ] as const)(
    "%s: Building %d asks for %p salts",
    async (frame, building, price) => {
      expect(await readPrice(on(frame), building)).toBe(price);
    }
  );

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
