import { describe, expect, test } from "bun:test";
import type { HsvMatcher } from "../../../game/game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../testing/fake-game";
import { attackSkillOpener, inactiveTabOpener } from "./openers";
import { runUpgraderLoop, type UpgraderConfig } from "./upgrader-loop";

const matcher: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const config = (ensureOpen: UpgraderConfig["ensureOpen"]): UpgraderConfig => ({
  ensureOpen,
  totalRows: 63,
  geometry: { scrollbarX: 700 },
  upgradeNameOf: (index) => `upgrade ${index}`,
  logPrefix: "test",
});

describe("attackSkillOpener", () => {
  test("picks the skill, then waits for the panel header with the UI matcher", async () => {
    const fake = createFakeGame(() => [{ x: 1, y: 1 }]);

    const opened = await attackSkillOpener(
      "class/skill",
      "class/header",
      "Skill",
      "test"
    )(fake.game);

    expect(opened).toBe(true);
    expect(fake.ops()).toEqual(["look", "click", "waitFor"]);
    expect(fake.calls[2]).toEqual({
      op: "waitFor",
      targets: { target: { image: "class/header", matcher } },
      options: undefined,
    });
  });
});

describe("inactiveTabOpener", () => {
  test("clicks the inactive tab when it is showing", async () => {
    const fake = createFakeGame(() => [{ x: 9, y: 9 }]);

    const opened = await inactiveTabOpener("sushi/tab", "test")(fake.game);

    expect(opened).toBe(true);
    expect(fake.calls).toEqual([
      {
        op: "look",
        targets: { target: { image: "sushi/tab", matcher } },
        options: undefined,
      },
      { op: "click", point: { x: 9, y: 9 }, options: undefined },
    ]);
  });
});

describe("runUpgraderLoop", () => {
  test("scrolls to the row, then clicks it once per level at 1.25x speed", async () => {
    const fake = createFakeGame();

    await runUpgraderLoop(
      [{ index: 10, levels: 3 }],
      config(async () => true),
      false,
      fake.game,
      createCancellationToken()
    );

    expect(fake.calls).toEqual([
      { op: "click", point: { x: 700, y: 156 }, options: undefined },
      {
        op: "click",
        point: { x: 640, y: 105 },
        options: { interval: 64, holdTime: 64, times: 3 },
      },
    ]);
  });

  test("a dry run takes a colour-filtered Frame instead of clicking the row", async () => {
    const fake = createFakeGame();

    await runUpgraderLoop(
      [{ index: 0, levels: 1 }],
      config(async () => true),
      true,
      fake.game,
      createCancellationToken()
    );

    expect(fake.calls).toEqual([{ op: "snapshot", args: [{ matcher }] }]);
  });

  test("stops before any input when the panel will not open", async () => {
    const fake = createFakeGame();

    await runUpgraderLoop(
      [{ index: 0, levels: 1 }],
      config(async () => false),
      false,
      fake.game,
      createCancellationToken()
    );

    expect(fake.calls).toEqual([]);
  });
});
