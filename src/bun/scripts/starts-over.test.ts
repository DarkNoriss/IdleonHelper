// Which Scripts start over after a Game restart (the table of #457). A new
// Script is in no list and must not start over until it is put in one.

import { expect, mock, test } from "bun:test";
import type { LiveCycle } from "../../shared/sushi/live-cycle";
import { getState, setState } from "../state-hub";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { allScripts } = await import("./index");

const SUSHI = "world7.sushiStation.sushi";
const CUT_OFF = { itemId: "item-1", startsOver: true };

const STARTS_OVER = [
  "general.candy.run",
  "general.cardPresets.apply",
  "general.cardPresets.select",
  "general.closeAndCloudsave",
  "general.cloudsave.run",
  "general.storeItems.run",
  "world2.alchemy.alchemy",
  "world2.alchemyUpgrade.run",
  "world3.construction.construction",
  "world3.trapping.collectTraps",
];

const byId = (id: string) => allScripts.find((s) => s.id === id)!;

test("the Scripts that start over are those of the table, whatever their args", () => {
  const byArgs = [
    SUSHI,
    "world7.research.research",
    "world7.minehead.minehead",
  ];
  expect(
    allScripts
      .filter((s) => !byArgs.includes(s.id) && s.startsOver?.([]))
      .map((s) => s.id)
      .sort()
  ).toEqual(STARTS_OVER);
});

test.each([
  ["auto", true],
  ["merge", true],
  ["wind", true],
  ["park", true],
  ["upgrade", false],
  ["home", true],
  ["last", true],
  ["no such mode", false],
])("the Sushi Station's %s mode: %p", (mode, over) => {
  expect(byId(SUSHI).startsOver?.([mode])).toBe(over);
});

test.each(["auto", "observations", "lenses", "shapes", "buy"])(
  "Research's %s mode starts over",
  (mode) => {
    expect(byId("world7.research.research").startsOver?.([mode])).toBe(true);
  }
);

test.each(["auto", "finish", "play", "buy"])(
  "Minehead's %s mode starts over",
  (mode) => {
    expect(byId("world7.minehead.minehead").startsOver?.([mode])).toBe(true);
  }
);

test("only Place Traps adds a sentence to its notice", () => {
  expect(
    allScripts
      .filter((s) => s.cutOffNote !== undefined)
      .map((s) => [s.id, s.cutOffNote])
  ).toEqual([
    ["world3.trapping.placeTraps", "Some characters may have no trap now."],
  ]);
});

test("a cut-off Auto Run clears the Live Cycle; another mode leaves it", () => {
  const live = { sessionId: "item-1" } as LiveCycle;
  setState("sushiAuto", live);
  byId(SUSHI).onCutOff?.(["merge"], CUT_OFF);
  expect(getState("sushiAuto")).toBe(live);
  byId(SUSHI).onCutOff?.(["auto"], CUT_OFF);
  expect(getState("sushiAuto")).toBeNull();
});

test("so does one that was asked to stop at home, but no other item's last Run", () => {
  const live = { sessionId: "item-1" } as LiveCycle;
  setState("sushiAuto", live);
  byId(SUSHI).onCutOff?.(["last"], { ...CUT_OFF, itemId: "item-2" });
  expect(getState("sushiAuto")).toBe(live);
  byId(SUSHI).onCutOff?.(["last"], CUT_OFF);
  expect(getState("sushiAuto")).toBeNull();
});
