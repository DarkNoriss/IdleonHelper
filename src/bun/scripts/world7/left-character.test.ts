// Research and Minehead after an app start on one data folder (#723, ADR 0110):
// the app's own memories, and what each Auto knows of the other's character
// before any Run.

import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QueueItem } from "@/types/scripts";

const userData = mkdtempSync(join(tmpdir(), "left-character-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));

const fileOf = (feature: string) =>
  join(userData, feature, "left-character.json");
const leave = (feature: string, itemId: string) => {
  mkdirSync(join(userData, feature), { recursive: true });
  writeFileSync(
    fileOf(feature),
    JSON.stringify({
      version: 1,
      stranded: { character: 2, on: [300], home: 251, auto: "on" },
      itemId,
      writtenAt: Date.now(),
    })
  );
};
leave("research", "research-1");
leave("minehead", "minehead-1");

const { default: research } = await import("./research/research-script");
const { default: minehead } = await import("./minehead/minehead-script");
const { leftCharacter, mineheadHasCharacter, researchHasCharacter } =
  await import("./minehead/app-memory");
const { getState, setState } = await import("../../state-hub");

const queued = (...items: Pick<QueueItem, "itemId" | "args">[]) =>
  setState("queue", {
    engineState: "idle",
    runningItem: null,
    queue: items as QueueItem[],
  });
beforeEach(() => queued());

test("Minehead leaves the character that Research left alone, before Research ran", () => {
  expect(getState("researchAuto")).toMatchObject({
    sessionId: "research-1",
    leftFrom: 251,
  });
  queued({ itemId: "research-1", args: ["auto"] });
  expect(researchHasCharacter()).toContain("Research took the character");
  queued();
  expect(researchHasCharacter()).toBeNull();
});

test("Research leaves the character that Minehead left alone, while Minehead brings it back", () => {
  queued({ itemId: "minehead-1", args: ["auto", { play: false }] });
  expect(mineheadHasCharacter(2)).toContain("Minehead took the character");
  expect(mineheadHasCharacter(3)).toBeNull();
  queued({ itemId: "minehead-1", args: ["auto", { play: false, buy: false }] });
  expect(mineheadHasCharacter(2)).toBeNull();
  queued();
  expect(mineheadHasCharacter(2)).toBeNull();
});

test("a Game restart removes the file of Minehead and keeps that of Research", () => {
  expect(leftCharacter.get()).not.toBeNull();
  research.onGameRestarted?.();
  minehead.onGameRestarted?.();
  expect(leftCharacter.get()).toBeNull();
  expect(existsSync(fileOf("research"))).toBe(true);
  expect(existsSync(fileOf("minehead"))).toBe(false);
});
