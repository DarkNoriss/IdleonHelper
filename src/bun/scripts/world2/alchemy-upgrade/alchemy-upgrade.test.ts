import { describe, expect, test } from "bun:test";
import type { HsvMatcher, Point, Target } from "../../../game/game";
import { bindSave, noSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";
import alchemyUpgrade from "./alchemy-upgrade";

const PATH = "ui/map/world-2/alchemy";

const uiMatcher: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 1 },
  upper: { h: 192, s: 255, v: 255 },
};
const bubbleMatcher: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};

const brewingScreen = (bubbles: Record<string, Point[]>) => (t: Target) => {
  switch (t.image) {
    case `${PATH}/brewing_bg`:
      return [{ x: 1, y: 1 }];
    case `${PATH}/arrow_down`:
      return [{ x: 100, y: 500 }];
    case `${PATH}/arrow_up`:
      return [
        { x: 600, y: 80 },
        { x: 100, y: 80 },
        { x: 450, y: 80 },
        { x: 300, y: 80 },
      ];
    case `${PATH}/upgrade`:
      return [{ x: 400, y: 400 }];
    default:
      return bubbles[t.image] ?? [];
  }
};

const run = (
  game: ReturnType<typeof createFakeGame>["game"],
  selections: {
    power?: string[];
    quicc?: string[];
    highIq?: string[];
    kazam?: string[];
  }
) =>
  alchemyUpgrade.run({
    onExit: noExit,
    token: createCancellationToken(),
    game,
    save: bindSave(noSave, createCancellationToken()),
    args: [{ power: [], quicc: [], highIq: [], kazam: [], ...selections }, 60],
  });

describe("alchemy upgrade", () => {
  test("resets columns to page 1, then bursts a bubble seen in its cauldron's column", async () => {
    const fake = createFakeGame(
      brewingScreen({ "bubbles/power-a": [{ x: 50, y: 300 }] })
    );

    await run(fake.game, { power: ["bubbles/power-a"] });

    expect(fake.calls.slice(1)).toEqual([
      {
        op: "waitFor",
        targets: {
          target: { image: `${PATH}/arrow_down`, matcher: uiMatcher },
        },
        options: undefined,
      },
      {
        op: "click",
        point: { x: 100, y: 500 },
        options: { interval: 5, holdTime: 5, times: 7 },
      },
      {
        op: "waitFor",
        targets: { target: { image: `${PATH}/arrow_up`, matcher: uiMatcher } },
        options: undefined,
      },
      {
        op: "look",
        targets: {
          "bubbles/power-a": {
            image: "bubbles/power-a",
            matcher: bubbleMatcher,
            region: { x: 0, y: 0, width: 200, height: 100_000 },
          },
        },
        options: undefined,
      },
      { op: "click", point: { x: 50, y: 300 }, options: undefined },
      {
        op: "clickWhenSeen",
        target: { image: `${PATH}/upgrade`, matcher: uiMatcher },
        options: { click: { interval: 5, holdTime: 5, times: 100 } },
      },
      { op: "key", args: [0x1b] },
    ]);
  });

  test("scrolls an unresolved column up by its own up arrow, paired by x order", async () => {
    const token = createCancellationToken();
    let bubbleLooks = 0;
    const screen = brewingScreen({});
    const fake = createFakeGame((t) => {
      if (t.image === "bubbles/missing" && ++bubbleLooks === 2) {
        token.cancel(); // seen enough: stop before the remaining scrolls
      }
      return screen(t);
    });

    await expect(
      alchemyUpgrade.run({
        onExit: noExit,
        token,
        game: fake.game,
        save: bindSave(noSave, token),
        args: [
          { power: [], quicc: [], highIq: ["bubbles/missing"], kazam: [] },
          60,
        ],
      })
    ).rejects.toThrow("cancelled");

    const firstScroll = fake.calls.find(
      (c) => c.op === "click" && c.point.y === 80
    );
    expect(firstScroll).toEqual({
      op: "click",
      point: { x: 450, y: 80 },
      options: { interval: 5, holdTime: 5 },
    });
    const looks = fake.calls.filter((c) => c.op === "look").slice(1);
    expect(looks[0]?.op === "look" && looks[0].targets).toEqual({
      "bubbles/missing": {
        image: "bubbles/missing",
        matcher: bubbleMatcher,
        region: { x: 385, y: 0, width: 185, height: 100_000 },
      },
    });
  });
});
