import { expect, test } from "bun:test";
import type { SlotsRead } from "../../../game/game";
import { FrozenFrames } from "../../_shared/back-off";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { watchFrozen } from "./frozen-game";

const HERE = { x: 1, y: 1 };
const REQUEST = {} as Parameters<
  ReturnType<typeof watchFrozen>["readSlots"]
>[0];

/** Clicks and reads in turn; how many clicks went out. */
const clickAndRead = async (frameOf: (read: number) => string | undefined) => {
  let reads = 0;
  const { game } = createFakeGame(
    undefined,
    () => ({ slots: [], frame: frameOf(reads++) }) as unknown as SlotsRead
  );
  const watched = watchFrozen(game);
  await watched.readSlots(REQUEST);
  for (let clicks = 0; clicks < 10; clicks++) {
    try {
      await watched.click(HERE);
    } catch (error) {
      expect(error).toBeInstanceOf(FrozenFrames);
      return clicks;
    }
    await watched.readSlots(REQUEST);
  }
  return 10;
};

test("three clicks that change nothing at all in the Frame are the last", async () => {
  expect(await clickAndRead(() => "same")).toBe(3);
});

test("a Frame that changes now and then is a live game", async () => {
  expect(await clickAndRead((read) => String(Math.floor(read / 3)))).toBe(10);
});

test("a read that names no Frame says nothing", async () => {
  expect(await clickAndRead(() => undefined)).toBe(10);
});
