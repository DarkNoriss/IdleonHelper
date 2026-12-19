import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadRecording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { useCandy } from "./use-candy";

const usesAllCandy = () =>
  loadRecording(join(import.meta.dir, "recordings", "uses-all-candy"));

describe("candy", () => {
  test("holds each candy it sees until none is left", async () => {
    const replay = createReplayGame(await usesAllCandy());
    let itemsOpened = 0;

    await useCandy({
      token: createCancellationToken(),
      game: replay.game,
      candyType: "1",
      openItems: async () => {
        itemsOpened += 1;
        return true;
      },
    });

    expect(replay.input).toEqual([
      { op: "click", point: { x: 512, y: 300 }, options: { holdTime: 300 } },
      { op: "click", point: { x: 560, y: 300 }, options: { holdTime: 300 } },
    ]);
    expect(itemsOpened).toBe(3);
  });

  test("clicks nothing when the Items screen does not open", async () => {
    const replay = createReplayGame(await usesAllCandy());

    await useCandy({
      token: createCancellationToken(),
      game: replay.game,
      candyType: "1",
      openItems: async () => false,
    });

    expect(replay.input).toEqual([]);
  });
});
