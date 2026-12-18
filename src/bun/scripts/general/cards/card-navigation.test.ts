import { describe, expect, test } from "bun:test";
import type { Target } from "../../../game/game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { navigateToCategory } from "./card-navigation";

const DIR = "ui/codex/cards";
const TOP = { x: 410, y: 173 };
const BOTTOM = { x: 410, y: 491 };

describe("navigateToCategory", () => {
  test("from an unknown start, finds the visible category in one look and drags it to the top", async () => {
    const fake = createFakeGame((t) =>
      t.image === `${DIR}/cards_easy_resources` ? [{ x: 300, y: 250 }] : []
    );

    const index = await navigateToCategory(
      "Easy Resources",
      fake.game,
      createCancellationToken()
    );

    expect(index).toBe(2);
    expect(fake.ops()).toEqual(["look", "waitFor", "drag"]);
    const detect = fake.calls[0] as { targets: Record<string, Target> };
    expect(detect.targets["0"]).toEqual({
      image: `${DIR}/cards_blunder_hills`,
    });
    expect(fake.calls[2]).toEqual({
      op: "drag",
      args: [{ x: 410, y: 243 }, TOP, { instant: true }],
    });
  });

  test("prefers the earliest category when several are visible", async () => {
    const fake = createFakeGame((t) =>
      t.image === `${DIR}/cards_yum_yum_desert` ||
      t.image === `${DIR}/cards_easy_resources`
        ? [{ x: 300, y: 250 }]
        : []
    );

    const index = await navigateToCategory(
      "Easy Resources",
      fake.game,
      createCancellationToken()
    );

    expect(index).toBe(2);
    // Started on Yum-Yum Desert (1): drag it up, see Easy Resources, drag that up.
    expect(fake.ops()).toEqual([
      "look",
      "waitFor",
      "drag",
      "look",
      "waitFor",
      "drag",
    ]);
  });

  test("steps down from a known category, dragging each to the top", async () => {
    const fake = createFakeGame((t) =>
      t.image.startsWith(`${DIR}/cards_`) ? [{ x: 300, y: 100 }] : []
    );

    const index = await navigateToCategory(
      "Easy Resources",
      fake.game,
      createCancellationToken(),
      0
    );

    expect(index).toBe(2);
    expect(fake.ops()).toEqual([
      "waitFor",
      "drag",
      "look",
      "waitFor",
      "drag",
      "look",
      "waitFor",
      "drag",
    ]);
    expect(fake.calls[2]).toMatchObject({
      targets: { target: { image: `${DIR}/cards_yum_yum_desert` } },
    });
    expect(fake.calls[7]).toEqual({
      op: "drag",
      args: [{ x: 410, y: 93 }, TOP, { instant: true }],
    });
  });

  test("steps up toward an earlier category by dragging to the bottom", async () => {
    const fake = createFakeGame((t) =>
      t.image.startsWith(`${DIR}/cards_`) ? [{ x: 300, y: 100 }] : []
    );

    await navigateToCategory(
      "Blunder Hills",
      fake.game,
      createCancellationToken(),
      1
    );

    expect(fake.calls[1]).toEqual({
      op: "drag",
      args: [{ x: 410, y: 93 }, BOTTOM, { instant: true }],
    });
    expect(fake.calls[4]).toEqual({
      op: "drag",
      args: [{ x: 410, y: 93 }, TOP, { instant: true }],
    });
  });

  test("on an already known target, does nothing", async () => {
    const fake = createFakeGame(() => [{ x: 300, y: 100 }]);

    await navigateToCategory(
      "Easy Resources",
      fake.game,
      createCancellationToken(),
      2
    );

    expect(fake.ops()).toEqual([]);
  });

  test("gives up after 20 looks when the next category never shows", async () => {
    const fake = createFakeGame((t) =>
      t.image === `${DIR}/cards_blunder_hills` ? [{ x: 300, y: 100 }] : []
    );

    await expect(
      navigateToCategory(
        "Easy Resources",
        fake.game,
        createCancellationToken(),
        0
      )
    ).rejects.toThrow("Failed to find Yum-Yum Desert after scrolling");
    expect(fake.ops().filter((op) => op === "look")).toHaveLength(20);
  });
});
