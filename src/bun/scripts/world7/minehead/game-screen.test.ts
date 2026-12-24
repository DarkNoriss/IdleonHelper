// The reads of a Minehead game on Frames of the games played for #539, black
// but for the panel, the lives and the HP, so no name is in them. The Frames
// named `composed-*` are put together from the game's own pictures of tiles and
// letters, or have something laid over a number, for what no game showed. All need the
// published backend (`bun run build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type GameKit, hit } from "@/shared/minehead/game";
import type { Game, ReadSlotsRequest, SlotRead } from "../../../game/game";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  type GameSetup,
  isGameStanding,
  readCounters,
  readGrid,
  readHit,
  readHp,
  TILE_KINDS,
  type TileRead,
} from "./game-screen";
import { gameOnScreen } from "./game-state";

/** The account of #539 after its buys, with what counts on the screen. */
const KIT: GameKit = {
  tiles: 28,
  depthCharges: 4,
  lives: 5,
  blocks: 1,
  goldenTiles: 4,
  buttonUses: 1,
  squareSaves: 0,
  overtimeBlock: false,
  numbers: { odds: 1, from: 0.48, more: 0.2, highest: 7 },
  hasMinusOne: true,
  multipliers: { odds: 0.05, from: 0, more: 0.2, highest: 1 },
  additives: null,
  jackpotOdds: 0,
  jackpotShare: 0,
  jackpotTiles: 3,
  blueCrownOdds: 0.067,
  crownMultiplier: 1.51,
  combo: 0.26,
  lastLifeMultiplier: 1.18,
};
const SETUP: GameSetup = { grid: { columns: 7, rows: 4 }, kit: KIT };
/** From the Upgrades tab after the buys: 9,522, rounded. */
const BASE_DAMAGE = 9522;

/** A tile a letter: "." and "o" a plain and a Golden cover, "*" a Depth
 *  Charge, "x" the 1.2X, "^" a 6 on a Blue Crown, "?" not read. */
const drawn = (tiles: (TileRead | null)[]): string[] =>
  Array.from({ length: Math.ceil(tiles.length / 7) }, (_, row) =>
    tiles
      .slice(7 * row, 7 * row + 7)
      .map(letterOf)
      .join("")
  );

const letterOf = (tile: TileRead | null): string => {
  if (tile === null) {
    return "?";
  }
  if (tile.state === "covered") {
    return tile.golden ? "o" : ".";
  }
  if (tile.blueCrown) {
    return tile.tile === 6 ? "^" : "!";
  }
  return { 0: "*", 20: "x" }[tile.tile!] ?? String(tile.tile);
};

/** Read off the pictures by eye. */
const GAMES = [
  {
    frame: "game-19-tiles",
    tiles: [".6.76.6", "6.68*6.", ".5.87..", "66^7*86"],
    lives: 5,
    blocks: 0,
    counters: { goldenTiles: 3, uses: 0, blueCrowns: 1, crowns: 0 },
    hit: 6_221_832,
    hp: 10_975_726,
  },
  {
    frame: "game-block-used",
    tiles: ["..5....", "..5....", "..*....", "7.*..7."],
    lives: 5,
    blocks: 0,
    counters: { goldenTiles: 4, uses: null, blueCrowns: 0, crowns: 0 },
    hit: 585_046,
    hp: 2_822_824,
  },
  {
    frame: "game-button-broke",
    tiles: [".......", ".......", ".......", "..*...."],
    lives: 5,
    blocks: 1,
    counters: { goldenTiles: 4, uses: null, blueCrowns: 0, crowns: 0 },
    hit: 0,
    hp: 2_822_824,
  },
  {
    frame: "game-crowns",
    tiles: ["..^..6.", "...8...", "76..^6.", "....6.."],
    lives: 4,
    blocks: 0,
    counters: { goldenTiles: 2, uses: 0, blueCrowns: 0, crowns: 1 },
    hit: 2_258_588,
    hp: 4_657_910,
  },
  {
    frame: "game-lost",
    tiles: [".7.....", "...*.6.", "......x", ".6..x.."],
    lives: 0,
    blocks: 0,
    counters: { goldenTiles: 0, uses: 0, blueCrowns: 1, crowns: 0 },
    hit: 787_004,
    hp: 2_399_322,
  },
  {
    frame: "game-new-turn",
    tiles: [".......", "o......", ".......", ".o...o."],
    lives: 5,
    blocks: 0,
    counters: { goldenTiles: 4, uses: 0, blueCrowns: 0, crowns: 0 },
    hit: 0,
    hp: 1_211_661,
  },
  {
    frame: "game-won",
    tiles: [".......", ".......", "...7...", "......."],
    lives: 3,
    blocks: 0,
    counters: { goldenTiles: 0, uses: 0, blueCrowns: 0, crowns: 0 },
    hit: 83_986,
    hp: null,
  },
] as const;

const WORLD_7 = join(import.meta.dir, "..");
const FRAMES = join(import.meta.dir, "frames");

const BLACK: SlotRead = {
  value: null,
  best: 0,
  nextBest: 0,
  nearest: 0,
  hsv: { h: 0, s: 0, v: 0 },
  bright: 0,
};

describe.skipIf(!hasBackend())("a Minehead game on a Frame", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  const on = (frame: string) =>
    createFrameGame(backend, join(FRAMES, `${frame}.png`));

  describe.each([...GAMES])("$frame", (game) => {
    test("a game stands", async () => {
      expect(await isGameStanding(on(game.frame))).toBe(true);
    });

    test("every tile, the lives and Blocks", async () => {
      const { tiles, lives, blocks } = await readGrid(on(game.frame), SETUP);
      expect(drawn(tiles)).toEqual([...game.tiles]);
      expect({ lives, blocks }).toEqual({
        lives: game.lives,
        blocks: game.blocks,
      });
    });

    test("every number", async () => {
      const { hp, button, additive, ...counters } = await readCounters(
        on(game.frame),
        SETUP
      );
      const { uses, ...expected } = game.counters;
      expect(counters).toEqual(expected);
      expect(button).toEqual({ uses, broke: uses === null });
      expect(additive).toBe(0);
      expect(hp).toEqual(
        game.hp === null ? "none" : { value: game.hp, step: 1 }
      );
      expect(await readHit(on(game.frame))).toEqual({
        value: game.hit,
        step: 1,
      });
    });

    test("the rules module works out the Hit shown from what was read", async () => {
      const counters = await readCounters(on(game.frame), SETUP);
      const read = gameOnScreen(
        KIT,
        await readGrid(on(game.frame), SETUP),
        // After a win there is no HP, which the Hit does not need
        { ...counters, hp: { value: 1, step: 1 } },
        {
          baseDamage: BASE_DAMAGE,
          squareSaves: 0,
          knownDepthCharges: 0,
          buttonUses: 0,
          buttonPresses: 0,
          clicked: true,
        }
      );
      if ("unread" in read) {
        throw new Error(read.unread.join());
      }
      const worked = hit(KIT, read.game) * BASE_DAMAGE;
      expect(Math.abs(worked - game.hit)).toBeLessThanOrEqual(
        game.hit / BASE_DAMAGE
      );
    });
  });

  describe("tiles no game showed, on the 12 x 6 grid", () => {
    const wide = {
      grid: { columns: 12, rows: 6 },
      kit: { ...KIT, tiles: 72, lives: 0 },
    };

    test.each([
      ["composed-tiles", false],
      ["composed-tiles-crown", true],
    ])("%s: every kind reads as itself", async (frame, blueCrown) => {
      const kinds = blueCrown ? TILE_KINDS.slice(1) : TILE_KINDS;
      expect(TILE_KINDS).toHaveLength(41);
      const { tiles } = await readGrid(on(frame), wide);
      expect(tiles.slice(0, kinds.length)).toEqual(
        kinds.map((tile) => ({ state: "revealed", tile, blueCrown }))
      );
      expect(tiles.slice(kinds.length)).toEqual(
        Array.from({ length: 72 - kinds.length }, (_, i) => ({
          state: "covered",
          golden: i % 2 === 1,
        }))
      );
    });

    // Tile i is kind i under a cover on its way off, moved and faded as far as
    // the game's own animation takes it, from just gone to nearly away.
    test("a half open tile is its own kind or cannot be told", async () => {
      const { tiles } = await readGrid(on("composed-tiles-half-open"), wide);
      const wrong = tiles
        .slice(0, 41)
        .flatMap((read, i) =>
          read === null ||
          (read.state === "revealed" && read.tile === TILE_KINDS[i])
            ? []
            : [{ kind: TILE_KINDS[i], read }]
        );
      expect(wrong).toEqual([]);
      expect(
        tiles.slice(0, 41).filter((read) => read === null).length
      ).toBeGreaterThan(20);
      // Then covered tiles with a neighbour's cover over them
      expect(tiles.slice(48)).toEqual(Array.from({ length: 24 }, () => null));
    });
  });

  // Drawn with the game's own font pictures where its code puts them, the
  // letters of the Hit at all their heights
  test.each([
    [
      "composed-numbers-1",
      { hp: 234e6, hit: 1.05e9, uses: 12, additive: 1360, crowns: 3 },
    ],
    [
      "composed-numbers-2",
      { hp: 6.78e12, hit: 90.2e3, uses: 3, additive: 90, crowns: 2 },
    ],
    [
      "composed-numbers-3",
      { hp: 49.5e18, hit: 1.23e24, uses: 2, additive: 27_480, crowns: 4 },
    ],
  ])("%s: numbers no game showed", async (frame, expected) => {
    const additives = { odds: 0.07, from: 0, more: 0.14, highest: 10 };
    const setup = { ...SETUP, kit: { ...KIT, additives } };
    const read = await readCounters(on(frame), setup);
    const { hp } = read;
    if (hp === null || hp === "none") {
      throw new Error(`the HP reads as ${hp}`);
    }
    expect(hp.value / expected.hp).toBeCloseTo(1, 9);
    expect((await readHit(on(frame)))!.value / expected.hit).toBeCloseTo(1, 9);
    expect(read).toMatchObject({
      button: { uses: expected.uses, broke: false },
      additive: expected.additive,
      blueCrowns: 2,
      crowns: expected.crowns,
    });
  });

  describe("what cannot be read is not guessed", () => {
    test("numbers with their first digit covered", async () => {
      const game = on("composed-first-digits-covered");
      expect(await readHit(game)).toBeNull();
      expect(await readHp(game)).toBeNull();
    });

    test("numbers, lives and Golden Tiles with a part covered", async () => {
      const game = on("composed-parts-covered");
      expect(await readHit(game)).toBeNull();
      expect(await readHp(game)).toBeNull();
      expect(await readGrid(game, SETUP)).toMatchObject({
        lives: null,
        blocks: null,
      });
      expect(await readCounters(game, SETUP)).toMatchObject({
        goldenTiles: null,
        button: null,
        blueCrowns: null,
        crowns: null,
      });
    });

    test("more icons expected than there are", async () => {
      const more = { ...SETUP, kit: { ...KIT, lives: 6, goldenTiles: 5 } };
      const game = on("game-crowns");
      expect((await readGrid(game, more)).lives).toBeNull();
      expect((await readCounters(game, more)).goldenTiles).toBeNull();
    });

    test("a crown multiplier that this kit cannot give", async () => {
      const other = { ...SETUP, kit: { ...KIT, crownMultiplier: 1.6 } };
      expect((await readCounters(on("game-crowns"), other)).crowns).toBeNull();
    });

    test("a message from Lava over ATTACK: neither a game nor none", async () => {
      const game = on("composed-lava-message");
      expect(await isGameStanding(game)).toBeNull();
      expect(await readHit(game)).toBeNull();
    });
  });

  describe("no game stands", () => {
    /** Where a cut Frame lies in the window. */
    const CUT: Record<string, { x: number; y: number }> = {
      "752x420": { x: 0, y: 40 },
      "400x82": { x: 0, y: 430 },
    };

    /** A cut Frame, black where it has nothing. */
    const inWindow = (path: string): Pick<Game, "readSlots"> => {
      const png = readFileSync(path);
      const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      const cut = CUT[`${width}x${height}`] ?? { x: 0, y: 0 };
      const game = createFrameGame(backend, path);
      return {
        readSlots: async (request: ReadSlotsRequest) => {
          const positions = request.positions.map(({ x, y }) => ({
            x: x - cut.x,
            y: y - cut.y,
          }));
          const inside = positions.map(
            ({ x, y }) => x >= 0 && y >= 0 && x < width && y < height
          );
          const read = await game.readSlots({
            ...request,
            positions: positions.map((p, i) =>
              inside[i] ? p : { x: 0, y: 0 }
            ),
          });
          return {
            ...read,
            slots: read.slots.map((slot, i) => (inside[i] ? slot : BLACK)),
          };
        },
      };
    };

    const others = [
      ...["research", "sushi-station"].flatMap((feature) => {
        const dir = join(WORLD_7, feature, "frames");
        return readdirSync(dir).map((name) => join(dir, name));
      }),
      ...["opponent", "opponent-no-tries", "upgrades", "bonuses"].map((tab) =>
        join(FRAMES, `tab-${tab}.png`)
      ),
    ];

    test("on any Frame of Research, the Sushi Station, the town and the Minehead tabs", async () => {
      expect(others.length).toBeGreaterThan(60);
      const stands: { path: string; got: boolean | null }[] = [];
      for (const path of others) {
        const got = await isGameStanding(inWindow(path));
        if (got !== false) {
          stands.push({ path, got });
        }
      }
      expect(stands).toEqual([]);
    });
  });
});
