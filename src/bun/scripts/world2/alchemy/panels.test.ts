// The other panels of the Alchemy screen, Pay 2 Win and the characters read on
// made-up Frames (#698), put together from the game's own pictures and fonts
// with made-up numbers. No amount of an account is on them; the whole Frames
// are read by `scripts/check-alchemy-frames.ts`, on the machine only. They
// need the built backend (`bun run build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { isWithoutPanel, type Price } from "./alchemy-screen";
import { readCharacterList } from "./character-list";
import {
  readBargainTag,
  readBoostProgress,
  readCauldronBars,
  readCauldronPanel,
  readLiquidHeld,
  readLiquidPanel,
  readShelf,
  readVialPanel,
} from "./panels";
import {
  type PayToWinPart,
  readOpenSigil,
  readPayToWinButton,
  readPayToWinLevel,
  readPayToWinPicks,
  readPayToWinPrice,
} from "./pay-to-win-screen";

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

describe.skipIf(!hasBackend())("the panels of Alchemy", () => {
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

  test("tells the cauldron, its side, the picked Boost and BREW", async () => {
    expect(await readCauldronPanel(on("cauldron-power"))).toEqual({
      cauldron: 0,
      side: "bubble",
      boost: null,
      levels: null,
      brew: "payable",
    });
    expect(await readCauldronPanel(on("cauldron-quicc"))).toEqual({
      cauldron: 1,
      side: "boost",
      boost: "speed",
      levels: { speed: 12, luck: 34, cost: 5, extra: 167 },
      brew: "payable",
    });
    expect(await readCauldronPanel(on("cauldron-high-iq"))).toEqual({
      cauldron: 2,
      side: "boost",
      boost: "none",
      levels: { speed: 98, luck: 76, cost: 0, extra: 54 },
      brew: "short",
    });
    expect(await readCauldronPanel(on("cauldron-kazam"))).toEqual({
      cauldron: 3,
      side: "boost",
      boost: "extra",
      levels: { speed: 1, luck: 20, cost: 103, extra: 89 },
      brew: "short",
    });
  });

  test("cannot tell what is covered on a cauldron's panel", async () => {
    expect(await readCauldronPanel(on("panels-covered"))).toEqual({
      cauldron: 1,
      side: "boost",
      boost: null,
      levels: { speed: null, luck: 34, cost: 5, extra: null },
      brew: null,
    });
  });

  test("tells the liquid, its levels, what is picked and DECANT", async () => {
    expect(await readLiquidPanel(on("liquid-1"))).toEqual({
      liquid: 0,
      picked: "none",
      cap: 123,
      rate: 4567,
      decant: "short",
    });
    expect(await readLiquidPanel(on("liquid-2"))).toEqual({
      liquid: 1,
      picked: "cap",
      cap: 8,
      rate: 90,
      decant: "payable",
    });
    expect(await readLiquidPanel(on("liquid-3"))).toEqual({
      liquid: 2,
      picked: "rate",
      cap: 1000,
      rate: 0,
      decant: "payable",
    });
    expect(await readLiquidPanel(on("liquid-4"))).toEqual({
      liquid: 3,
      picked: "cap",
      cap: 65,
      rate: 21,
      decant: "payable",
    });
  });

  test("reads what is held of a liquid on its shining bar", async () => {
    // The bar ends behind the first text; "B" and "6" differ in a row only.
    expect(await readLiquidHeld(on("held-1"), 0)).toEqual({
      have: "56.7",
      cap: "1.26K",
    });
    expect(await readLiquidHeld(on("held-2"), 1)).toEqual({
      have: "3.46B",
      cap: "9.06B",
    });
    expect(await readLiquidHeld(on("held-3"), 2)).toEqual({
      have: "8.05T",
      cap: "16.4Q",
    });
    expect(await readLiquidHeld(on("held-4"), 3)).toEqual({
      have: "234",
      cap: "7.89M",
    });
    expect(await readLiquidHeld(on("held-e"), 2)).toEqual({
      have: "6.21e18",
      cap: "3.47e19",
    });
    expect(await readLiquidHeld(on("held-covered"), 1)).toBeNull();
    // No bar shows at all.
    expect(await readLiquidHeld(on("liquid-1"), 0)).toBeNull();
  });

  test("reads the bars that wait and the size of one", async () => {
    // The digits stand on a plate that is as bright as they are.
    for (const [frame, cauldron, read] of [
      ["bars-power", 0, { bars: 106, bar: "45.6M" }],
      ["bars-quicc", 1, { bars: 22, bar: "45M" }],
      ["bars-high-iq", 2, { bars: 3895, bar: "9.25" }],
      ["bars-kazam", 3, { bars: 74, bar: "75" }],
      ["bars-none", 0, { bars: 0, bar: "2.36" }],
      // No bar shows at all.
      ["cauldron-power", 0, null],
    ] as const) {
      expect(await readCauldronBars(on(frame), cauldron)).toEqual(read);
    }
  });

  test("reads what is stored in each Boost", async () => {
    const stored = (frame: string, cauldron: number) =>
      Promise.all(
        (["speed", "luck", "cost", "extra"] as const).map((boost) =>
          readBoostProgress(on(frame), cauldron, boost)
        )
      );
    expect(await stored("bars-power", 0)).toEqual([
      { have: "1.26K", cap: "3.4K" },
      { have: "968", cap: "6.6B" },
      // At the highest level nothing stands there.
      null,
      { have: "7.05M", cap: "88.6M" },
    ]);
    expect(await stored("bars-quicc", 1)).toEqual([
      { have: "3", cap: "66" },
      { have: "45.8K", cap: "60K" },
      { have: "12", cap: "70" },
      { have: "1.99T", cap: "2.4T" },
    ]);
  });

  test("finds a Vial's panel wherever it stands and tells whose it is", async () => {
    expect(await readVialPanel(on("vial-1"))).toEqual({
      vial: 0,
      corner: { x: 126, y: 148 },
      level: 4,
      prices: [enough("56.7K", "50K"), tooFew("3", "12")],
      upgrade: "short",
    });
    expect(await readVialPanel(on("vial-2"))).toEqual({
      vial: 49,
      corner: { x: 403, y: 251 },
      level: 12,
      prices: [enough("2.34B", "1B"), enough("789", "36")],
      upgrade: "payable",
    });
    expect(await readVialPanel(on("vial-3"))).toEqual({
      vial: 86,
      corner: { x: 37, y: 199 },
      level: 13,
      prices: ["max level", "max level"],
      upgrade: "short",
    });
  });

  test("tells the shelf also when a panel covers one arrow", async () => {
    expect(await readShelf(on("shop-1"))).toBe(1);
    expect(await readShelf(on("shop-tag"))).toBe(2);
    expect(await readShelf(on("liquid-2"))).toBeNull();
  });

  test("reads the Bargain Tag's panel", async () => {
    expect(await readBargainTag(on("shop-tag"))).toEqual({
      percentOff: 57.8,
      prices: [enough("12.3K", "3"), enough("640", "3")],
      purchase: "payable",
    });
    expect(await readBargainTag(on("shop-tag-short"))).toEqual({
      percentOff: 90,
      prices: [enough("456", "5"), tooFew("2", "5")],
      purchase: "short",
    });
    expect(await readBargainTag(on("shop-tag-no-room"))).toEqual({
      percentOff: 25,
      prices: [enough("17", "1"), enough("98", "1")],
      purchase: "no room",
    });
  });

  test("shows no panel when another one is open, or none", async () => {
    for (const frame of ["power-1", "closed", "tab-liquid", "p2w-1"]) {
      const game = on(frame);
      expect([
        await readCauldronPanel(game),
        await readLiquidPanel(game),
        await readVialPanel(game),
        await readBargainTag(game),
        await readShelf(game),
      ]).toEqual([null, null, null, null, null]);
    }
  });

  // The made Frames without a panel are black where these points are, so they
  // prove only that nothing else is taken for one. That the real ground shows no
  // such grey is checked on whole Frames by `scripts/check-alchemy-frames.ts`.
  test("tells that no panel is open from one whose title is covered", async () => {
    for (const frame of ["cauldron-title-covered", "liquid-title-covered"]) {
      const game = on(frame);
      expect([
        frame,
        await readCauldronPanel(game),
        await readLiquidPanel(game),
      ]).toEqual([frame, null, null]);
    }
    for (const frame of ["closed", "tab-liquid", "shop-1"]) {
      expect([frame, await isWithoutPanel(on(frame))]).toEqual([frame, true]);
    }
    for (const frame of [
      "cauldron-power",
      "cauldron-quicc",
      "cauldron-high-iq",
      "cauldron-kazam",
      "liquid-1",
      "liquid-2",
      "liquid-3",
      "liquid-4",
      "cauldron-title-covered",
      "liquid-title-covered",
      "panels-covered",
      "covered",
      "power-1",
      "shop-tag",
    ]) {
      expect([frame, await isWithoutPanel(on(frame))]).toEqual([frame, false]);
    }
  });

  const pricesOn = async (frame: string) => {
    const game = on(frame);
    const read = async (part: PayToWinPart) => [
      await readPayToWinPrice(game, part),
      await readPayToWinButton(game, part),
    ];
    return {
      cauldron: await read("cauldron"),
      liquid: await read("liquid"),
      vials: await read("vials"),
      player: await read("player"),
    };
  };

  test("tells what is picked on Pay 2 Win and its price", async () => {
    expect(await readPayToWinPicks(on("p2w-1"))).toEqual({
      cauldron: { cauldron: 2, upgrade: "newBubble" },
      liquid: { liquid: 1, upgrade: "regen" },
      vials: "rng",
      player: "speed",
    });
    expect(await pricesOn("p2w-1")).toEqual({
      cauldron: [{ highest: 7, counts: [1, 23, 40, 5, 99] }, "payable"],
      liquid: [{ highest: 2, counts: [61, 8, 70] }, "short"],
      vials: [{ highest: 19, counts: [11, 32] }, "payable"],
      player: [{ highest: 18, counts: [4, 50, 1, 76] }, "short"],
    });
    expect(await readPayToWinPicks(on("p2w-2"))).toEqual({
      cauldron: { cauldron: 3, upgrade: "boostReq" },
      liquid: { liquid: 3, upgrade: "capacity" },
      vials: "attempts",
      player: "none",
    });
    expect(await pricesOn("p2w-2")).toEqual({
      cauldron: [{ highest: 0, counts: [86] }, "short"],
      liquid: [{ highest: 29, counts: [2, 17, 0, 45, 3] }, "payable"],
      vials: [{ highest: 1, counts: [9, 13] }, "short"],
      player: [null, null],
    });
    expect(await readPayToWinPicks(on("p2w-none"))).toEqual({
      cauldron: "none",
      liquid: "none",
      vials: "none",
      player: "none",
    });
  });

  test("reads the levels of Pay 2 Win", async () => {
    const game = on("p2w-1");
    expect([
      await readPayToWinLevel(game, "cauldron", "speed"),
      await readPayToWinLevel(game, "cauldron", "newBubble"),
      await readPayToWinLevel(game, "cauldron", "boostReq"),
      await readPayToWinLevel(game, "liquid", "regen"),
      await readPayToWinLevel(game, "liquid", "capacity"),
      await readPayToWinLevel(game, "vials", "attempts"),
      await readPayToWinLevel(game, "vials", "rng"),
      await readPayToWinLevel(game, "player", "speed"),
      await readPayToWinLevel(game, "player", "exp"),
    ]).toEqual([12, 34, 56, 78, 9, 15, 20, 217, 143]);
  });

  test("cannot tell a price with a digit or a coin covered", async () => {
    const { cauldron } = await readPayToWinPicks(on("p2w-covered"));
    expect(cauldron).toBeNull();
    expect(await pricesOn("p2w-covered")).toEqual({
      cauldron: [null, "payable"],
      liquid: [null, "short"],
      vials: [null, "payable"],
      player: [null, "short"],
    });
  });

  test("tells the picked Sigil by where its panel stands", async () => {
    for (const sigil of [0, 3, 5, 6, 10, 17, 23]) {
      expect(await readOpenSigil(on(`sigil-${sigil}`))).toBe(sigil);
    }
    expect(await readOpenSigil(on("p2w-none"))).toBe("none");
    expect(await readOpenSigil(on("p2w-first-sigil"))).toBe("none");
    expect(await readOpenSigil(on("p2w-lab-off"))).toBe("off");
    expect(await readOpenSigil(on("p2w-no-sigils"))).toBe("off");
    expect(await readOpenSigil(on("p2w-covered"))).toBeNull();
    expect(await readOpenSigil(on("closed"))).toBeNull();
  });

  test("reads every character's post and the page", async () => {
    expect(await readCharacterList(on("characters-1"))).toEqual({
      sigilsCharge: true,
      page: 1,
      rows: [
        { at: "sigil", sigil: 0 },
        { at: "sigil", sigil: 23 },
        { at: "cauldron", cauldron: 0 },
        { at: "cauldron", cauldron: 1 },
        { at: "cauldron", cauldron: 2 },
        { at: "cauldron", cauldron: 3 },
      ],
    });
    expect(await readCharacterList(on("characters-2"))).toEqual({
      sigilsCharge: null,
      page: 2,
      rows: [
        { at: "liquid", liquid: 0 },
        { at: "liquid", liquid: 1 },
        { at: "liquid", liquid: 2 },
        { at: "liquid", liquid: 3 },
        "none",
        "empty",
      ],
    });
  });

  test("tells by a Sigil in red that lab bonus 12 is off, and no list that is not there", async () => {
    expect(await readCharacterList(on("characters-red"))).toEqual({
      sigilsCharge: false,
      page: 3,
      rows: [
        { at: "sigil", sigil: 11 },
        "none",
        "empty",
        "empty",
        "empty",
        "empty",
      ],
    });
    expect(await readCharacterList(on("closed"))).toEqual({
      sigilsCharge: null,
      page: null,
      rows: [null, null, null, null, null, null],
    });
  });
});
