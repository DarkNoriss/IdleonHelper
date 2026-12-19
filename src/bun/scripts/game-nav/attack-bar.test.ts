import { describe, expect, test } from "bun:test";
import { createFakeGame } from "../_shared/testing/fake-game";
import { findAttackSkill } from "./attack-bar";

const SKILL = "class/skill";

describe("findAttackSkill", () => {
  test("opens a collapsed bar, pages down, then clicks the skill", async () => {
    let clicks = 0;
    const fake = createFakeGame((t) => {
      if (clicks === 0 && t.image === "ui/attacks/attacks") {
        return [{ x: 1, y: 1 }];
      }
      if (clicks === 1 && t.image === "ui/attacks/attack_arrow_down") {
        return [{ x: 2, y: 2 }];
      }
      if (clicks === 2 && t.image === SKILL) {
        return [{ x: 3, y: 3 }];
      }
      return [];
    });
    const click = fake.game.click;
    fake.game.click = async (point, options) => {
      clicks++;
      return click(point, options);
    };

    const found = await findAttackSkill(SKILL, fake.game, "skill");

    expect(found).toBe(true);
    expect(fake.calls[0]).toEqual({
      op: "look",
      targets: {
        target: { image: SKILL },
        arrowDown: { image: "ui/attacks/attack_arrow_down" },
        attacks: { image: "ui/attacks/attacks" },
      },
      options: undefined,
    });
    expect(
      fake.calls.filter((c) => c.op === "click").map((c) => c.point)
    ).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);
  });

  test("gives up when nothing on the bar is seen", async () => {
    const fake = createFakeGame();

    const found = await findAttackSkill(SKILL, fake.game);

    expect(found).toBe(false);
    expect(fake.ops()).toEqual(["look"]);
  });
});
