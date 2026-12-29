// A world map that stays open on Escape (#810), over the way to the Research
// screen, with the real `closePanels`: a Run sees it closed before it looks for
// the desk, walks or clicks. Time moves with each look and wait.

import {
  afterEach,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { townOf } from "../../../../shared/world-map/maps";
import type {
  Game,
  LookOptions,
  Target,
  WaitOptions,
} from "../../../game/game";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { runContext } from "../../../utils/run-context";
import { createFakeGame } from "../../_shared/testing/fake-game";
import {
  closePanels,
  MAP_BUTTON,
  WorldMapOpen,
} from "../../game-nav/world-map";
import { Key } from "../../keys";
import { visitResearch } from "./visit";

const LOOK_MS = 50;
/** The game shows its menu late: up to 556 ms (#526). */
const MENU_SHOWS_MS = 556;
const TOWN = townOf(7);
const DESK = { x: 190, y: 130 };

let now = 0;
const pass = (ms: number) => {
  now += ms;
  setSystemTime(now);
};
beforeEach(() => {
  now = Date.now();
  // The waits inside `closePanels`.
  spyOn(globalThis, "setTimeout").mockImplementation(((
    done: () => void,
    ms = 0
  ) => {
    pass(ms);
    queueMicrotask(done);
    return 0;
  }) as never);
});
afterEach(() => {
  mock.restore();
  setSystemTime();
});

type Screen = "town" | "map" | "menu" | "research";

/** `title`: how the open world map reads for this character. */
const setUp = ({
  start = "town" as Screen,
  title = "CurrentMap:Shim?erfinGrove",
  hasDesk = true,
  mapCloses = true,
  /** What Escape does to the open world map; "late": it closes it just before
   *  the click on MAP, which opens it again a moment later; "too late": the
   *  click closes it, and the Escape then opens the game menu; "on its own": the
   *  world map closed by itself right before the Escape. */
  escape = "ignored" as
    | "ignored"
    | "closes"
    | "late"
    | "too late"
    | "on its own",
  hasMapButton = true,
  /** The game menu stays open once AUTO was seen to. */
  menuStays = false,
} = {}) => {
  let screen = start;
  /** What shows only later. */
  let next: { at: number; screen: Screen } | null = null;
  const shown = (): Screen => {
    if (next !== null && now >= next.at) {
      menus += next.screen === "menu" ? 1 : 0;
      ({ screen } = next);
      next = null;
    }
    return screen;
  };
  let menus = 0;
  /** Input sent while the world map lay over the game, but for what closes it. */
  const underMap: string[] = [];
  const sees = ({ image }: Target) => {
    const isSeen =
      image === MAP_BUTTON.image
        ? hasMapButton && screen !== "research"
        : image.endsWith("change_server")
          ? shown() === "menu"
          : image.endsWith("desk_left")
            ? screen === "town" && hasDesk
            : image.endsWith("research/exit")
              ? screen === "research"
              : image.endsWith("auto_off");
    return isSeen ? [DESK] : [];
  };
  const fake = createFakeGame(sees, undefined, () => {
    pass(LOOK_MS);
    return { text: shown() === "map" ? title : "?", places: [] };
  });
  const savedFrames: string[] = [];
  const look = (async (targets: never, options?: LookOptions) => {
    pass(LOOK_MS);
    if (options?.saveFrameTo !== undefined) {
      savedFrames.push(options.saveFrameTo);
    }
    return fake.game.look(targets);
  }) as Game["look"];
  const game: Game = {
    ...fake.game,
    look,
    waitFor: (async (target: Target, options?: WaitOptions) => {
      const end = now + (options?.timeoutMs ?? 5000);
      for (;;) {
        const seen = await look(target);
        if (seen.length > 0 || now >= end) {
          return seen;
        }
      }
    }) as Game["waitFor"],
    clickWhenSeen: async (target) => {
      if (!hasMapButton) {
        return null;
      }
      await fake.game.clickWhenSeen(target);
      if (screen === "map" && escape === "late") {
        screen = "town";
        next = { at: now + 2 * LOOK_MS, screen: "map" };
      } else if (screen === "map" && escape === "too late") {
        screen = "town";
        next = { at: now + MENU_SHOWS_MS, screen: "menu" };
      } else if (screen !== "map") {
        screen = "map";
      } else if (mapCloses) {
        screen = "town";
      }
      return { point: DESK, score: 1 };
    },
    click: async (point) => {
      await fake.game.click(point);
      if (screen === "map") {
        underMap.push("click");
      } else if (screen === "town") {
        screen = "research";
      }
    },
    key: async (key) => {
      await fake.game.key(key);
      if (key !== Key.ESCAPE) {
        if (screen === "map") {
          underMap.push("key");
        }
      } else if (screen !== "map") {
        menus += screen === "town" ? 1 : 0;
        screen = screen === "town" ? "menu" : "town";
      } else if (escape === "closes") {
        screen = "town";
      } else if (escape === "on its own") {
        screen = "town";
        next = { at: now + MENU_SHOWS_MS, screen: "menu" };
      }
    },
  };
  const logs: string[] = [];
  const log = (level: string, msg: string) =>
    void logs.push(`${level}: ${msg}`);
  const startedAt = now;
  let openedAfterMs = 0;
  let mapClosedAfterMs: number | null = null;
  const escapes = () =>
    fake.calls.filter(
      (call) => call.op === "key" && call.args[0] === Key.ESCAPE
    ).length;
  const mapClicks = () =>
    fake.calls.filter(({ op }) => op === "clickWhenSeen").length;
  return {
    clear: () => closePanels(game, createCancellationToken(), log),
    /** Input sent, and how often the game menu came up. */
    sent: () => ({ escapes: escapes(), mapClicks: mapClicks(), menus }),
    logs,
    underMap,
    savedFrames: () => savedFrames,
    screen: () => screen,
    openedAfterMs: () => openedAfterMs,
    mapClosedAfterMs: () => mapClosedAfterMs,
    walks: () =>
      fake.calls.filter(
        (call) => call.op === "key" && call.args[0] === Key.LEFT
      ).length,
    go: () =>
      visitResearch(
        {
          game,
          log,
          wait: async (ms) => pass(ms),
          now: () => now,
          keepFrame: async () => {},
          clearScreen: async () => {
            const isClear = await closePanels(
              game,
              createCancellationToken(),
              log
            );
            mapClosedAfterMs ??= now - startedAt;
            const isWorking = logs.some((line) => line.includes("AUTO is"));
            return isClear && !(menuStays && isWorking);
          },
        },
        {
          whereabouts: {
            currentMap: TOWN,
            killsLeft: [],
            killsLeftOfAll: [],
            petParkOpen: true,
            owlPerchOpen: true,
            oasisOpen: true,
            equinoxOpen: true,
            holeOpen: true,
            riftOpen: true,
            carriesTeleportBane: false,
            isInForm: false,
          },
        },
        async () => {
          openedAfterMs = now - startedAt;
        }
      ),
  };
};

test.each([
  ["does not tell the place", "CurrentMap:Shim?erfinGrove"],
  ["tells it", "CurrentMap:ShimmerfinGrove"],
])(
  "a world map that %s is closed before the desk is looked for",
  async (_what, title) => {
    const run = setUp({ title });
    await run.go();
    expect(run.openedAfterMs()).toBeGreaterThan(0);
    expect(run.underMap).toEqual([]);
    expect(run.walks()).toBe(0);
    expect(run.screen()).toBe("town");
  }
);

test("a world map open at the start is closed first, once", async () => {
  const run = setUp({ start: "map", title: "CurrentMap:ShimmerfinGrove" });
  await run.go();
  expect(run.logs[0]).toBe("info: close the world map: it is open");
  expect(run.mapClosedAfterMs()).toBeLessThan(4000);
  expect(run.underMap).toEqual([]);
  expect(run.screen()).toBe("town");
});

test("a Run that fails leaves no world map open", async () => {
  const run = setUp({ hasDesk: false });
  await expect(run.go()).rejects.toThrow("the Research screen did not open");
  expect(run.underMap).toEqual([]);
  expect(run.screen()).toBe("town");
  expect(run.logs).toContain("info: close the world map: it is open");
});

test("a world map that nothing closes ends the Run by its name, with no walk and no click", async () => {
  const run = setUp({ start: "map", mapCloses: false });
  await expect(run.go()).rejects.toBeInstanceOf(WorldMapOpen);
  expect(run.sent()).toEqual({ escapes: 3, mapClicks: 3, menus: 0 });
  expect(run.underMap).toEqual([]);
  expect(run.walks()).toBe(0);
});

test("a game menu that stays open: the desk is not looked for", async () => {
  const run = setUp({
    title: "CurrentMap:ShimmerfinGrove",
    menuStays: true,
  });
  await expect(run.go()).rejects.toThrow("the game menu is still open");
  expect(run.openedAfterMs()).toBe(0);
  expect(run.walks()).toBe(0);
});

test("a world map that takes Escape: one Escape, no click on MAP, no game menu", async () => {
  const run = setUp({ start: "map", escape: "closes" });
  expect(await run.clear()).toBe(true);
  expect(run.sent()).toEqual({ escapes: 1, mapClicks: 0, menus: 0 });
  expect(run.screen()).toBe("town");
});

test("a world map that ignores Escape: a click on MAP, and no more", async () => {
  const run = setUp({ start: "map" });
  expect(await run.clear()).toBe(true);
  expect(run.sent()).toEqual({ escapes: 1, mapClicks: 1, menus: 0 });
  expect(run.screen()).toBe("town");
});

test.each([
  ["an Escape on a world map that had closed by itself", "on its own", 0],
  ["an Escape that shows after the click on MAP", "too late", 1],
] as const)(
  "%s opens the game menu late: it is closed too",
  async (_what, escape, mapClicks) => {
    const run = setUp({ start: "map", escape });
    expect(await run.clear()).toBe(true);
    expect(run.sent()).toEqual({ escapes: 2, mapClicks, menus: 1 });
    expect(run.screen()).toBe("town");
  }
);

test("a world map that stays keeps a Frame, once a Run", async () => {
  const dir = mkdtempSync(join(tmpdir(), "world-map-"));
  try {
    const run = setUp({ start: "map", mapCloses: false });
    await runContext.run(
      {
        runId: "one",
        scriptId: "any",
        scriptName: "Any",
        startedAt: 0,
        keptFrameDir: () => dir,
      },
      async () => {
        await expect(run.clear()).rejects.toBeInstanceOf(WorldMapOpen);
        await expect(run.clear()).rejects.toBeInstanceOf(WorldMapOpen);
      }
    );
    expect(run.savedFrames()).toEqual([join(dir, "world-map-stays-000.png")]);
    expect(run.logs.join("\n")).toContain("Kept Frame world-map-stays-000.png");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a world map that Escape closed late and MAP opened again is not taken for closed", async () => {
  const run = setUp({ start: "map", escape: "late" });
  await expect(run.clear()).rejects.toBeInstanceOf(WorldMapOpen);
  expect(run.sent()).toEqual({ escapes: 1, mapClicks: 1, menus: 0 });
});

test("a world map that stays with MAP not in view: only Escapes, and the log says so", async () => {
  const run = setUp({ start: "map", hasMapButton: false });
  await expect(run.clear()).rejects.toBeInstanceOf(WorldMapOpen);
  expect(run.sent()).toEqual({ escapes: 3, mapClicks: 0, menus: 0 });
  expect(run.logs.join("\n")).toContain("MAP is not in view");
  expect(run.logs.join("\n")).not.toContain("click MAP");
});
