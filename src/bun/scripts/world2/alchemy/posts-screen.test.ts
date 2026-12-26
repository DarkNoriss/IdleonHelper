// Picking a Sigil, a cauldron or a liquid and sending a character there, on a
// fake Game that answers clicks as the game's code does (#701).

import { describe, expect, test } from "bun:test";
import type { AlchemyPost } from "../../../../types/alchemy";
import { FrozenFrames } from "../../_shared/back-off";
import { CAULDRON_PANELS, LIQUID_PANELS } from "./panels";
import { SIGIL_PANEL, sigilPanel, sigilPoint } from "./pay-to-win-screen";
import {
  CAULDRON_POINTS,
  keepOffPanels,
  LIQUID_POINTS,
  pickStation,
  postKey,
  sendCharacter,
  type Station,
  turnList,
} from "./posts-screen";
import { createAlchemySim, type SimOptions } from "./testing/alchemy-sim";
import { CannotTell, CLAIM_FROM_Y } from "./way-in";

const SIGIL = (sigil: number): Station => ({ at: "sigil", sigil });
const known = (least: number) => ({ least, most: least });

/** Without `keepOffPanels`: what is picked must be right by itself. */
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

  test("near the daily gift bar with Sigils 16 to 18 only", () => {
    const isNear = ({ x, y }: { x: number; y: number }) =>
      x > 143 && x < 275 && y >= CLAIM_FROM_Y;
    expect([...CAULDRON_POINTS, ...LIQUID_POINTS].filter(isNear)).toEqual([]);
    const sigils = Array.from({ length: 24 }, (_, sigil) => sigil);
    expect(sigils.filter((sigil) => isNear(sigilPoint(sigil)))).toEqual([
      15, 16, 17,
    ]);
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

  // The point of the second one lies on BREW, DECANT or a box of the first.
  const OVER = [
    ["cauldron", 0, 2, "brew"],
    ["cauldron", 3, 2, "box"],
    ["liquid", 3, 2, "decant"],
    ["liquid", 1, 2, "box"],
  ] as const;
  const stationAt = (at: "cauldron" | "liquid", i: number): Station =>
    at === "cauldron" ? { at, cauldron: i } : { at, liquid: i };

  test.each(OVER)(
    "a title covered for one look, with the closing click lost: %s %d before %d, no %s",
    async (at, first, second) => {
      let covers = 0;
      const isClosing = (clicks: string[]) =>
        clicks.filter((one) => one === `${at} ${first}`).length === 2;
      const game = setUp({
        loses: (click, nth) => click === `${at} ${first}` && nth === 2,
        covered: (read, { clicks }) =>
          read === at && isClosing(clicks) && covers++ === 0,
      });
      await pickStation(game.deps, stationAt(at, first));
      await pickStation(game.deps, stationAt(at, second));
      expect(covers).toBeGreaterThan(0);
      expect(pickedIn(game)).toBe(`${at} ${second}`);
      expect(game.state.poured).toEqual([]);
      expect(game.state.clicks).not.toContain("place");
    }
  );

  test.each(OVER)(
    "a title that stays covered: %s %d before %d, nothing more is clicked",
    async (at, first, second) => {
      let isCovered = false;
      const game = setUp({ covered: (read) => isCovered && read === at });
      await pickStation(game.deps, stationAt(at, first));
      isCovered = true;
      const before = game.state.clicks.length;
      await expect(
        pickStation(game.deps, stationAt(at, second))
      ).rejects.toBeInstanceOf(CannotTell);
      expect(game.state.clicks.length).toBe(before);
    }
  );

  test.each(OVER)(
    "%s %d, then a click at the point of %d: held back from the %s",
    async (at, first, second, what) => {
      let isCovered = false;
      const game = setUp({ covered: (read) => isCovered && read === at });
      const { game: guarded } = keepOffPanels(game.deps);
      const point = (at === "cauldron" ? CAULDRON_POINTS : LIQUID_POINTS)[
        second
      ]!;
      await pickStation(game.deps, stationAt(at, first));
      const before = game.state.clicks.length;
      for (isCovered of [false, true]) {
        await expect(guarded.click(point)).rejects.toBeInstanceOf(CannotTell);
        await expect(
          guarded.drag({ x: 10, y: 10 }, point)
        ).rejects.toBeInstanceOf(CannotTell);
      }
      expect(game.state.clicks.length).toBe(before);
      // What it is held back from, on this fake Game.
      await game.deps.game.click(point);
      expect(game.state.poured).toEqual([what]);
    }
  );

  test.each(OVER)(
    "clicks on %s %d that land late, before %d is wanted: never on the %s",
    async (at, first, second) => {
      const name = `${at} ${first}`;
      // The first is the pick, the next two are the closing click; then the
      // pick itself is the one that is late.
      for (const lateAt of [2, 1]) {
        for (const more of [100, 200, 400, 1000, 2000]) {
          for (const keepsOrder of [true, false]) {
            const game = setUp({
              keepsOrder,
              late: (click, nth) =>
                click === name && nth === lateAt
                  ? 3600
                  : click === name && nth === lateAt + 1
                    ? more
                    : 0,
            });
            for (const one of [first, second]) {
              await pickStation(game.deps, stationAt(at, one)).catch(
                (error: unknown) => {
                  expect(error).toBeInstanceOf(CannotTell);
                }
              );
            }
            expect(game.state.poured).toEqual([]);
            if (keepsOrder) {
              expect(pickedIn(game)).toBe(`${at} ${second}`);
            }
          }
        }
      }
    }
  );

  test("the same Frame twice is one look, and one that stays ends it", async () => {
    let isStale = false;
    const game = setUp({ isFrozen: () => isStale });
    await pickStation(game.deps, stationAt("cauldron", 0));
    isStale = true;
    const before = game.state.clicks.length;
    await expect(
      pickStation(game.deps, stationAt("cauldron", 2))
    ).rejects.toBeInstanceOf(FrozenFrames);
    await expect(
      keepOffPanels(game.deps).game.click(CAULDRON_POINTS[1]!)
    ).rejects.toBeInstanceOf(FrozenFrames);
    expect(game.state.clicks.length).toBe(before);
  });

  test("the ways to click that are not checked throw", async () => {
    const { game } = keepOffPanels(setUp().deps);
    const point = CAULDRON_POINTS[0]!;
    await expect(game.clickAll([point])).rejects.toThrow("is checked");
    await expect(game.clickWhenSeen({ image: "ui/codex" })).rejects.toThrow(
      "is checked"
    );
    await expect(game.dragFor(point, point, 100)).rejects.toThrow("is checked");
  });

  test("held back from nothing when no panel is over it", async () => {
    const game = setUp();
    const deps = keepOffPanels(game.deps);
    for (const i of [0, 1, 2, 3, 1, 0, 2, 0, 3, 2, 1, 3, 0]) {
      await pickStation(deps, stationAt("cauldron", i));
      expect(pickedIn(game)).toBe(`cauldron ${i}`);
    }
  });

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
    // The third one after the tab was left, as one could still be on its way.
    expect(at).toHaveLength(3);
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
    expect(await sendCharacter(game.deps, 10, "none", SIGIL(3))).toEqual({
      post: SIGIL(3),
      clicks: 1,
    });
    expect(game.state.listPage).toBe(2);
    expect(game.state.posts.map(postKey).indexOf("sigil 3")).toBe(10);
    expect((await turnList(game.deps, 1)).page).toBe(1);
  });

  test("that is there already is not clicked: that would take it off", async () => {
    const game = setUp({ posts: [SIGIL(3)] });
    await pickStation(game.deps, SIGIL(3));
    expect(await sendCharacter(game.deps, 0, "none", SIGIL(3))).toEqual({
      post: SIGIL(3),
      clicks: 0,
    });
    expect(game.state.clicks).not.toContain("character 0");
  });

  test("that the list has elsewhere than expected is not clicked", async () => {
    const game = setUp({ posts: [SIGIL(5)] });
    await pickStation(game.deps, SIGIL(3));
    expect(await sendCharacter(game.deps, 0, "none", SIGIL(3))).toEqual({
      post: SIGIL(5),
      clicks: 0,
    });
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
        sendCharacter(game.deps, 0, "none", SIGIL(3))
      ).rejects.toBeInstanceOf(CannotTell);
    }
    expect(game.state.clicks).not.toContain("character 0");
  });

  test("to a place that is full: said, and nobody is taken off", async () => {
    const full = Array.from({ length: 4 }, () => SIGIL(3));
    const game = setUp({ posts: [...full, "none"] });
    await pickStation(game.deps, SIGIL(3));
    await expect(sendCharacter(game.deps, 4, "none", SIGIL(3))).rejects.toThrow(
      "all places there may be taken"
    );
    expect(game.state.posts.map(postKey)).toEqual([
      ...full.map(postKey),
      "none",
    ]);
  });
});
