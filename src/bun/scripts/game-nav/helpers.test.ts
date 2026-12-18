import { describe, expect, test } from "bun:test";
import type { HsvMatcher } from "../../game/game";
import { createFakeGame } from "../_shared/testing/fake-game";
import { navigateTo, navigateToHSV } from "./helpers";

const CONFIRM = "ui/items/lock";
const BUTTON = "ui/items";

describe("navigateTo", () => {
  test("a screen already open is confirmed by one look and no input", async () => {
    const fake = createFakeGame((t) =>
      t.image === CONFIRM ? [{ x: 1, y: 1 }] : []
    );

    const opened = await navigateTo(
      CONFIRM,
      BUTTON,
      undefined,
      fake.game,
      "Items"
    );

    expect(opened).toBe(true);
    expect(fake.calls).toEqual([
      {
        op: "look",
        targets: {
          confirmation: { image: CONFIRM },
          button: { image: BUTTON },
        },
        options: undefined,
      },
    ]);
  });

  test("a visible button is clicked when seen, then the screen is waited for", async () => {
    let clicked = false;
    const fake = createFakeGame((t) => {
      if (t.image === BUTTON) {
        return [{ x: 5, y: 6 }];
      }
      return clicked ? [{ x: 1, y: 1 }] : [];
    });
    const original = fake.game.clickWhenSeen;
    fake.game.clickWhenSeen = async (target, options) => {
      clicked = true;
      return original(target, options);
    };

    const opened = await navigateTo(
      CONFIRM,
      BUTTON,
      undefined,
      fake.game,
      "Items"
    );

    expect(opened).toBe(true);
    expect(fake.ops()).toEqual(["look", "clickWhenSeen", "waitFor"]);
    expect(fake.calls[1]).toEqual({
      op: "clickWhenSeen",
      target: { image: BUTTON },
      options: undefined,
    });
    expect(fake.calls[2]).toMatchObject({
      op: "waitFor",
      targets: { target: { image: CONFIRM } },
    });
  });

  test("with no button and no fallback, nothing is clicked", async () => {
    const fake = createFakeGame();

    const opened = await navigateTo(
      CONFIRM,
      BUTTON,
      undefined,
      fake.game,
      "Items"
    );

    expect(opened).toBe(false);
    expect(fake.ops()).toEqual(["look"]);
  });

  test("the fallback gets the Game, and a screen it opened is confirmed by a look", async () => {
    let fellBack = false;
    const fake = createFakeGame((t) =>
      fellBack && t.image === CONFIRM ? [{ x: 1, y: 1 }] : []
    );

    const opened = await navigateTo(
      CONFIRM,
      BUTTON,
      async (game) => {
        expect(game).toBe(fake.game);
        fellBack = true;
        return true;
      },
      fake.game,
      "Items"
    );

    expect(opened).toBe(true);
    expect(fake.ops()).toEqual(["look", "look"]);
  });
});

describe("navigateToHSV", () => {
  const hsv = {
    hsvLower: { h: 0, s: 0, v: 128 },
    hsvUpper: { h: 192, s: 255, v: 255 },
  };
  const matcher: HsvMatcher = {
    kind: "hsv",
    lower: hsv.hsvLower,
    upper: hsv.hsvUpper,
  };

  test("every look and the click carry the hsv matcher", async () => {
    const fake = createFakeGame((t) =>
      t.image === BUTTON ? [{ x: 5, y: 6 }] : []
    );

    const opened = await navigateToHSV(
      CONFIRM,
      BUTTON,
      hsv,
      undefined,
      fake.game,
      "Items"
    );

    expect(opened).toBe(false);
    expect(fake.calls).toEqual([
      {
        op: "look",
        targets: {
          confirmation: { image: CONFIRM, matcher },
          button: { image: BUTTON, matcher },
        },
        options: undefined,
      },
      {
        op: "clickWhenSeen",
        target: { image: BUTTON, matcher },
        options: undefined,
      },
      {
        op: "waitFor",
        targets: { target: { image: CONFIRM, matcher } },
        options: undefined,
      },
    ]);
  });
});
