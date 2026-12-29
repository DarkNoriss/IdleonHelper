// AUTO by hand (#818): the whole Script on a small game with an AUTO button, a
// world map and a game menu, and the real `closePanels`. Time moves with each
// look and wait.

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import type { Game, Target } from "../../../game/game";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { logger } from "../../../utils/logger";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";
import { GAME_MENU, MAP_BUTTON } from "../../game-nav/world-map";
import { Key } from "../../keys";
import autoDebug from "./auto";

const LOOK_MS = 50;
const AUTO_BUTTON = { x: 443, y: 540 };

let now = 0;
let logs: string[] = [];
const pass = (ms: number) => {
  now += ms;
  setSystemTime(now);
};
beforeEach(() => {
  now = Date.now();
  logs = [];
  spyOn(globalThis, "setTimeout").mockImplementation(((
    done: () => void,
    ms = 0
  ) => {
    pass(ms);
    queueMicrotask(done);
    return 0;
  }) as never);
  spyOn(logger, "log").mockImplementation((msg) => {
    logs.push(String(msg));
  });
});
afterEach(() => {
  mock.restore();
  setSystemTime();
});

type Setup = {
  auto?: "on" | "off";
  over?: "map" | "menu" | null;
  /** What lies over the game stays there. */
  stays?: boolean;
  isInView?: boolean;
  takesClicks?: boolean;
  /** How long the button goes on showing what it was after a click. */
  showsMs?: number;
  cancelOnClick?: boolean;
};

const setUp = ({
  auto = "off",
  over = null,
  stays = false,
  isInView = true,
  takesClicks = true,
  showsMs = 0,
  cancelOnClick = false,
}: Setup = {}) => {
  const token = createCancellationToken();
  const state = { auto, over };
  let shown = { auto, from: 0 };
  const button = () => (now >= shown.from ? state.auto : shown.auto);
  const sees = ({ image }: Target) => {
    const isSeen =
      image === GAME_MENU.image
        ? state.over === "menu"
        : image === MAP_BUTTON.image ||
          (isInView && image === `ui/auto/auto_${button()}`);
    return isSeen ? [AUTO_BUTTON] : [];
  };
  const fake = createFakeGame(sees, undefined, () => ({
    text: state.over === "map" ? "CurrentMap:ShimmerfinGrove" : "",
    places: [],
  }));
  const game: Game = {
    ...fake.game,
    look: (async (targets: never, options?: never) => {
      pass(LOOK_MS);
      return fake.game.look(targets, options);
    }) as Game["look"],
    readText: async (request, options) => {
      pass(LOOK_MS);
      return fake.game.readText(request, options);
    },
    key: async (key, options) => {
      await fake.game.key(key, options);
      if (key === Key.ESCAPE && !stays) {
        state.over = state.over === null ? "menu" : null;
      }
    },
    click: async (point, options) => {
      await fake.game.click(point, options);
      if (takesClicks) {
        shown = { auto: state.auto, from: now + showsMs };
        state.auto = state.auto === "on" ? "off" : "on";
      }
      if (cancelOnClick) {
        token.cancel();
      }
    },
  };
  return {
    state,
    calls: fake.calls,
    clicks: () => fake.calls.filter(({ op }) => op === "click"),
    run: (...args: unknown[]) =>
      autoDebug.run({
        token,
        game,
        save: { latest: () => null, waitForNewer: async () => null },
        args,
        onExit: noExit,
      }),
  };
};

describe("AUTO by hand", () => {
  test.each([
    ["on", "off", "on", 1, "AUTO was off, is on now"],
    ["on", "on", "on", 0, "AUTO was on already"],
    ["off", "on", "off", 1, "AUTO was on, is off now"],
    ["off", "off", "off", 0, "AUTO was off already"],
    ["toggle", "off", "on", 1, "AUTO was off, is on now"],
    ["toggle", "on", "off", 1, "AUTO was on, is off now"],
  ] as const)(
    "%s with AUTO %s: it is %s after %i click(s)",
    async (mode, was, is, clicks, said) => {
      const t = setUp({ auto: was });
      await t.run(mode);
      expect(t.state).toEqual({ auto: is, over: null });
      expect(t.clicks()).toEqual(
        Array.from({ length: clicks }, () => ({
          op: "click",
          point: AUTO_BUTTON,
          options: undefined,
        }))
      );
      expect(logs).toContain(said);
    }
  );

  test("a button that shows the change late gets no second click", async () => {
    const t = setUp({ showsMs: 1800 });
    await t.run("on");
    expect(t.state.auto).toBe("on");
    expect(t.clicks()).toHaveLength(1);
  });

  test("a click that does nothing ends it by name, with no second one", async () => {
    const t = setUp({ takesClicks: false });
    await expect(t.run("on")).rejects.toThrow(
      "AUTO could not be turned on: 1 click did not show"
    );
    expect(t.clicks()).toHaveLength(1);
  });

  test("a button that is not in view ends it by name, with no click", async () => {
    const t = setUp({ isInView: false });
    await expect(t.run("toggle")).rejects.toThrow("auto button not visible");
    expect(t.clicks()).toEqual([]);
  });

  test.each(["map", "menu"] as const)(
    "an open %s is closed first",
    async (over) => {
      const t = setUp({ over });
      await t.run("on");
      expect(t.state).toEqual({ auto: "on", over: null });
      expect(t.clicks()).toHaveLength(1);
    }
  );

  test.each([
    ["map", "the world map is still open"],
    ["menu", "the game menu is still open"],
  ] as const)(
    "a %s that does not close ends it: AUTO gets no click",
    async (over, said) => {
      const t = setUp({ over, stays: true });
      await expect(t.run("on")).rejects.toThrow(said);
      expect(t.clicks()).toEqual([]);
    }
  );

  test.each([[[]], [["ON"]], [["auto"]], [[true]], [["on", "off"]]])(
    "the arguments %j are refused before anything is looked at",
    async (args) => {
      const t = setUp();
      await expect(t.run(...args)).rejects.toThrow(
        'needs one argument: "on", "off" or "toggle"'
      );
      expect(t.calls).toEqual([]);
    }
  );

  test("a stop after the click ends the wait", async () => {
    const t = setUp({ showsMs: 1800, cancelOnClick: true });
    await expect(t.run("on")).rejects.toThrow(OperationCancelledError);
    expect(t.clicks()).toHaveLength(1);
  });

  test("nothing but a person starts it, and it never starts over", () => {
    expect(autoDebug.recurring).toBe(false);
    for (const mode of ["on", "off", "toggle"]) {
      expect(autoDebug.isAuto?.([mode])).toBe(false);
      expect(autoDebug.startsOver?.([mode])).toBe(false);
    }
  });
});
