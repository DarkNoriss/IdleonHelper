import { describe, expect, test } from "bun:test";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { clickBannerReset, openBossBanner } from "./banner";
import { W6_BOSS_MATCHER as matcher } from "./constants";

const header = { image: "world6/boss/banner_header", matcher };
const banner = { image: "world6/boss/banner", matcher };

describe("openBossBanner", () => {
  test("is done when the header already shows", async () => {
    const fake = createFakeGame((t) =>
      t.image === header.image ? [{ x: 1, y: 1 }] : []
    );

    expect(await openBossBanner(fake.game)).toBe(true);
    expect(fake.calls).toEqual([
      { op: "look", targets: { header, banner }, options: undefined },
    ]);
  });

  test("clicks the banner seen on the first look, then waits for the header", async () => {
    let clicked = false;
    const fake = createFakeGame((t) => {
      if (t.image === banner.image) {
        return [{ x: 5, y: 6 }];
      }
      return clicked ? [{ x: 1, y: 1 }] : [];
    });
    const click = fake.game.click;
    fake.game.click = async (point, options) => {
      clicked = true;
      await click(point, options);
    };

    expect(await openBossBanner(fake.game)).toBe(true);
    expect(fake.ops()).toEqual(["look", "click", "waitFor"]);
    expect(fake.calls[1]).toEqual({
      op: "click",
      point: { x: 5, y: 6 },
      options: undefined,
    });
    expect(fake.calls[2]).toEqual({
      op: "waitFor",
      targets: { target: header },
      options: undefined,
    });
  });

  test("fails without clicking when neither shows", async () => {
    const fake = createFakeGame();

    expect(await openBossBanner(fake.game)).toBe(false);
    expect(fake.ops()).toEqual(["look"]);
  });
});

describe("clickBannerReset", () => {
  test("double-clicks the reset button once seen", async () => {
    const fake = createFakeGame(() => [{ x: 2, y: 3 }]);

    expect(await clickBannerReset(fake.game)).toBe(true);
    expect(fake.calls).toEqual([
      {
        op: "clickWhenSeen",
        target: { image: "world6/boss/banner_reset", matcher },
        options: { click: { times: 2 } },
      },
    ]);
  });

  test("fails when the reset button never shows", async () => {
    expect(await clickBannerReset(createFakeGame().game)).toBe(false);
  });
});
