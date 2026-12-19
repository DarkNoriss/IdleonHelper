import { describe, expect, test } from "bun:test";
import type { Classification, Rect } from "../../../game/game";
import { createFakeGame } from "../../_shared/testing/fake-game";
import {
  GRID_SLOT,
  GRID_SLOT_RED,
  GRID_SLOT_YELLOW,
  SUSHI_HSV_LOWER,
  SUSHI_HSV_UPPER,
  SUSHI_TEMPLATES,
  SUSHI_TIERS_OFF,
  SUSHI_TIERS_ON,
} from "./sushi-station-constants";
import {
  calibrateAvailableCells,
  ensureTiersVisible,
  readSushiCells,
} from "./sushi-station-game";

const quiet = () => {};

describe("ensureTiersVisible", () => {
  test("tiers already on: one named look, no input", async () => {
    const fake = createFakeGame((t) =>
      t.image === SUSHI_TIERS_ON ? [{ x: 1, y: 1 }] : []
    );

    expect(await ensureTiersVisible(fake.game, quiet)).toBe(true);
    expect(fake.calls).toEqual([
      {
        op: "look",
        targets: {
          tiersOn: { image: SUSHI_TIERS_ON },
          tiersOff: { image: SUSHI_TIERS_OFF },
        },
        options: undefined,
      },
    ]);
  });

  test("tiers off: clicks the toggle, then confirms tiers on", async () => {
    let clicked = false;
    const fake = createFakeGame((t) => {
      if (t.image === SUSHI_TIERS_OFF) {
        return clicked ? [] : [{ x: 300, y: 40 }];
      }
      return clicked ? [{ x: 300, y: 40 }] : [];
    });
    const click = fake.game.click;
    fake.game.click = async (point, options) => {
      clicked = true;
      return click(point, options);
    };

    expect(await ensureTiersVisible(fake.game, quiet)).toBe(true);
    expect(fake.ops()).toEqual(["look", "click", "look"]);
    expect(fake.calls[1]).toEqual({
      op: "click",
      point: { x: 300, y: 40 },
      options: undefined,
    });
  });

  test("tiers off and the toggle does not take: false", async () => {
    const fake = createFakeGame((t) =>
      t.image === SUSHI_TIERS_OFF ? [{ x: 300, y: 40 }] : []
    );

    expect(await ensureTiersVisible(fake.game, quiet)).toBe(false);
    expect(fake.ops()).toEqual(["look", "click", "look"]);
  });
});

const REGIONS: Rect[] = [
  { x: 0, y: 0, width: 41, height: 41 },
  { x: 47, y: 0, width: 41, height: 41 },
];

const read = (match: string | null): Classification => ({
  image: match,
  score: 1,
  nonZeroPixels: match === null ? 0 : 500,
});

describe("readSushiCells", () => {
  test("classifies each region against the tier templates through the sushi colour filter", async () => {
    const fake = createFakeGame();

    const cells = await readSushiCells(fake.game, REGIONS);

    expect(cells).toHaveLength(2);
    expect(fake.calls).toEqual([
      {
        op: "classify",
        request: {
          regions: REGIONS,
          templates: SUSHI_TEMPLATES,
          matcher: {
            kind: "hsv",
            lower: { h: 0, s: 0, v: 120 },
            upper: { h: 180, s: 255, v: 255 },
          },
        },
      },
    ]);
    expect(SUSHI_HSV_LOWER).toEqual({ h: 0, s: 0, v: 120 });
    expect(SUSHI_HSV_UPPER).toEqual({ h: 180, s: 255, v: 255 });
  });
});

describe("calibrateAvailableCells", () => {
  test("a cell is available when any slot colour is seen on it or a sushi sits on it", async () => {
    // Grid origin (49, 85), 47 px steps, 15 columns.
    const fake = createFakeGame((t) => {
      if (t.image === GRID_SLOT) {
        return [{ x: 49, y: 85 }];
      }
      if (t.image === GRID_SLOT_RED) {
        return [{ x: 96, y: 85 }];
      }
      if (t.image === GRID_SLOT_YELLOW) {
        return [
          { x: 49, y: 132 },
          { x: 2000, y: 2000 },
        ];
      }
      return [];
    });
    fake.game.classify = async (request) =>
      request.regions.map((_, i) => read(i === 3 ? "sushi_t4" : null));
    const regions = Array.from({ length: 20 }, () => REGIONS[0]!);

    const calibration = await calibrateAvailableCells(fake.game, regions);

    expect([...calibration.availableCells].sort((a, b) => a - b)).toEqual([
      0, 1, 3, 15,
    ]);
    expect(calibration.counts).toEqual({
      normal: 1,
      red: 1,
      yellow: 2,
      occupied: 1,
    });
  });

  test("looks for the three slot colours on one Frame before reading the cells", async () => {
    const fake = createFakeGame();

    await calibrateAvailableCells(fake.game, REGIONS);

    expect(fake.calls[0]).toEqual({
      op: "look",
      targets: {
        normal: { image: GRID_SLOT },
        red: { image: GRID_SLOT_RED },
        yellow: { image: GRID_SLOT_YELLOW },
      },
      options: undefined,
    });
    expect(fake.ops()).toEqual(["look", "classify"]);
  });
});
