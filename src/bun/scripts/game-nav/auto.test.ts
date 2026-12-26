import { describe, expect, test } from "bun:test";
import type { HsvMatcher } from "../../game/game";
import { createFakeGame } from "../_shared/testing/fake-game";
import { keepAuto, readAuto, setAuto } from "./auto";
import { GAME_MENU } from "./world-map";

const matcher: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

describe("setAuto", () => {
  test("looks for both states on one Frame with the auto matcher and threshold", async () => {
    const fake = createFakeGame((t) =>
      t.image === "ui/auto/auto_off" ? [{ x: 3, y: 4 }] : []
    );

    await setAuto("off", fake.game);

    expect(fake.calls).toEqual([
      {
        op: "look",
        targets: {
          on: { image: "ui/auto/auto_on", matcher, threshold: 0.85 },
          off: { image: "ui/auto/auto_off", matcher, threshold: 0.85 },
          menu: GAME_MENU,
        },
        options: undefined,
      },
    ]);
  });

  test("toggles by clicking the state that is showing", async () => {
    const fake = createFakeGame((t) =>
      t.image === "ui/auto/auto_off" ? [{ x: 3, y: 4 }] : []
    );

    await setAuto("on", fake.game);

    expect(fake.calls[1]).toEqual({
      op: "click",
      point: { x: 3, y: 4 },
      options: undefined,
    });
  });

  test("throws when neither state is showing", async () => {
    const fake = createFakeGame();

    await expect(setAuto("on", fake.game)).rejects.toThrow(
      "auto button not visible"
    );
  });
});

describe("under the game menu", () => {
  const underMenu = (state: "on" | "off") =>
    createFakeGame(({ image }) =>
      image === `ui/auto/auto_${state}` || image === GAME_MENU.image
        ? [{ x: 3, y: 4 }]
        : []
    );

  test("AUTO is not read, whatever its button seems to show", async () => {
    for (const state of ["on", "off"] as const) {
      await expect(readAuto(underMenu(state).game)).rejects.toThrow(
        "the game menu is open"
      );
    }
  });

  test("AUTO is not clicked either", async () => {
    const fake = underMenu("off");
    const deps = { game: fake.game, wait: async () => {}, now: () => 0 };
    await expect(setAuto("on", fake.game)).rejects.toThrow("the game menu");
    await expect(keepAuto(deps, "on")).rejects.toThrow("the game menu");
    expect(fake.ops()).toEqual(["look", "look"]);
  });
});
