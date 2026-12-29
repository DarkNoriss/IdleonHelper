// Which Scripts start over after a Game restart (the table of #457). A new
// Script is in no list and must not start over until it is put in one.

import { expect, mock, test } from "bun:test";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { allScripts } = await import("./index");

const STARTS_OVER = [
  "general.candy.run",
  "general.cardPresets.apply",
  "general.cardPresets.select",
  "general.closeAndCloudsave",
  "general.cloudsave.run",
  "general.storeItems.run",
  "world2.alchemy.alchemy",
  "world3.construction.construction",
  "world3.trapping.collectTraps",
  "world7.sushiStation.cook",
  "world7.sushiStation.organize",
  "world7.sushiStation.upgrade",
];

const byId = (id: string) => allScripts.find((s) => s.id === id)!;

test("the Scripts that start over are those of the table, whatever their args", () => {
  const byArgs = ["world7.research.research", "world7.minehead.minehead"];
  expect(
    allScripts
      .filter((s) => !byArgs.includes(s.id) && s.startsOver?.([]))
      .map((s) => s.id)
      .sort()
  ).toEqual(STARTS_OVER);
});

test.each(["observations", "lenses", "shapes", "buy"])(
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

test("Sushi Spice does not start over: its use may be spent already (ADR 0120)", () => {
  expect(byId("world7.sushiStation.spice").startsOver?.(["salt"])).toBe(false);
});
