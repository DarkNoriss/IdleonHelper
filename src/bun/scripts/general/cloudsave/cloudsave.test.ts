import { describe, expect, test } from "bun:test";
import type { Point, Target } from "../../../game/game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { cloudsave } from "./cloudsave";

const WHITE = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 1 },
  upper: { h: 192, s: 255, v: 255 },
};
const PLAY = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

/** A Players screen already open, with the active character at `active`. */
const playersScreen = (active: { page: 1 | 2; at: Point } | null) => {
  let page = 1;
  const fake = createFakeGame((t: Target) => {
    switch (t.image) {
      case "ui/players/player_menu_and_cloudsave":
      case "ui/players/page_back":
      case "ui/players/page_next":
      case "main-menu/play":
        return [{ x: 50, y: 50 }];
      case "ui/players/currently_playing":
        return active && active.page === page ? [active.at] : [];
      default:
        return [];
    }
  });
  const clickWhenSeen = fake.game.clickWhenSeen;
  fake.game.clickWhenSeen = async (target, options) => {
    if (target.image === "ui/players/page_back") page = 1;
    if (target.image === "ui/players/page_next") page = 2;
    return clickWhenSeen(target, options);
  };
  return fake;
};

describe("cloudsave", () => {
  test("finds the active character on page 2 and re-enters play on it", async () => {
    const fake = playersScreen({ page: 2, at: { x: 695, y: 190 } });

    const ok = await cloudsave(createCancellationToken(), fake.game);

    expect(ok).toBe(true);
    expect(fake.ops()).toEqual([
      "look", // Players already open
      "clickWhenSeen", // page_back
      "look", // currently_playing, page 1
      "clickWhenSeen", // page_next
      "look", // currently_playing, page 2
      "clickWhenSeen", // player_menu_and_cloudsave
      "waitFor", // main-menu play
      "click", // main-menu page next
      "click", // feet of slot 3
      "click", // play
    ]);
    expect(fake.calls[1]).toMatchObject({
      target: { image: "ui/players/page_back", matcher: WHITE },
    });
    expect(fake.calls[3]).toMatchObject({
      target: { image: "ui/players/page_next", matcher: WHITE },
    });
    expect(fake.calls[6]).toMatchObject({
      targets: { target: { image: "main-menu/play", matcher: PLAY } },
    });
    expect(fake.calls.slice(7)).toEqual([
      { op: "click", point: { x: 918, y: 538 }, options: undefined },
      { op: "click", point: { x: 320, y: 459 }, options: undefined },
      { op: "click", point: { x: 910, y: 423 }, options: undefined },
    ]);
  });

  test("stays on main-menu page 1 for a page 1 character", async () => {
    const fake = playersScreen({ page: 1, at: { x: 320, y: 330 } });

    const ok = await cloudsave(createCancellationToken(), fake.game);

    expect(ok).toBe(true);
    expect(fake.calls.slice(-3)).toEqual([
      { op: "click", point: { x: 817, y: 539 }, options: undefined },
      { op: "click", point: { x: 446, y: 459 }, options: undefined },
      { op: "click", point: { x: 910, y: 423 }, options: undefined },
    ]);
  });

  // Every call with all it carries: what the game gets must not change (#494).
  for (const { page, at, turn, feet } of [
    { page: 1, at: { x: 690, y: 195 }, turn: { x: 817, y: 539 }, feet: 320 },
    { page: 2, at: { x: 320, y: 195 }, turn: { x: 918, y: 538 }, feet: 68 },
  ] as const) {
    test(`sends exactly this for a character on page ${page}`, async () => {
      const fake = playersScreen({ page, at });

      expect(await cloudsave(createCancellationToken(), fake.game)).toBe(true);

      const playing = { image: "ui/players/currently_playing" };
      const leave = { image: "ui/players/player_menu_and_cloudsave" };
      const look = (targets: object) => ({ op: "look", targets });
      const clickWhenSeen = (target: object) => ({
        op: "clickWhenSeen",
        target,
      });
      const click = (point: object) => ({ op: "click", point });
      expect(fake.calls).toEqual([
        look({ confirmation: leave, button: { image: "ui/players" } }),
        clickWhenSeen({ image: "ui/players/page_back", matcher: WHITE }),
        look({ target: playing }),
        ...(page === 2
          ? [
              clickWhenSeen({ image: "ui/players/page_next", matcher: WHITE }),
              look({ target: playing }),
            ]
          : []),
        clickWhenSeen(leave),
        {
          op: "waitFor",
          targets: { target: { image: "main-menu/play", matcher: PLAY } },
        },
        click(turn),
        click({ x: feet, y: 459 }),
        click({ x: 910, y: 423 }),
      ] as never);
    });
  }

  test("fails without leaving player-select when the active character is not found", async () => {
    const fake = playersScreen(null);

    const ok = await cloudsave(createCancellationToken(), fake.game);

    expect(ok).toBe(false);
    expect(fake.ops()).toEqual([
      "look",
      "clickWhenSeen",
      "look",
      "clickWhenSeen",
      "look",
    ]);
  });
});
