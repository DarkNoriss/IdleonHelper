import { describe, expect, test } from "bun:test";
import { bindSave, noSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";
import weeklyBattle from "./weekly-battle";

const run = (
  game: ReturnType<typeof createFakeGame>["game"],
  steps: number[]
) =>
  weeklyBattle.run({
    onExit: noExit,
    token: createCancellationToken(),
    game,
    save: bindSave(noSave, createCancellationToken()),
    args: [steps],
  });

describe("weekly battle", () => {
  test("on the select screen, clicks each chosen step in order", async () => {
    const fake = createFakeGame((t) =>
      t.image === "weekly-battle/select" ? [{ x: 1, y: 1 }] : []
    );

    await run(fake.game, [2, 1, 3]);

    expect(fake.calls.filter((c) => c.op === "click")).toEqual([
      { op: "click", point: { x: 613, y: 398 }, options: undefined },
      { op: "click", point: { x: 613, y: 337 }, options: undefined },
      { op: "click", point: { x: 613, y: 459 }, options: undefined },
    ]);
  });

  test("on cooldown, sends no input", async () => {
    const fake = createFakeGame((t) =>
      t.image === "weekly-battle/wait" ? [{ x: 1, y: 1 }] : []
    );

    await run(fake.game, [1]);

    expect(fake.ops().filter((op) => op !== "look")).toEqual([]);
  });

  test("restarts first when the restart button shows", async () => {
    const fake = createFakeGame((t) =>
      t.image === "weekly-battle/restart" || t.image === "weekly-battle/select"
        ? [{ x: 1, y: 1 }]
        : []
    );

    await run(fake.game, [3]);

    expect(fake.calls.filter((c) => c.op === "click")).toEqual([
      { op: "click", point: { x: 613, y: 337 }, options: undefined },
      { op: "click", point: { x: 613, y: 459 }, options: undefined },
    ]);
  });
});
