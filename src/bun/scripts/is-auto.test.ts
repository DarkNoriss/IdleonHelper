// Which Queue items an app start brings back (#673): the Autos, by their args,
// and no one-use mode. A new Script is in no list.

import { expect, mock, test } from "bun:test";

mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData: "user-data" } },
}));
const { allScripts } = await import("./index");

const autosAmong = (args: unknown[]): string[] =>
  allScripts
    .filter((s) => s.isAuto?.(args))
    .map((s) => s.id)
    .sort();

test("the two Autos come back", () => {
  expect(autosAmong(["auto", {}])).toEqual([
    "world3.construction.construction",
    "world7.minehead.minehead",
  ]);
});

test.each([
  [[]],
  [["buildings"]],
  [["flags"]],
  [["collect"]],
  [["board", "auto"]],
  [["trash", "auto", []]],
  [["hunt", {}]],
  [["hunt", {}, "byHand"]],
  [["observations"]],
  [["lenses"]],
  [["shapes"]],
  [["finish"]],
  [["play"]],
  [["buy"]],
])("nothing comes back with the args %j", (args) => {
  expect(autosAmong(args)).toEqual([]);
});

test("the Sushi Station has four Scripts, and none of them is an Auto (ADR 0119, 0120)", () => {
  const sushi = allScripts.filter((s) =>
    s.id.startsWith("world7.sushiStation.")
  );
  expect(sushi.map((s) => s.id)).toEqual([
    "world7.sushiStation.cook",
    "world7.sushiStation.organize",
    "world7.sushiStation.upgrade",
    "world7.sushiStation.spice",
  ]);
  for (const args of [[], [{}], ["auto"], ["auto", {}], ["salt"]]) {
    expect(sushi.filter((s) => s.isAuto?.(args))).toEqual([]);
  }
});
