// The Alchemy screen read on made-up Frames (#697): controls cut from real
// ones, the rest black, with made-up numbers put together from the game's own
// font pictures. No amount of an account is on them; the whole Frames are read
// by `scripts/check-alchemy-frames.ts`, on the machine only. They need the
// built backend (`bun run build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { BUBBLES, bubbleAt } from "../../../../shared/alchemy/bubbles";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  isPrismatic,
  pageOf,
  panelCorner,
  type Price,
  readAlchemy,
  readFragments,
  readLevel,
  readPanelParts,
  readParticlePart,
  readPrices,
  upgradePoint,
} from "./alchemy-screen";

const enough = (have: string, need: string): Price => ({
  have,
  need,
  short: false,
});
const tooFew = (have: string, need: string): Price => ({
  have,
  need,
  short: true,
});

describe.skipIf(!hasBackend())("the Alchemy screen", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(
      backend,
      join(import.meta.dir, "frames", `made-${frame}.png`)
    );
  const readPanel = async (frame: string, flatIndex: number) => {
    const game = on(frame);
    const bubble = bubbleAt(flatIndex)!;
    return {
      level: await readLevel(game, bubble),
      prices: await readPrices(game, bubble),
      parts: await readPanelParts(game, bubble),
      fragments: await readFragments(game, bubble),
    };
  };

  test("is open when one tab is bright, with the page of each cauldron", async () => {
    expect(await readAlchemy(on("closed"))).toEqual({
      tab: "brewing",
      pages: [1, 6, 7, 3],
      open: null,
      hasPanel: false,
    });
    for (const tab of ["liquid", "vials", "payToWin"] as const) {
      expect(await readAlchemy(on(`tab-${tab}`))).toEqual({
        tab,
        pages: [null, null, null, null],
        open: null,
        hasPanel: false,
      });
    }
  });

  test.each([
    ["power-1", 0],
    ["power-2", 31],
    ["quicc-1", 37],
    ["quicc-2", 43],
    ["high-iq-2", 81],
    ["kazam-2", 118],
  ])("tells which Bubble is open: %s", async (frame, flatIndex) => {
    const { tab, open } = await readAlchemy(on(frame));
    expect(tab).toBe("brewing");
    expect(open?.flatIndex).toBe(flatIndex);
  });

  test.each([
    ["high-iq-1", 74, 2],
    ["kazam-1", 109, 3],
  ])(
    "needs the page of before when the panel hides its dot: %s",
    async (frame, flatIndex, cauldron) => {
      expect((await readAlchemy(on(frame))).open).toBeNull();
      const before = [null, null, null, null].map((_, i) =>
        i === cauldron ? 1 : null
      );
      const { open } = await readAlchemy(on(frame), before);
      expect(open?.flatIndex).toBe(flatIndex);
    }
  );

  test("cannot tell the Bubble with two panels", async () => {
    expect(await readAlchemy(on("two-panels"), [1, 1, 1, 1])).toMatchObject({
      open: null,
      hasPanel: true,
    });
  });

  test("reads a panel of each cauldron, with every digit in its font", async () => {
    expect(await readPanel("power-1", 0)).toEqual({
      level: 98_765,
      prices: [enough("1.23B", "456M"), tooFew("789K", "4.05M")],
      parts: { upgrade: "short", particle: "payable", fragments: "shown" },
      fragments: 12,
    });
    expect(await readPanel("power-2", 31)).toEqual({
      level: 43_210,
      prices: [tooFew("30", "140M"), enough("27.8K", "19")],
      parts: { upgrade: "short", particle: "none", fragments: "shown" },
      fragments: 7,
    });
    expect(await readPanel("quicc-1", 37)).toEqual({
      level: 98_765,
      prices: [enough("1.2e22", "9Q"), enough("5.67M", "803")],
      parts: { upgrade: "payable", particle: "short", fragments: "none" },
      fragments: null,
    });
    expect(await readPanel("quicc-2", 43)).toEqual({
      level: 143_210,
      prices: [enough("86.6B", "515K"), enough("391K", "2.4K")],
      parts: { upgrade: "payable", particle: "none", fragments: "shown" },
      fragments: 130,
    });
    expect(await readPanel("high-iq-1", 74)).toEqual({
      level: 98_765,
      prices: [enough("34.6M", "9.81K"), enough("201", "77")],
      parts: { upgrade: "payable", particle: "payable", fragments: "shown" },
      fragments: 104,
    });
    expect(await readPanel("high-iq-2", 81)).toEqual({
      level: 43_210,
      prices: [tooFew("0", "999"), tooFew("12", "3.45K")],
      parts: { upgrade: "short", particle: "none", fragments: "shown" },
      fragments: 0,
    });
    expect(await readPanel("kazam-1", 109)).toEqual({
      level: 98_765,
      prices: [enough("4.5T", "6.78B"), enough("30.6K", "1.9K")],
      parts: { upgrade: "payable", particle: "payable", fragments: "shown" },
      fragments: 246,
    });
    expect(await readPanel("kazam-2", 118)).toEqual({
      level: 43_210,
      prices: [enough("20QQ", "7T"), enough("999", "998")],
      parts: { upgrade: "payable", particle: "none", fragments: "shown" },
      fragments: 10,
    });
  });

  test("reads the Particle part", async () => {
    expect(await readParticlePart(on("power-1"))).toEqual({
      left: 134,
      particles: enough("2.6T", "7.89K"),
      liquid: enough("640", "123"),
    });
    expect(await readParticlePart(on("quicc-1"))).toEqual({
      left: 9,
      particles: tooFew("48", "251K"),
      liquid: tooFew("37", "1.02K"),
    });
    expect(await readParticlePart(on("high-iq-1"))).toEqual({
      left: 56,
      particles: enough("517M", "21"),
      liquid: enough("5.88K", "371"),
    });
  });

  test("cannot tell a price that runs under the button", async () => {
    expect(await readParticlePart(on("kazam-1"))).toEqual({
      left: 78,
      particles: enough("91.2B", "3.4M"),
      liquid: null,
    });
  });

  test("cannot tell a number with a digit covered, also its last", async () => {
    const { level, prices, fragments } = await readPanel("covered", 0);
    expect({ level, prices, fragments }).toEqual({
      level: null,
      prices: [null, null],
      fragments: null,
    });
    expect(await readParticlePart(on("covered"))).toEqual({
      left: null,
      particles: null,
      liquid: null,
    });
  });

  test("shows nothing of a panel when none is open", async () => {
    expect(await readPanel("closed", 0)).toEqual({
      level: null,
      prices: [null, null],
      parts: { upgrade: null, particle: "none", fragments: null },
      fragments: null,
    });
  });
});

describe("the panel of a Bubble", () => {
  test("has a place of its own on its page", () => {
    const places = BUBBLES.map((bubble) => {
      const { x, y } = panelCorner(bubble);
      return `${bubble.cauldron} ${pageOf(bubble)} ${x},${y}`;
    });
    expect(new Set(places).size).toBe(BUBBLES.length);
  });

  test("takes the click for an upgrade clear of the USE of the fragments", () => {
    // By the game's code UPGRADE is 254 to 334 from the corner and 160 to 205
    // below it, and USE 151 to 199.
    const cauldrons = new Set<string>();
    for (const bubble of BUBBLES) {
      const corner = panelCorner(bubble);
      const { x, y } = upgradePoint(bubble);
      expect(x - corner.x).toBeGreaterThanOrEqual(254);
      expect(x - corner.x).toBeLessThan(254 + 80 / 3 + 1);
      expect(y - corner.y).toBeGreaterThan(160);
      expect(y - corner.y).toBeLessThan(205);
      cauldrons.add(bubble.cauldron);
    }
    expect(cauldrons.size).toBe(4);
  });

  test("tells a prismatic Bubble by the fragments it does not show", () => {
    const usual = BUBBLES.find(({ active }) => !active)!;
    const active = BUBBLES.find((bubble) => bubble.active)!;
    expect(isPrismatic(usual, { fragments: "none" }, true)).toBe(true);
    expect(isPrismatic(usual, { fragments: "shown" }, true)).toBe(false);
    expect(isPrismatic(active, { fragments: "none" }, true)).toBe(false);
    expect(isPrismatic(usual, { fragments: "none" }, false)).toBe(false);
    expect(isPrismatic(usual, { fragments: "none" }, null)).toBeNull();
    expect(isPrismatic(usual, { fragments: null }, true)).toBeNull();
  });
});
