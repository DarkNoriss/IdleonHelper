import { describe, expect, test } from "bun:test";
import type { Target } from "../../game/game";
import { createCancellationToken } from "../../utils/cancellation-token";
import { createFakeGame } from "../_shared/testing/fake-game";
import { construction } from "./construction";

const DIR = "ui/codex/quik-ref/construction";

describe("construction.navigateToPage", () => {
  test("detects the page on the cogs panel only, then clicks next until there", async () => {
    let page = 2;
    const fake = createFakeGame((t) => {
      if (t.image === `${DIR}/page-${page}`) {
        return [{ x: 100, y: 100 }];
      }
      if (t.image === `${DIR}/cogs-page-next`) {
        return [{ x: 400, y: 500 }];
      }
      return [];
    });
    const click = fake.game.click;
    fake.game.click = async (point, options) => {
      page++;
      return click(point, options);
    };

    const reached = await construction.navigateToPage(
      3,
      fake.game,
      createCancellationToken()
    );

    expect(reached).toBe(3);
    const detect = fake.calls[0];
    expect(detect?.op).toBe("look");
    const targets = (detect as { targets: Record<string, Target> }).targets;
    expect(Object.keys(targets)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ]);
    expect(targets["4"]).toEqual({
      image: `${DIR}/page-4`,
      matcher: {
        kind: "hsv",
        lower: { h: 0, s: 0, v: 128 },
        upper: { h: 192, s: 255, v: 255 },
      },
      threshold: 0.99,
      region: { x: 0, y: 0, width: 500, height: 600 },
    });
    expect(fake.ops()).toEqual(["look", "waitFor", "click", "look"]);
    expect(fake.calls[1]).toMatchObject({
      targets: { target: { image: `${DIR}/cogs-page-next` } },
    });
  });
});

describe("construction.ensureFirstPage", () => {
  test("clicks prev 12 times fast when not on the first page", async () => {
    const fake = createFakeGame((t) =>
      t.image === `${DIR}/cogs-page-prev` ? [{ x: 7, y: 8 }] : []
    );

    await construction.ensureFirstPage(fake.game);

    expect(fake.ops()).toEqual(["look", "waitFor", "click", "waitFor"]);
    expect(fake.calls[2]).toEqual({
      op: "click",
      point: { x: 7, y: 8 },
      options: { times: 12, interval: 25, holdTime: 10 },
    });
  });
});

describe("construction.ensureTrashOff", () => {
  test("clicks the toggle when seen, then confirms with a look", async () => {
    const fake = createFakeGame((t) =>
      t.image === `${DIR}/cogs-trash` ? [{ x: 1, y: 2 }] : []
    );

    const ok = await construction.ensureTrashOff(fake.game);

    expect(ok).toBe(false);
    expect(fake.ops()).toEqual(["look", "clickWhenSeen", "look"]);
    expect(fake.calls[1]).toEqual({
      op: "clickWhenSeen",
      target: { image: `${DIR}/cogs-trash` },
      options: undefined,
    });
  });
});
