// In play (#460): one of the game's own buttons on the Frame, no Play button,
// and a picture that moves. Real Frames of the main menu, loading and the map,
// black but for those buttons (and the title bar while loading), show which
// buttons are seen; they need the published backend (`bun run build:backend`)
// and are skipped without it.

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "bun:test";
import { join } from "node:path";
import type { Game } from "../game/game";
import type { StillPicture } from "../game/game-control";
import { GameError } from "../game/protocol";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../game/test-backend";
import { createFakeGame } from "../scripts/_shared/testing/fake-game";
import { createFrameGame } from "../scripts/_shared/testing/frame-game";
import { lookInPlay } from "./in-play";
import { MOVES_WITHIN_MS } from "./timing";

const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

const picture = (frame: string): StillPicture => ({
  frame,
  since: 1,
  process: { id: 7, startedAt: 1 },
});

/** Answers each Frame of `frames` in turn and keeps when it was asked. */
const pictures = (...frames: string[]) => {
  const askedAt: number[] = [];
  return {
    askedAt,
    stillPicture: async () => {
      askedAt.push(Date.now());
      return picture(frames[askedAt.length - 1]!);
    },
  };
};

/** A game that shows only these buttons. */
const showing = (...images: string[]) =>
  createFakeGame(({ image }) =>
    images.includes(image) ? [{ x: 1, y: 1 }] : []
  );

describe("the look for a character in play", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const lookAt = async (
    game: Pick<Game, "look">,
    control: { stillPicture: () => Promise<StillPicture> }
  ) => {
    const look = lookInPlay({ game, control });
    await advance(MOVES_WITHIN_MS);
    return look;
  };

  for (const button of ["ui/items", "ui/map", "ui/codex"]) {
    test(`${button} alone and a picture that moves are in play`, async () => {
      const control = pictures("a", "b");
      expect(await lookAt(showing(button).game, control)).toEqual({
        inPlay: true,
        picture: picture("b"),
      });
      expect(control.askedAt[1]! - control.askedAt[0]!).toBeGreaterThanOrEqual(
        MOVES_WITHIN_MS
      );
    });
  }

  test("the same picture a second later is not: it stands still", async () => {
    expect(await lookAt(showing("ui/items").game, pictures("a", "a"))).toEqual({
      inPlay: false,
      because: "still",
      picture: picture("a"),
    });
  });

  test("a Play button on the Frame is the main menu, whatever else is seen", async () => {
    expect(
      await lookAt(
        showing("ui/items", "main-menu/play").game,
        pictures("a", "b")
      )
    ).toMatchObject({ inPlay: false, because: "main-menu" });
  });

  test("without a button it is no map", async () => {
    expect(await lookAt(showing().game, pictures("a", "b"))).toMatchObject({
      inPlay: false,
      because: "no-buttons",
    });
  });

  test("a game that cannot be looked at is not in play", async () => {
    expect(
      await lookAt(showing("ui/items").game, {
        stillPicture: async () => {
          throw new GameError("no-game-window", "Game window not found");
        },
      })
    ).toEqual({
      inPlay: false,
      because: "no-look",
      error: "Game window not found",
    });
  });
});

describe.skipIf(!hasBackend())("in play on saved Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(async () => {
    await backend.stop();
  });

  const on = (frame: string, ...frames: string[]) =>
    lookInPlay({
      game: createFrameGame(backend, join(import.meta.dir, "frames", frame)),
      control: pictures(...frames),
    });

  test("the map is, when its picture moves", async () => {
    expect(await on("map.png", "a", "b")).toMatchObject({ inPlay: true });
    expect(await on("map.png", "a", "a")).toMatchObject({ because: "still" });
  });

  test("the main menu and loading are not", async () => {
    expect(await on("main-menu.png", "a", "b")).toMatchObject({
      because: "main-menu",
    });
    expect(await on("loading.png", "a", "b")).toMatchObject({
      because: "no-buttons",
    });
  });
});
