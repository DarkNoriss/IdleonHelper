import { describe, expect, mock, test } from "bun:test";
import { COMPASS_NODE_DEFS } from "@/shared/compass-config";
import { createFakeGame, type FakeCall } from "../../_shared/testing/fake-game";

// paths resolves Electrobun's resources folder, which needs the app runtime.
mock.module("../../../paths", () => ({ assetsDir: () => "assets" }));

const { centerNode, dismissPanel } = await import("./compass-utils");

const COST = "compass/compass_cost";
const CENTER = { x: 539, y: 269 };
const NODE = COMPASS_NODE_DEFS[0]!;

describe("dismissPanel", () => {
  test("no panel open: one look, no input", async () => {
    const fake = createFakeGame();

    expect(await dismissPanel(fake.game)).toBe(true);
    expect(fake.calls).toEqual([
      { op: "look", targets: { target: { image: COST } }, options: undefined },
    ]);
  });

  test("clicks the compass until the panel's cost is gone", async () => {
    let clicks = 0;
    const fake = createFakeGame((t) =>
      t.image === COST && clicks < 2 ? [{ x: 1, y: 1 }] : []
    );
    const clickWhenSeen = fake.game.clickWhenSeen;
    fake.game.clickWhenSeen = async (target, options) => {
      clicks++;
      return clickWhenSeen(target, options);
    };

    expect(await dismissPanel(fake.game)).toBe(true);
    expect(fake.ops()).toEqual([
      "look",
      "clickWhenSeen",
      "look",
      "clickWhenSeen",
      "look",
    ]);
    expect(fake.calls[1]).toEqual({
      op: "clickWhenSeen",
      target: { image: "compass/compass" },
      options: undefined,
    });
  });

  test("gives up after ten attempts", async () => {
    const fake = createFakeGame((t) =>
      t.image === COST ? [{ x: 1, y: 1 }] : []
    );

    expect(await dismissPanel(fake.game)).toBe(false);
    expect(fake.ops().filter((op) => op === "clickWhenSeen")).toHaveLength(10);
  });
});

describe("centerNode", () => {
  const nodeLook: FakeCall = {
    op: "waitFor",
    targets: { target: { image: NODE.image, threshold: 0.9 } },
    options: { timeoutMs: 250 },
  };

  test("a node not seen within 250 ms is not dragged", async () => {
    const fake = createFakeGame();

    expect(await centerNode(NODE.id, CENTER, fake.game, { quiet: true })).toBe(
      false
    );
    expect(fake.calls).toEqual([nodeLook]);
  });

  test("drags the node to the center fast, then checks it landed", async () => {
    let dragged = false;
    const fake = createFakeGame((t) =>
      t.image === NODE.image ? [dragged ? CENTER : { x: 700, y: 100 }] : []
    );
    const drag = fake.game.drag;
    fake.game.drag = async (...args) => {
      dragged = true;
      return drag(...args);
    };

    expect(await centerNode(NODE.id, CENTER, fake.game)).toBe(true);
    expect(fake.calls).toEqual([
      nodeLook,
      {
        op: "drag",
        args: [
          { x: 700, y: 100 },
          CENTER,
          { interval: 40, holdTime: 40, instant: true },
        ],
      },
      nodeLook,
    ]);
  });

  test("a node that lands off-center is dragged again, faster", async () => {
    const landed = { x: CENTER.x + 17, y: CENTER.y };
    let drags = 0;
    const fake = createFakeGame((t) =>
      t.image === NODE.image ? [drags === 0 ? { x: 700, y: 100 } : landed] : []
    );
    const drag = fake.game.drag;
    fake.game.drag = async (...args) => {
      drags++;
      return drag(...args);
    };

    expect(await centerNode(NODE.id, CENTER, fake.game, { quiet: true })).toBe(
      true
    );
    expect(fake.calls.at(-1)).toEqual({
      op: "drag",
      args: [landed, CENTER, { interval: 10, holdTime: 10, instant: true }],
    });
  });
});
