import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Game, HsvMatcher, LookOptions, Target } from "../../game/game";
import { runContext } from "../../utils/run-context";
import { createFakeGame } from "../_shared/testing/fake-game";
import { keepAuto, readAuto, setAuto } from "./auto";
import { GAME_MENU, keepMenuFrame } from "./world-map";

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
        "the game menu is open. Close it in the game"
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

describe("a Kept Frame of the game menu", () => {
  const seen = [{ point: { x: 887, y: 327 }, score: 0.913 }];
  /** Keeps a Frame twice for each reason in each of two Runs. */
  const keepIn = async (dir: string, look: Game["look"]) => {
    const lines: string[] = [];
    for (let run = 0; run < 2; run++) {
      await runContext.run(
        {
          runId: "one",
          scriptId: "any",
          scriptName: "Any",
          startedAt: run,
          keptFrameDir: () => dir,
        },
        async () => {
          for (const why of ["stays", "stays", "over-auto"] as const) {
            await keepMenuFrame({ look }, why, seen, (level, msg) =>
              lines.push(`${level}: ${msg}`)
            );
          }
        }
      );
    }
    return lines;
  };
  const withFolder = async (work: (dir: string) => Promise<void>) => {
    const dir = mkdtempSync(join(tmpdir(), "menu-frames-"));
    try {
      await work(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  test("is kept once a Run for each reason, and the log has the match", () =>
    withFolder(async (dir) => {
      const lines = await keepIn(dir, (async (
        target: Target,
        options?: LookOptions
      ) => {
        expect(target).toEqual(GAME_MENU);
        writeFileSync(options!.saveFrameTo!, "");
        return seen;
      }) as Game["look"]);
      expect(readdirSync(dir).toSorted()).toEqual([
        "game-menu-over-auto-000.png",
        "game-menu-over-auto-001.png",
        "game-menu-stays-000.png",
        "game-menu-stays-001.png",
      ]);
      expect(lines.slice(0, 2)).toEqual([
        "info: the game menu is taken for open: its CHANGE SERVER button is seen at 887, 327 with a score of 0.913",
        "info: Kept Frame game-menu-stays-000.png: on it the button is seen at 887, 327 with a score of 0.913",
      ]);
    }));

  test("that cannot be kept is a warning, and nothing fails", () =>
    withFolder(async (dir) => {
      const lines = await keepIn(dir, (async () => {
        throw new Error("the window is black");
      }) as Game["look"]);
      expect(lines).toContain(
        "warn: the Frame was not kept: the window is black"
      );
    }));
});
