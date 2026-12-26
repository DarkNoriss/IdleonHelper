// Picking a Sigil, a cauldron or a liquid and sending a character there, on a
// fake Game that answers clicks as the game's code does (#701).

import { describe, expect, test } from "bun:test";
import type { AlchemyPost } from "../../../../types/alchemy";
import { CAULDRON_PANELS, LIQUID_PANELS } from "./panels";
import { SIGIL_PANEL, sigilPanel, sigilPoint } from "./pay-to-win-screen";
import {
  CAULDRON_POINTS,
  LIQUID_POINTS,
  pickStation,
  postKey,
  sendCharacter,
  type Station,
  turnList,
} from "./posts-screen";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";
import { CannotTell } from "./way-in";

const SIGIL = (sigil: number): Station => ({ at: "sigil", sigil });
const known = (least: number) => ({ least, most: least });

const setUp = (options: Partial<SimOptions> = {}) =>
  createAlchemySim({
    save: null,
    levels: {},
    left: 0,
    discounts: {
      bargain: [known(0), known(0), known(0), known(0)],
      costBoost: [known(0), known(0), known(0), known(0)],
      barleyBrew: known(0),
      undevelopedCosts: known(0),
      tags: 0,
      achievement: false,
    },
    posts: Array.from({ length: 11 }, (): AlchemyPost => "none"),
    sigils: Array.from({ length: 24 }, () => ({
      tier: 4,
      charge: 0,
      opened: [true, true, true, true, true],
    })),
    tab: "payToWin",
    ...options,
  });
const pickedIn = ({ state }: ReturnType<typeof setUp>) =>
  state.picked && postKey(state.picked);

describe("where it clicks", () => {
  const isInside = (
    { x, y }: { x: number; y: number },
    corner: { x: number; y: number },
    { width, height }: { width: number; height: number }
  ) =>
    x >= corner.x &&
    x < corner.x + width &&
    y >= corner.y &&
    y < corner.y + height;

  test("never on the panel that the click opens: a second one closes it", () => {
    const pour = { width: 341, height: 212 };
    for (const i of [0, 1, 2, 3]) {
      expect(isInside(CAULDRON_POINTS[i]!, CAULDRON_PANELS[i]!, pour)).toBe(
        false
      );
      expect(isInside(LIQUID_POINTS[i]!, LIQUID_PANELS[i]!, pour)).toBe(false);
    }
    for (let sigil = 0; sigil < 24; sigil++) {
      expect(isInside(sigilPoint(sigil), sigilPanel(sigil), SIGIL_PANEL)).toBe(
        false
      );
    }
  });

  test("never where the daily gift bar can stand", () => {
    for (const { x, y } of [...CAULDRON_POINTS, ...LIQUID_POINTS]) {
      expect(x > 143 && x < 275 && y >= 430).toBe(false);
    }
  });
});

describe("what is picked", () => {
  test("any Sigil after any other: a panel over it is closed first", async () => {
    const game = setUp();
    for (const step of [1, 5, 7, 11]) {
      for (let i = 0; i < 24; i++) {
        const sigil = (i * step) % 24;
        await pickStation(game.deps, SIGIL(sigil));
        expect(pickedIn(game)).toBe(`sigil ${sigil}`);
      }
    }
    expect(game.state.clicks).not.toContain("place");
    expect(game.state.clicks).not.toContain("other");
  });

  test.each(["cauldron", "liquid"] as const)(
    "any %s after any other",
    async (at) => {
      const game = setUp();
      const station = (i: number): Station =>
        at === "cauldron" ? { at, cauldron: i } : { at, liquid: i };
      for (const i of [0, 1, 2, 3, 1, 0, 2, 0, 3, 2, 1, 3, 0]) {
        await pickStation(game.deps, station(i));
        expect(pickedIn(game)).toBe(`${at} ${i}`);
      }
      expect(game.state.clicks).not.toContain("place");
    }
  );

  test("what is picked already is not clicked", async () => {
    const game = setUp();
    await pickStation(game.deps, SIGIL(3));
    const before = game.state.clicks.length;
    await pickStation(game.deps, SIGIL(3));
    expect(game.state.clicks.length).toBe(before);
  });

  test("a Sigil's click is not sent again before its panel had time to show", async () => {
    const at: number[] = [];
    const game = setUp({
      onClick: (click) => {
        if (click === "sigil 3") {
          at.push(game.now());
        }
      },
      loses: (click, nth) => click === "sigil 3" && nth === 1,
    });
    await pickStation(game.deps, SIGIL(3));
    expect(at).toHaveLength(2);
    expect(at[1]! - at[0]!).toBeGreaterThan(2000);
    expect(pickedIn(game)).toBe("sigil 3");
  });

  test("a Sigil that the game does not let be picked", async () => {
    const locked = {
      tier: -1,
      charge: 0,
      opened: [true, true, true, true, true],
    };
    const game = setUp({ sigils: [locked, locked, locked] });
    await expect(pickStation(game.deps, SIGIL(2))).rejects.toThrow(
      "nothing changed after 3 clicks"
    );
  });
});

describe("a character", () => {
  test("on the second page: the list is turned first", async () => {
    const game = setUp();
    await pickStation(game.deps, SIGIL(3));
    expect(await sendCharacter(game.deps, 10, SIGIL(3))).toEqual(SIGIL(3));
    expect(game.state.listPage).toBe(2);
    expect(game.state.posts.map(postKey).indexOf("sigil 3")).toBe(10);
    expect((await turnList(game.deps, 1)).page).toBe(1);
  });

  test("that is there already is not clicked: that would take it off", async () => {
    const game = setUp({ posts: [SIGIL(3)] });
    await pickStation(game.deps, SIGIL(3));
    expect(await sendCharacter(game.deps, 0, SIGIL(3))).toEqual(SIGIL(3));
    expect(game.state.clicks).not.toContain("character 0");
  });

  test("is not clicked with another thing picked, or none", async () => {
    const game = setUp();
    await pickStation(game.deps, SIGIL(9));
    for (const isClosed of [false, true]) {
      if (isClosed) {
        game.state.picked = null;
      }
      await expect(
        sendCharacter(game.deps, 0, SIGIL(3))
      ).rejects.toBeInstanceOf(CannotTell);
    }
    expect(game.state.clicks).not.toContain("character 0");
  });

  test("to a place that is full: said, and nobody is taken off", async () => {
    const full = Array.from({ length: 4 }, () => SIGIL(3));
    const game = setUp({ posts: [...full, "none"] });
    await pickStation(game.deps, SIGIL(3));
    await expect(sendCharacter(game.deps, 4, SIGIL(3))).rejects.toThrow(
      "all places there may be taken"
    );
    expect(game.state.posts.map(postKey)).toEqual([
      ...full.map(postKey),
      "none",
    ]);
  });
});
