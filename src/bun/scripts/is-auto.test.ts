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

test("the five Autos come back", () => {
  expect(autosAmong(["auto", {}])).toEqual([
    "world2.alchemy.alchemy",
    "world3.construction.construction",
    "world7.minehead.minehead",
    "world7.research.research",
    "world7.sushiStation.sushi",
  ]);
});

test.each([
  [[]],
  [["merge"]],
  [["wind"]],
  [["park"]],
  [["upgrade"]],
  [["home"]],
  [["last"]],
  [["particles", {}]],
  [["bubbles", {}]],
  [["posts", {}]],
  [["liquids", {}]],
  [["prisma", {}, [16]]],
  [["vials", {}]],
  [["cauldrons", {}]],
  [["coins", {}]],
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
  [["buy", []]],
])("nothing comes back with the args %j", (args) => {
  expect(autosAmong(args)).toEqual([]);
});
