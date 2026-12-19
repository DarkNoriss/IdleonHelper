import { describe, expect, test } from "bun:test";
import type { SlotRead } from "../../../game/game";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { boardRequest } from "./board-reader";
import { SUSHI_TIERS_OFF, SUSHI_TIERS_ON } from "./sushi-station-constants";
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

/** A read: a Tier label, an empty owned Slot, or the panel of a locked position. */
const slot = (kind: "tier" | "empty" | "locked", value?: number): SlotRead => ({
  value: kind === "tier" ? value! : null,
  best: 0,
  nextBest: 9,
  nearest: (value ?? 0) % 10,
  hsv: kind === "locked" ? { h: 64, s: 84, v: 70 } : { h: 65, s: 99, v: 49 },
  bright: kind === "tier" ? 500 : 0,
});

describe("readSushiCells", () => {
  test("reads the whole Board from its Tier labels in one readSlots", async () => {
    const fake = createFakeGame(undefined, (request) => ({
      slots: request.positions.map((_, i) =>
        i === 0 ? slot("tier", 12) : i === 1 ? slot("empty") : slot("locked")
      ),
      timedOut: false,
    }));

    const cells = await readSushiCells(fake.game);

    expect(fake.calls).toEqual([
      { op: "readSlots", request: boardRequest(), options: undefined },
    ]);
    expect(cells.slice(0, 3)).toEqual([
      { kind: "tier", tier: 12 },
      { kind: "empty" },
      { kind: "locked" },
    ]);
    expect(cells).toHaveLength(120);
  });
});

describe("calibrateAvailableCells", () => {
  test("every position that is not locked is an available cell", async () => {
    const owned = new Set([0, 1, 3, 15]);
    const fake = createFakeGame(undefined, (request) => ({
      slots: request.positions.map((_, i) =>
        i === 3
          ? slot("tier", 4)
          : owned.has(i)
            ? slot("empty")
            : slot("locked")
      ),
      timedOut: false,
    }));

    const calibration = await calibrateAvailableCells(fake.game);

    expect([...calibration.availableCells].sort((a, b) => a - b)).toEqual([
      0, 1, 3, 15,
    ]);
    expect(calibration.counts).toEqual({ slots: 4, occupied: 1 });
    expect(fake.ops()).toEqual(["readSlots"]);
  });
});
