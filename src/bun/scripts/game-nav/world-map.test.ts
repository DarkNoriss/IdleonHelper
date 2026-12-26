import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import type { Game, Target, WaitOptions } from "../../game/game";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../utils/cancellation-token";
import { createFakeGame } from "../_shared/testing/fake-game";
import { findTownLabel } from "./world-7-town";
import { closePanels, GAME_MENU } from "./world-map";

const LOOK_MS = 100;

afterEach(() => {
  setSystemTime();
});

type Screen = "map" | "panel" | "menu";

/**
 * A game where each Escape shows `lateMs` after it was sent, or never when it
 * is lost, on a clock that only the looks move. Escape closes a panel or the
 * menu, and opens the menu when neither is there.
 */
const createSlowGame = (
  start: Screen,
  escapes: { lateMs?: number; lost?: boolean }[] = []
) => {
  let screen = start;
  let now = Date.now();
  let sent = 0;
  const due: number[] = [];
  setSystemTime(now);

  const look = () => {
    now += LOOK_MS;
    setSystemTime(now);
    while (due[0] !== undefined && due[0] <= now) {
      due.shift();
      screen = screen === "map" ? "menu" : "map";
    }
    return screen === "menu" ? [{ x: 887, y: 327 }] : [];
  };
  const fake = createFakeGame((target) =>
    target.image === GAME_MENU.image ? look() : []
  );
  const game: Game = {
    ...fake.game,
    waitFor: (async (target: Target, options?: WaitOptions) => {
      const end = now + (options?.timeoutMs ?? 5000);
      for (;;) {
        const seen = await fake.game.look(target);
        if (seen.length > 0 || now >= end) {
          return seen;
        }
      }
    }) as Game["waitFor"],
    key: async (...args) => {
      await fake.game.key(...args);
      const { lateMs = 0, lost = false } = escapes[sent++] ?? {};
      if (!lost) {
        due.push(now + lateMs);
      }
    },
  };
  return {
    game,
    escapes: () => sent,
    /** What is on screen once every Escape has shown. */
    settled: () => {
      while (due.length > 0) {
        look();
      }
      return screen;
    },
  };
};

const run = async (slow: ReturnType<typeof createSlowGame>) => {
  const lines: { level: string; msg: string }[] = [];
  const isClosed = await closePanels(
    slow.game,
    createCancellationToken(),
    (level, msg) => lines.push({ level, msg })
  );
  return {
    isClosed,
    lines,
    escapes: slow.escapes(),
    screen: slow.settled(),
  };
};

const OPENED = {
  level: "info",
  msg: "close the game menu — the Escape opened it: no panel was open",
};

describe("closePanels", () => {
  test("a panel is open: one Escape, and no menu", async () => {
    expect(await run(createSlowGame("panel"))).toEqual({
      isClosed: true,
      lines: [],
      escapes: 1,
      screen: "map",
    });
  });

  test("no panel is open and the menu shows a second late (#526): it is closed", async () => {
    expect(await run(createSlowGame("map", [{ lateMs: 1000 }]))).toEqual({
      isClosed: true,
      lines: [OPENED],
      escapes: 2,
      screen: "map",
    });
  });

  test("the menu closes a second late: no Escape that would open it again", async () => {
    expect(await run(createSlowGame("map", [{}, { lateMs: 1000 }]))).toEqual({
      isClosed: true,
      lines: [OPENED],
      escapes: 2,
      screen: "map",
    });
  });

  test("the Escape that closes the menu is lost: it is sent again", async () => {
    expect(await run(createSlowGame("map", [{}, { lost: true }]))).toEqual({
      isClosed: true,
      lines: [OPENED],
      escapes: 3,
      screen: "map",
    });
  });

  test("the menu was left open and closes late: one Escape, not taken for a new menu", async () => {
    expect(await run(createSlowGame("menu", [{ lateMs: 1000 }]))).toEqual({
      isClosed: true,
      lines: [
        { level: "info", msg: "close the game menu — it was open already" },
      ],
      escapes: 1,
      screen: "map",
    });
  });

  const lost = { lost: true };
  test.each([
    ["was open already", "menu", [lost, lost, lost]],
    ["was opened by the first Escape", "map", [{}, lost, lost, lost]],
  ] as const)(
    "a menu that %s takes no Escape: 3 of them, then a warning, and the caller is told",
    async (_how, start, sent) => {
      const { isClosed, lines, escapes } = await run(
        createSlowGame(start, [...sent])
      );

      expect(isClosed).toBe(false);
      expect(escapes).toBe(sent.length);
      expect(lines.at(-1)).toEqual({
        level: "warn",
        msg: "the game menu is still open after 3 Escapes",
      });
    }
  );

  test("a cancelled Run stops the wait for the menu to close", async () => {
    const token = createCancellationToken();
    const slow = createSlowGame("menu", [{ lost: true }]);
    let looksAfterEscape = 0;
    const game: Game = {
      ...slow.game,
      look: (async (target: Target) => {
        if (slow.escapes() > 0) {
          looksAfterEscape++;
          token.cancel();
        }
        return slow.game.look(target);
      }) as Game["look"],
    };
    const closing = closePanels(game, token, () => {});

    expect(await closing.catch((error: unknown) => error)).toBeInstanceOf(
      OperationCancelledError
    );
    expect(looksAfterEscape).toBe(1);
    expect(slow.escapes()).toBe(1);
  });
});

describe("the way to a label in the World 7 town", () => {
  test("ends at a game menu that does not close: no walk and no TELEPORT", async () => {
    const lost = { lost: true };
    const slow = createSlowGame("menu", [lost, lost, lost]);
    const inputs: string[] = [];
    const game: Game = {
      ...slow.game,
      click: async () => void inputs.push("click"),
      clickWhenSeen: async () => {
        inputs.push("clickWhenSeen");
        return null;
      },
    };

    expect(
      await findTownLabel(game, createCancellationToken(), () => {}, {
        walks: true,
      })
    ).toBe("the game menu did not close: close it in the game");
    expect(inputs).toEqual([]);
    expect(slow.escapes()).toBe(3);
  });
});
