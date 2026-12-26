import { describe, expect, test } from "bun:test";
import type { SlotRead } from "../../game/game";
import { GiftBarInWay, keepOffGiftBar } from "./gift-bar";
import { createFakeGame } from "./testing/fake-game";

/** A Game that shows the bar once `from` reads have gone by. */
const gameWithBar = (from: number) => {
  let reads = 0;
  const { game, calls } = createFakeGame(undefined, ({ positions }) => {
    const isThere = reads++ >= from;
    return {
      slots: positions.map((_, i) => ({
        hsv: isThere
          ? { h: i < 2 ? 20 : 160, s: i < 2 ? 180 : 110, v: 230 }
          : { h: 0, s: 0, v: 0 },
      })) as SlotRead[],
      timedOut: false,
    };
  });
  const sent = () =>
    calls.filter((call) => /click|drag/.test(JSON.stringify(call))).length;
  return { game, sent };
};
const NEVER = Infinity;
/** Seen to open the gift, and seen not to. */
const HIT = { x: 190, y: 465 };
const FREE = { x: 143, y: 465 };

describe("the daily gift bar", () => {
  test("no click and no drag goes near its CLAIM", async () => {
    const { game, sent } = gameWithBar(0);
    const { game: guarded } = await keepOffGiftBar(game);
    await expect(guarded.click(HIT)).rejects.toBeInstanceOf(GiftBarInWay);
    await expect(guarded.drag(FREE, HIT)).rejects.toBeInstanceOf(GiftBarInWay);
    await expect(guarded.drag(HIT, FREE)).rejects.toBeInstanceOf(GiftBarInWay);
    expect(sent()).toBe(0);
    await guarded.click(FREE);
    expect(sent()).toBe(1);
  });

  test("one that shows later is seen before such a click", async () => {
    const { game } = gameWithBar(1);
    const { game: guarded } = await keepOffGiftBar(game);
    await expect(guarded.click(HIT)).rejects.toBeInstanceOf(GiftBarInWay);
  });

  test("a job can ask beforehand", async () => {
    const there = await keepOffGiftBar(gameWithBar(0).game);
    await expect(there.keepOff([FREE, HIT])).rejects.toBeInstanceOf(
      GiftBarInWay
    );
    await there.keepOff([FREE]);
    await (await keepOffGiftBar(gameWithBar(NEVER).game)).keepOff([HIT]);
  });

  test("a screen can keep off from further up", async () => {
    const above = { x: 207, y: 429 };
    const { game, sent } = gameWithBar(0);
    await (await keepOffGiftBar(game)).game.click(above);
    expect(sent()).toBe(1);
    const further = await keepOffGiftBar(game, 420);
    await expect(further.game.click(above)).rejects.toBeInstanceOf(
      GiftBarInWay
    );
    expect(sent()).toBe(1);
  });

  test("without the bar every click goes out", async () => {
    const { game, sent } = gameWithBar(NEVER);
    const { game: guarded } = await keepOffGiftBar(game);
    await guarded.click(HIT);
    expect(sent()).toBe(1);
  });
});
