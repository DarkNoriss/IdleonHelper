// The Upgrades tab on Frames of #539, scrolled to four places, and on two
// composed of the game's own pictures. They need the published backend and are
// skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { UPGRADES } from "@/shared/minehead/tables";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import {
  LAST_FIRST,
  readButtons,
  readFirst,
  readHeader,
  readRow,
  scrollPoint,
  upgradeNamed,
} from "./upgrades-tab";

const NOTHING = {
  upgrade: null,
  level: null,
  cap: null,
  have: null,
  cost: null,
  button: null,
};

/** The rows as upgrade, level, cap, cost and button, from the Frames. */
const ROWS: Record<string, [number, number, number | null, number, string][]> =
  {
    "tab-upgrades": [
      [0, 96, null, 23_600, "lit"],
      [1, 6, 17, 140_000, "lit"],
      [2, 5, 16, 83_100, "lit"],
      [3, 56, null, 11_300, "lit"],
      [4, 66, null, 10_200, "lit"],
      [5, 75, null, 18_100, "lit"],
    ],
    "tab-upgrades-row-6": [
      [6, 2, 7, 2_140_000, "lit"],
      [7, 51, null, 10_400, "lit"],
      [8, 2, 16, 12_000, "lit"],
      [9, 13, null, 12_900, "lit"],
      [10, 1, 2, 1.26e12, "dull"],
      [11, 5, null, 13_700, "lit"],
    ],
    "tab-upgrades-row-12": [
      [12, 0, 10, 10_700, "lit"],
      [13, 0, null, 30_600, "lit"],
      [14, 0, 250, 87_500, "lit"],
      [15, 0, 100, 249_000, "lit"],
      [16, 0, 20, 704_000, "lit"],
      [17, 0, 10, 1_990_000, "lit"],
    ],
    "tab-upgrades-row-18": [
      [18, 0, null, 5_570_000, "lit"],
      [19, 0, 1, 15_600_000, "dull"],
      [20, 0, 8, 43_400_000, "dull"],
    ],
  };

describe.skipIf(!hasBackend())("the Upgrades tab on Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, "frames", `${frame}.png`));

  test.each(Object.entries(ROWS))(
    "%s: every row reads",
    async (frame, rows) => {
      const game = on(frame);
      for (const [row, [upgrade, level, cap, cost, button]] of rows.entries()) {
        const seen = await readRow(game, row);
        expect(seen).toMatchObject({ upgrade, level, cap, button });
        expect(seen.cost?.value).toBeCloseTo(cost, -2);
        expect(seen.have).toEqual({ value: 6_250_000, step: 10_000 });
      }
      expect(await readFirst(game)).toBe(rows[0]![0]);
      expect(await readHeader(game)).toEqual({
        baseDamage: 5870,
        currencyPerHour: 11_541,
      });
    }
  );

  test("a row that Research has not opened shows nothing", async () => {
    const game = on("tab-upgrades-row-18");
    for (const row of [3, 4, 5]) {
      expect(await readRow(game, row)).toEqual(NOTHING);
    }
  });

  test("an upgrade at its last level is maxed and has no cost", async () => {
    expect(await readRow(on("composed-upgrade-maxed"), 4)).toEqual({
      ...NOTHING,
      upgrade: 10,
      level: "max",
      button: "dull",
    });
  });

  test("with the Minehead Doubler switch on every button says so", async () => {
    expect(await readButtons(on("composed-upgrades-switch-on"))).toEqual(
      Array.from({ length: 6 }, () => "switch")
    );
  });

  test("the other tabs and a game show no header, row or button", async () => {
    for (const frame of ["tab-opponent", "tab-bonuses", "game-new-turn"]) {
      const game = on(frame);
      expect(await readHeader(game)).toBeNull();
      expect(await readFirst(game)).toBeNull();
      expect((await readButtons(game)).every((one) => one === null)).toBe(true);
    }
  });
});

test("every upgrade is known by its name as the font gives it back", () => {
  UPGRADES.forEach(({ name }, i) => {
    expect(upgradeNamed(name.replaceAll(" ", "").replaceAll("j", "i"))).toBe(i);
  });
  expect(upgradeNamed("Numbas?Currentmaxisan8?")).toBe(1);
  expect(upgradeNamed("BaseDamage")).toBeNull();
  expect(upgradeNamed("")).toBeNull();
});

test("the bar is clicked on its way, by the upgrade that comes first", () => {
  // Tried live (#539)
  expect(scrollPoint(0)).toEqual({ x: 729, y: 164 });
  expect(scrollPoint(LAST_FIRST).y).toBe(464);
});
