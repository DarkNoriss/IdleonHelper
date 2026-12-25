// The page of the Spare places (ADR 0084): the game turns two pages on one
// click now and then, also after the first Frame with the right page. The
// times are those of the Recording of 2026-12-25 (#627).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { PAGE_ARROWS } from "./construction-screen";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";
import {
  enterConstruction,
  keepSparePage,
  openSparePage,
  readOnPage,
  TrashStaysOn,
} from "./way-in";

/** Both turns before the first look, as 9 of the 10 recorded ones. */
const TWICE = [0, 0];
/** The recorded late one: the right page on one Frame, the next one after. */
const LATE = [40, 100];
const FRAME_MS = 60;
/** What a Run's log is counted by. */
const WRONG = /page \d of the Spare places shows, not \d/;

const sim = (options: Partial<CogsOptions> = {}) =>
  createCogsSim({ save: null, frameMs: FRAME_MS, ...options });
const arrows = ({ screen }: ReturnType<typeof sim>) =>
  screen.clicks.filter((click) => click.startsWith("page"));
const failure = (run: Promise<unknown>): Promise<Error> =>
  run.then(
    () => new Error("it did not fail"),
    (error: Error) => error
  );

describe("turning to a page", () => {
  test("one click a page, held short", async () => {
    const run = sim({ page: 5 });
    const holds: (number | undefined)[] = [];
    const { click } = run.deps.game;
    run.deps.game.click = (point, options) => {
      holds.push(options?.holdTime);
      return click(point, options);
    };
    await openSparePage(run.deps, 7);
    expect(run.cogs.page).toBe(7);
    expect(arrows(run)).toEqual(["page on", "page on"]);
    expect(holds.every((ms) => ms !== undefined && ms <= 20)).toBe(true);
    expect(run.logs).toEqual([]);
  });

  test.each([
    ["at once", TWICE],
    ["after the right page was read", LATE],
    ["in a stall", [900, 1000]],
  ])("a page that turns twice %s is turned back", async (_, turns) => {
    const run = sim({ page: 5, turns: (nth) => (nth === 1 ? turns : [0]) });
    await openSparePage(run.deps, 6);
    await run.deps.wait(5000);
    expect(run.cogs.page).toBe(6);
    expect(arrows(run)).toEqual(["page on", "page back"]);
    expect(run.logs.join()).toMatch(/page 7 .*6/);
  });

  test("a Frame that stays the same is no second look", async () => {
    // The game stalls on the right page, and turns once more after that.
    const run = sim({
      page: 5,
      turns: (nth) => (nth === 1 ? [0, 1500] : [0]),
    });
    const { readSlots } = run.deps.game;
    run.deps.game.readSlots = async (request) => {
      const isStalled = arrows(run).length === 1 && run.cogs.page === 6;
      const frame = isStalled ? "stalled" : String(run.deps.now());
      return { ...(await readSlots(request)), frame };
    };
    await openSparePage(run.deps, 6);
    expect(run.cogs.page).toBe(6);
    expect(arrows(run)).toEqual(["page on", "page back"]);
  });

  test("always two at once: it stops, and names both pages", async () => {
    const run = sim({ page: 5, turns: () => TWICE });
    expect((await failure(openSparePage(run.deps, 6))).message).toMatch(
      /page 6 of the Spare places.*page [57]/
    );
    expect(arrows(run).length).toBeLessThanOrEqual(8);
    // Each wrong page has its line, the last one too.
    expect(run.logs.filter((line) => WRONG.test(line))).toHaveLength(
      arrows(run).length
    );
  });

  test("a page that does not read is never the wanted one", async () => {
    let reads = 0;
    const run = sim({
      page: 6,
      covered: (read) => read === "page" && ++reads > 1,
    });
    expect((await failure(openSparePage(run.deps, 6))).message).toContain(
      "does not read"
    );
  });

  test.each([true, null])(
    "no arrow is clicked while trash does not read off (%p)",
    async (trash) => {
      const run = sim({
        switches: { trash: trash === true },
        covered: (read) => trash === null && read === "switch trash",
      });
      expect(await failure(openSparePage(run.deps, 2))).toBeInstanceOf(
        TrashStaysOn
      );
      expect(run.screen.clicks).toEqual([]);
    }
  );
});

test("what is read on another page does not count", async () => {
  const run = sim({ page: 6 });
  const pages: number[] = [];
  const seen = await readOnPage(run.deps, 6, async () => {
    pages.push(run.cogs.page);
    if (pages.length === 1) {
      run.cogs.page = 7;
    }
    return pages.length;
  });
  expect(seen).toBe(2);
  expect(pages).toEqual([6, 6]);
  expect(run.logs).toEqual([
    "info: page 7 of the Spare places shows, not 6: turn back",
  ]);
});

test("a wrong page at the last read before input is turned back, and logged", async () => {
  const run = sim({ page: 6 });
  await keepSparePage(run.deps, 6);
  expect(run.logs).toEqual([]);
  run.cogs.page = 7;
  await keepSparePage(run.deps, 6);
  expect(run.cogs.page).toBe(6);
  expect(run.logs).toEqual([
    "info: page 7 of the Spare places shows, not 6: turn back",
  ]);
});

describe("into Construction", () => {
  const opened = ({ screen }: ReturnType<typeof sim>) =>
    screen.clicks.filter((click) => click === "construction").length;

  test("the Cogs tab with trash read off comes first", async () => {
    const run = sim({ at: "world", tab: "buildings" });
    await enterConstruction(run.deps);
    expect(run.screen.tab).toBe("cogs");
    expect(run.screen.clicks.at(-1)).toBe("tab cogs");
    expect(run.logs).toEqual(["info: trash reads off"]);
  });

  test("open already with trash on: trash is switched off before all else", async () => {
    const run = sim({ switches: { trash: true, shelf: true } });
    await enterConstruction(run.deps);
    expect(run.screen.clicks).toEqual(["lava", "switch trash"]);
    expect(run.cogs.switches.trash).toBe(false);
    expect(run.logs).toEqual([
      "info: trash read on, was switched off, and reads off now",
    ]);
  });

  test("trash that does not read off: opened once more", async () => {
    let isBroken = true;
    const run = sim({
      switches: { trash: true },
      covered: (read) => isBroken && read === "switch trash",
      onClick: (click) => {
        isBroken &&= click !== "close";
      },
    });
    await enterConstruction(run.deps);
    expect(opened(run)).toBe(1);
    expect(run.screen.at).toBe("construction");
    expect(run.logs).toHaveLength(2);
    expect(run.logs[0]).toStartWith("warn: ");
    expect(run.logs[1]).toStartWith("info: trash read");
  });

  test("and still not: Construction is closed, and it says so", async () => {
    const run = sim({ covered: (read) => read === "switch trash" });
    expect(await failure(enterConstruction(run.deps))).toBeInstanceOf(
      TrashStaysOn
    );
    expect(opened(run)).toBe(1);
    expect(run.screen.at).toBe("world");
    expect(run.logs.at(-1)).toStartWith("error: ");
    expect(run.logs.at(-1)).toContain("nothing is done");
    expect(run.logs.join("\n")).not.toContain("info: trash");
  });
});

describe.skipIf(!hasBackend())("the recorded late turn, on its Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());

  test("page 6 on one Frame is not taken for page 6", async () => {
    const run = sim();
    let now = 0;
    /** The Frames by when they came after the click, in ms. */
    let frames: [from: number, frame: string][] = [
      [0, "cogs-left-late-turn-1"],
    ];
    const clicks: (typeof PAGE_ARROWS)["on"][] = [];
    const deps = {
      ...run.deps,
      now: () => now,
      wait: async (ms: number) => {
        now += ms;
      },
      game: {
        ...run.deps.game,
        readSlots: async (
          ...args: Parameters<typeof run.deps.game.readSlots>
        ) => {
          const [, frame] = frames.findLast(([from]) => from <= now)!;
          // Of the panel's switches these cut Frames have nothing.
          const isSwitch = args[0].region.width === 4;
          const read = isSwitch
            ? await run.deps.game.readSlots(...args)
            : await createFrameGame(
                backend,
                join(import.meta.dir, `frames/${frame}.png`)
              ).readSlots(...args);
          now += FRAME_MS;
          return { ...read, frame: String(now) };
        },
        click: async (point: { x: number; y: number }) => {
          clicks.push(point as (typeof clicks)[number]);
          frames =
            point.x === PAGE_ARROWS.on.x
              ? [
                  [now, "cogs-left-late-turn-1"],
                  [now + 40, "cogs-left-late-turn-2"],
                  [now + 100, "cogs-left-late-turn-3"],
                ]
              : [[now, "cogs-left-page-6"]];
        },
      },
    };
    await openSparePage(deps, 6);
    expect(clicks).toEqual([PAGE_ARROWS.on, PAGE_ARROWS.back] as never);
  });
});
