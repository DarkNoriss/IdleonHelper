// The Observation panel read on real Frames (#394), black but for the panel.
// "NO ROLLS LEFT" was not seen live yet: it is composed from the game's own
// font over the count. They need the published backend (`bun run
// build:backend`) and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { readPanel } from "./panel";

describe.skipIf(!hasBackend())("the Observation panel", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  const read = (frame: string) =>
    readPanel(createFrameGame(backend, join(import.meta.dir, frame)));

  test.each([
    ["panel-27-9-left.png", 26, 9],
    ["panel-27-8-left.png", 26, 8],
    ["panel-29.png", 28, 9],
    ["panel-27-none-left-composed.png", 26, 0],
  ] as const)("%s", async (frame, observation, rollsLeft) => {
    expect(await read(`frames/${frame}`)).toEqual({ observation, rollsLeft });
  });

  test("is not there on another Frame", async () => {
    expect(
      await read("../../game-nav/frames/world-map-selected-w7.png")
    ).toBeNull();
  });
});
