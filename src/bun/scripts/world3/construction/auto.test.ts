import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseConstructionSave } from "../../../../parsers/construction-save";
import { highestLevels } from "../../../../shared/construction/buildings";
import type { ConstructionCycleSummary } from "../../../../shared/construction/cycle-summary";
import {
  ALL_JOBS,
  type ConstructionSwitches,
} from "../../../../shared/construction/due";
import type { CogBoardGoal } from "../../../../shared/construction/goal";
import { constructionCogs } from "../../../../shared/construction/rules";
import { GEM_SHOP } from "../../../../shared/construction/testing/sample";
import type { RawJson } from "../../../../types/raw-json";
import type {
  BoardLaying,
  ConstructionAutoState,
} from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import type { WorkEnd } from "../../define-script";
import { runConstructionAuto } from "./auto";
import { afterJob, lookJob, orderJob } from "./auto-look";
import { createAutoMemory } from "./auto-memory";
import { createCogMemory } from "./cog-memory";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const OFF: ConstructionSwitches = {
  buildings: false,
  flags: false,
  trash: false,
  board: false,
  collect: false,
};

/** The Sample Save of an account with one Jewel Cog left today. `played` makes
 *  the game data of one Save another than that of the next. */
const savedAt = (played: number, data: Record<string, unknown> = {}): RawJson =>
  ({
    ...sampleSave,
    data: {
      ...sampleSave.data,
      ...GEM_SHOP,
      OptLacc: Array.from({ length: 701 }, (_, i) =>
        i === 414 ? 4 : i === 311 ? "n" : 0
      ),
      PlayedOn: played,
      ...data,
    },
  }) as unknown as RawJson;

const world = (
  options: Partial<CogsOptions> & {
    first?: RawJson | null;
    /** The first Save since the app started. */
    isFirstSave?: boolean;
    fromCache?: boolean;
    goal?: CogBoardGoal;
    prints?: NonNullable<CogsOptions["laid"]>["prints"];
  } = {}
) => {
  const {
    first = savedAt(1),
    isFirstSave = false,
    fromCache = false,
    goal = "auto",
    prints,
    ...others
  } = options;
  const saved = parseConstructionSave(first ?? savedAt(1))!;
  const highest = highestLevels(saved).map(({ atLeast }) => atLeast);
  const run = createCogsSim({
    save: null,
    at: "world",
    tab: "buildings",
    laid: { save: saved, layout: constructionCogs(saved).layout, prints },
    locked: Object.fromEntries(
      [...saved.board, ...saved.sideColumns].flatMap(
        ({ open, slot, filled }) =>
          open === false ? [[slot, filled ?? 0]] : []
      )
    ),
    flags: saved.flags.filter((flag) => typeof flag === "number"),
    waiting: saved.makers.map(({ waiting }) => waiting ?? 0),
    jewelCogsLeft: 1,
    refill: 11,
    buildings: {
      towers: saved.buildings.map(({ level, progress, unpaid }) => ({
        level: level ?? 0,
        built: (level ?? 0) + (unpaid ? 1 : 0),
        progress: progress ?? 0,
      })),
      slots: saved.buildSlots.map((one) =>
        typeof one === "number" ? one : -1
      ),
      salts: [0, 0, 0, 0, 0, 0],
      highest,
      trimmed: 1,
    },
    ...others,
  });
  const { deps } = run;
  let latest = first;
  let receivedAt = deps.now();
  deps.save = {
    latest: () =>
      latest === null
        ? null
        : ({
            save: latest,
            receivedAt,
            lastUpdated: receivedAt,
            fromCache,
          } as never),
    waitForNewer: () => {
      throw new Error("it waited for a Save");
    },
  };
  const states: ConstructionAutoState[] = [];
  const auto = createAutoMemory((state) => states.push(state));
  if (!isFirstSave) {
    auto.isNewSave(1);
  }
  const memory = createCogMemory();
  const kept: ConstructionCycleSummary[] = [];
  const layings: BoardLaying[] = [];
  let trimmedSeen: number | null = null;
  const asked: string[] = [];
  const clicksAtLook: number[] = [];
  const play = (
    switches: ConstructionSwitches = ALL_JOBS,
    sessionId = "session",
    jobs?: string[],
    others: Partial<Parameters<typeof runConstructionAuto>[0]> = {}
  ) =>
    runConstructionAuto({
      ...run.deps,
      jobs,
      auto,
      memory,
      trimmed: {
        count: () => trimmedSeen,
        saw: (count) => {
          trimmedSeen = count;
        },
      },
      sessionId,
      settings: { goal, switches, hunt: false },
      look: async (request) => {
        asked.push("look");
        clicksAtLook.push(run.screen.clicks.length);
        return lookJob({ ...request, steps: 400 });
      },
      order: async (request) => {
        asked.push("order");
        return orderJob(request);
      },
      after: async (request) => afterJob(request),
      untouched: () => null,
      keepUntouched: () => {},
      publish: (laying) => layings.push(laying),
      onExit: () => () => {},
      rest: deps.wait,
      keep: (summary) => kept.push(summary),
      ...others,
    });
  return {
    ...run,
    auto,
    memory,
    kept,
    layings,
    asked,
    clicksAtLook,
    states,
    play,
    playOnly: (...jobs: string[]) => play(ALL_JOBS, "session", jobs),
    /** Minutes from now until it comes back. */
    minutesTo: ({ nextRunAt }: { nextRunAt: number }) =>
      (nextRunAt - deps.now()) / MINUTE,
    pass: async (ms: number) => {
      await deps.wait(ms);
    },
    newSave: (save: RawJson | null) => {
      latest = save;
      receivedAt = deps.now();
    },
  };
};
const failed = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why: expect.stringContaining(why),
  mayTryAgain,
});
const said = ({ logs }: { logs: string[] }) => logs.join("\n");
const kinds = (did: readonly string[]): string[] => [
  ...new Set(did.map((one) => one.split(" ")[0]!)),
];

const FULL = 1e30;
const flagU = JSON.parse(sampleSave.data.FlagU as string) as number[];
const fullIn = (...slots: number[]) =>
  savedAt(1, {
    FlagU: JSON.stringify(
      flagU.map((filled, slot) => (slots.includes(slot) ? FULL : filled))
    ),
  });
const lockedNow = (...full: number[]) =>
  Object.fromEntries(
    flagU.flatMap((filled, slot) =>
      filled === -11 ? [] : [[slot, full.includes(slot) ? FULL : filled]]
    )
  );

describe("a look", () => {
  test("nothing due: no input, one line, no summary, again in an hour", async () => {
    const run = world();
    const end = await run.play({ ...OFF, flags: true });
    expect(end.work).toEqual({
      kind: "nothingDue",
      why: expect.stringContaining("Flags: the Flags still fill"),
    });
    expect(run.screen.clicks).toEqual([]);
    expect(run.logs).toHaveLength(1);
    expect(said(run)).toContain("nothing due: Buildings: you do this");
    expect(run.kept).toEqual([]);
    expect(run.minutesTo(end)).toBe(60);
    expect(run.states.at(-1)).toMatchObject({
      running: null,
      failure: null,
      next: { why: "look", jobs: "all" },
    });
  });

  test("with every job the player's it stays, and looks each hour", async () => {
    const run = world();
    expect(run.minutesTo(await run.play(OFF))).toBe(60);
    expect(run.screen.clicks).toEqual([]);
  });

  test("no Save: again in 5 minutes", async () => {
    const run = world({ first: null });
    const end = await run.play();
    expect(run.minutesTo(end)).toBe(5);
    expect(end.work).toEqual(failed("no Save yet"));
    expect(run.screen.clicks).toEqual([]);
  });

  test("a Save from the cache: nothing is done before one of now", async () => {
    const run = world({ fromCache: true });
    const end = await run.play();
    expect(run.minutesTo(end)).toBe(1);
    expect(end.work).toEqual(failed("from before the app started"));
    // Nor does it tell that nothing is due.
    expect((await run.play({ ...OFF, flags: true })).work).toEqual(
      failed("from before the app started")
    );
    expect(run.screen.clicks).toEqual([]);
    expect(run.kept).toEqual([]);
  });
});

describe("a Construction Cycle", () => {
  test("does every due job in order, planned before the first click", async () => {
    const run = world();
    const end = await run.play();
    expect(end.work).toEqual({ kind: "done" });
    expect(run.kept).toHaveLength(1);
    const [summary] = run.kept;
    expect(summary).toMatchObject({
      ended: "done",
      why: null,
      asked: "all",
      jobs: ["buildings", "trash", "board", "collect"],
      failed: [],
    });
    expect(run.clicksAtLook[0]).toBe(0);
    expect(run.screen.did[0]).toStartWith("finish ");
    expect(kinds(run.cogs.did)).toEqual(["trash", "drag", "jewel", "cog"]);
    expect(run.screen.at).toBe("world");
    expect(run.cogs.switches.trash).toBe(false);
    // 60 minutes at least, and 4 hours at most.
    expect(run.minutesTo(end)).toBeGreaterThanOrEqual(60);
    expect(run.minutesTo(end)).toBeLessThanOrEqual(240);
  });

  test("its summary says what it did, and names no character", async () => {
    const run = world();
    await run.play();
    const summary = run.kept[0]!;
    const count = (what: string) =>
      run.cogs.did.filter((one) => one.startsWith(what)).length;
    expect(summary.trashed).toBe(count("trash"));
    expect(summary.drags).toBe(count("drag"));
    expect(summary.collected.jewel).toBe(1);
    expect(summary.collected.byMaker.reduce((a, b) => a + b)).toBe(
      count("cog")
    );
    // The places kept free: two days of Small cogs, and 4.
    expect(summary.freeSpares).toBeLessThanOrEqual(8);
    expect(summary.finished.length).toBeGreaterThan(0);
    expect(summary.flags).toHaveLength(4);
    expect(summary.screen).not.toBeNull();
    const { before, after, planned, untouched } = summary.rates!;
    expect(untouched).toEqual(before);
    expect(after!.flaggyRate).toBeCloseTo(planned.flaggyRate, -3);
    // The next Cog slot is more than a year away, so the build rate leads.
    expect(summary.weights!.flaggyRate).toBe(0.05);
    expect(summary.measured!.next!.days).toBeGreaterThan(365);
    expect(after!.buildRate).toBeGreaterThan(before.buildRate);
    expect(JSON.stringify(summary)).not.toContain("Player_");
  });

  test("a Cog the plan uses is not trashed", async () => {
    const run = world();
    await run.play();
    const dragged = run.cogs.did
      .filter((one) => one.startsWith("drag "))
      .flatMap((one) => one.slice(5).split(" to ").map(Number));
    const trashed = run.cogs.did
      .filter((one) => one.startsWith("trash "))
      .map((one) => Number(one.slice(6)));
    // Each drag takes a Cog from where one lies.
    expect(run.cogs.did).not.toContain("drag of nothing");
    expect(trashed.length).toBeGreaterThan(0);
    expect(trashed.some((place) => dragged[0] === place)).toBe(false);
  });

  test("switched off, a job is left; trash still keeps what the plan uses", async () => {
    const run = world();
    await run.play({ ...ALL_JOBS, board: false, buildings: false });
    expect(run.screen.did).toEqual([]);
    expect(kinds(run.cogs.did)).toEqual(["trash", "jewel", "cog"]);
  });

  test("the next Cycle does not lay again what is laid", async () => {
    const run = world();
    await run.play();
    const drags = run.cogs.did.filter((one) => one.startsWith("drag")).length;
    await run.pass(5 * HOUR);
    // Still the old Save: the app knows better.
    await run.play();
    expect(run.cogs.did.filter((one) => one.startsWith("drag"))).toHaveLength(
      drags
    );
  });
});

describe("after a start of the app", () => {
  test("nothing is trashed until the game data is another", async () => {
    const run = world({ isFirstSave: true });
    const { work } = await run.play({ ...OFF, trash: true });
    expect(work).toEqual(failed("Trash: it waits for a Save"));
    expect(run.cogs.did).toEqual([]);
    expect(said(run)).toContain("a Save that shows where the Cogs lie");
    await run.pass(HOUR);
    run.newSave(savedAt(2));
    await run.play({ ...OFF, trash: true });
    expect(kinds(run.cogs.did)).toEqual(["trash"]);
  });
});

describe("a job that fails", () => {
  test("the others go on; it comes back alone after 5 minutes, then 10", async () => {
    let isBroken = true;
    const run = world({
      loses: (click) => isBroken && click.startsWith("building "),
    });
    const end = await run.play();
    expect(run.kept[0]).toMatchObject({
      ended: "failed",
      failed: ["buildings"],
      jobs: ["buildings", "trash", "board", "collect"],
    });
    expect(run.screen.at).toBe("world");
    expect(run.minutesTo(end)).toBe(5);
    expect(end.work).toEqual(failed("Buildings: "));
    expect(end.jobs).toBeUndefined();

    await run.pass(5 * MINUTE);
    const did = run.cogs.did.length;
    const again = await run.play();
    expect(run.kept[1]).toMatchObject({
      asked: ["buildings"],
      jobs: ["buildings"],
    });
    expect(run.cogs.did).toHaveLength(did);
    // What it says of its work is of the Buildings only.
    expect(again.jobs).toEqual(["buildings"]);
    expect(run.minutesTo(again)).toBe(10);

    await run.pass(10 * MINUTE);
    isBroken = false;
    const well = await run.play();
    expect(run.kept[2]).toMatchObject({ ended: "done", failed: [] });
    expect(run.minutesTo(well)).toBeGreaterThan(30);
  });

  test("Construction does not open: every due job comes back", async () => {
    const run = world({ loses: (click) => click === "construction" });
    const end = await run.play();
    expect(run.kept[0]).toMatchObject({
      ended: "failed",
      jobs: [],
      failed: ["buildings", "trash", "board", "collect"],
    });
    expect(end.work).toEqual(failed("Trash: "));
    expect(run.minutesTo(end)).toBe(5);
  });

  test("trash does not read off: opened anew once, and then nothing is done", async () => {
    const run = world({ covered: (read) => read === "switch trash" });
    await run.play();
    expect(run.cogs.did).toEqual([]);
    expect(
      run.screen.clicks.filter((click) => click === "construction")
    ).toHaveLength(2);
    expect(run.kept[0]).toMatchObject({
      ended: "failed",
      drags: 0,
      trashed: 0,
      finished: [],
      jobs: [],
      failed: ["buildings", "trash", "board", "collect"],
    });
    expect(run.screen.did).toEqual([]);
    expect(run.screen.at).toBe("world");
  });

  test("Construction open with trash on: trash goes off before the first job", async () => {
    const run = world({
      at: "construction",
      tab: "cogs",
      switches: { trash: true },
    });
    await run.play({ ...OFF, buildings: true });
    expect(run.screen.clicks.slice(0, 3)).toEqual([
      "lava",
      "switch trash",
      "tab buildings",
    ]);
    expect(run.kept[0]).toMatchObject({ ended: "done" });
  });

  test("opened anew after a failed job, trash is read off again first", async () => {
    const run = world({ loses: (click) => click.startsWith("building ") });
    await run.play();
    const { clicks } = run.screen;
    const anew = clicks.lastIndexOf("construction");
    expect(anew).toBeGreaterThan(clicks.indexOf("construction"));
    expect(clicks[anew + 1]).toBe("tab cogs");
  });
});

describe("the daily gift bar", () => {
  test("a board that would need a drag at it is not begun; the others go on", async () => {
    // Its plan for this goal has such a drag.
    const run = world({ giftBar: true, goal: "flags" });
    const end = await run.play();
    expect(run.screen.clicks).not.toContain("gift");
    expect(run.kept[0]).toMatchObject({
      failed: ["board"],
      why: expect.stringContaining("daily gift bar"),
      drags: 0,
      collected: { jewel: 1 },
    });
    expect(run.kept[0]!.rates!.after).not.toBeNull();
    expect(run.memory.pending()).toBeNull();
    expect(run.minutesTo(end)).toBe(5);
  });
});

describe("a Cog board that is not what the rules say", () => {
  const BOARD = { ...OFF, board: true };

  test("no Cog moves, it comes back in 6 minutes, and it is no failure", async () => {
    const run = world({ prints: (_, value) => value * 1.5 });
    const end = await run.play(BOARD);
    expect(run.cogs.did).toEqual([]);
    expect(run.kept[0]).toMatchObject({ ended: "done", failed: [], drags: 0 });
    expect(run.kept[0]!.off.length).toBeGreaterThan(0);
    expect(run.layings.at(-1)!.off.length).toBeGreaterThan(0);
    // The board is not laid for all that.
    expect(end.work).toEqual(failed("no Cog is moved before a Save"));
    expect(run.minutesTo(end)).toBe(6);
    expect(run.states.at(-1)!.next).toMatchObject({
      jobs: ["board"],
      why: "newerSave",
    });

    // No newer Save yet: another look, with no input.
    await run.pass(6 * MINUTE);
    const clicks = run.screen.clicks.length;
    expect(run.minutesTo(await run.play(BOARD))).toBe(6);
    expect(run.screen.clicks).toHaveLength(clicks);

    // It shows the Cogs where they should lie, so the formula is off.
    await run.pass(6 * MINUTE);
    run.newSave(savedAt(2));
    expect((await run.play(BOARD)).work).toEqual(
      failed("until Construction Auto is started again", false)
    );
    expect(run.states.at(-1)!.formulaOff).not.toBeNull();
    expect(run.screen.clicks).toHaveLength(clicks);

    // Started again, it tries anew.
    await run.play(BOARD, "another session");
    expect(run.screen.clicks.length).toBeGreaterThan(clicks);
  });

  test("drags that do nothing twice over are a failure", async () => {
    const run = world({ drags: () => "lost" });
    await run.play(BOARD);
    expect(run.kept[0]).toMatchObject({ ended: "done", drags: 0, lost: 3 });
    await run.pass(6 * MINUTE);
    run.newSave(savedAt(2));
    const end = await run.play(BOARD);
    expect(run.kept[1]).toMatchObject({ ended: "failed", failed: ["board"] });
    expect(run.minutesTo(end)).toBe(5);
  });
});

describe("a stop", () => {
  test("ends it where it is, with a summary and no next time", async () => {
    let isStopped = false;
    const run = world({
      onClick: (click) => {
        expect(isStopped).toBe(false);
        if (click === "tab cogs") {
          isStopped = true;
          throw new OperationCancelledError();
        }
      },
    });
    await expect(run.play()).rejects.toBeInstanceOf(OperationCancelledError);
    expect(run.kept[0]).toMatchObject({ ended: "stopped" });
    expect(isStopped).toBe(true);
    expect(run.states.at(-1)).toMatchObject({ running: null, next: null });
  });
});

describe("full Flags", () => {
  test("their Cog slots open, and the plan made before counts on them", async () => {
    const run = world({ first: fullIn(116), locked: lockedNow(116) });
    await run.play();
    expect(run.cogs.did).toContain("open 116");
    expect(run.kept[0]).toMatchObject({ ended: "done", failed: [] });
    expect(run.kept[0]!.opened).toHaveLength(1);
    expect(run.asked.filter((ask) => ask === "look")).toHaveLength(1);
  });

  test("one more opens than it counted on: it plans again", async () => {
    const run = world({ first: fullIn(116), locked: lockedNow(116, 117) });
    await run.play();
    expect(run.kept[0]!.opened).toHaveLength(2);
    expect(run.asked.filter((ask) => ask === "look")).toHaveLength(2);
    expect(run.kept[0]).toMatchObject({ ended: "done" });
  });
});

describe("Frozen Frames", () => {
  test("no more input after a few clicks that changed nothing in the Frame", async () => {
    const run = world();
    let isFrozen = false;
    const { readSlots, click } = run.deps.game;
    run.deps.game = {
      ...run.deps.game,
      readSlots: async (request) => ({
        ...(await readSlots(request)),
        frame: isFrozen ? "same" : String(Math.random()),
      }),
      click: async (point) => {
        if (run.screen.at === "construction") {
          isFrozen = true;
        }
        await click(point);
      },
    };
    const end = await run.play();
    expect(run.kept[0]).toMatchObject({ ended: "frozen" });
    const inside = run.screen.clicks.slice(
      run.screen.clicks.indexOf("construction") + 1
    );
    expect(inside.length).toBeLessThanOrEqual(5);
    expect(end.work).toEqual(failed("Frozen Frames"));
    expect(run.minutesTo(end)).toBe(1);
  });
});

describe("how its work ended", () => {
  test("a job the Save does not tell of was not done, whatever else was", async () => {
    const run = world({ isFirstSave: true });
    const { work } = await run.play();
    expect(run.kept[0]).toMatchObject({ ended: "done", failed: [] });
    expect(run.kept[0]!.finished.length).toBeGreaterThan(0);
    expect(work).toEqual(failed("Trash: it waits for a Save"));
  });

  test("nothing that could be planned is a failure", async () => {
    const run = world();
    const { work } = await run.play(
      { ...OFF, board: true },
      "session",
      undefined,
      {
        look: async (request) => ({
          ...lookJob({ ...request, steps: 1 }),
          plan: { failed: "no memory" },
        }),
      }
    );
    expect(work).toEqual(failed("nothing could be planned"));
    expect(run.screen.clicks).toEqual([]);
  });

  test("nor does a planning thread that fails tell what is due", async () => {
    const run = world();
    const { work } = await run.play(ALL_JOBS, "session", undefined, {
      look: async () => {
        throw new Error("no worker");
      },
    });
    expect(work).toEqual(failed("no worker"));
  });

  test("Construction that stays open after the last job is a failure", async () => {
    const run = world({ loses: (click) => click === "close" });
    const { work } = await run.play({ ...OFF, buildings: true });
    expect(run.kept[0]).toMatchObject({ ended: "failed", failed: [] });
    expect(work).toEqual(failed("close Construction"));
  });

  test("Jewel Cogs are not done when the places to keep free are not known", async () => {
    const run = world({ first: savedAt(1, { Sushi: "" }) });
    const { work } = await run.playOnly("jewelCogs");
    expect(run.cogs.did).toEqual([]);
    expect(work).toEqual(failed("nothing was collected"));
  });

  test("a trashing that broke off is not to be tried again that day", async () => {
    const run = world({ loses: (click) => click.startsWith("point") });
    const { work } = await run.play({ ...OFF, trash: true });
    expect(run.kept[0]).toMatchObject({ jobs: ["trash"], failed: ["trash"] });
    expect(work).toEqual(failed("Trash: ", false));
  });

  /** Trash stops reading once it was switched off after the first click on a
   *  Cog, until Construction is opened anew. */
  const trashUnreadableAfter = (isFirstClickLost: boolean) => {
    let phase: "before" | "clicked" | "off" | "covered" | "anew" = "before";
    return world({
      loses: (click) => isFirstClickLost && click.startsWith("point"),
      onClick: (click, cogs) => {
        if (click.startsWith("point") && phase === "before") {
          phase = "clicked";
          if (isFirstClickLost) {
            cogs.page += cogs.page === 1 ? 1 : -1;
          }
        } else if (click === "switch trash" && phase === "clicked") {
          phase = "off";
        } else if (click === "construction" && phase === "covered") {
          phase = "anew";
        }
      },
      covered: (read) => {
        // The next page is looked for.
        if (read === "page" && phase === "off") {
          phase = "covered";
        }
        return read === "switch trash" && phase === "covered";
      },
    });
  };

  test.each([
    ["alone", { ...OFF, trash: true }],
    ["with a board that then waits", { ...OFF, trash: true, board: true }],
  ])(
    "a trashing that broke off and is not taken up again is no success: %s",
    async (_, switches) => {
      const run = trashUnreadableAfter(true);
      const { work } = await run.play(switches);
      expect(said(run)).toContain("Open Construction anew");
      expect(run.cogs.did).toEqual([]);
      // The Cycle itself goes on as it did.
      expect(run.kept[0]).toMatchObject({ ended: "done", failed: [] });
      expect(work).toEqual(failed("Trash: the trashing broke off", false));
    }
  );

  test("nor is one that broke off after some were gone", async () => {
    const run = trashUnreadableAfter(false);
    const { work } = await run.play({ ...OFF, trash: true });
    expect(run.kept[0]!.trashed).toBeGreaterThan(0);
    expect(kinds(run.cogs.did)).toEqual(["trash"]);
    expect(run.cogs.did).toHaveLength(run.kept[0]!.trashed);
    expect(work).toEqual(failed("Trash: the trashing broke off", false));
  });

  test("a doubt about a Cog to trash is not to be tried again that day", async () => {
    const run = world({ covered: (read) => read === "number buildRate" });
    const { work } = await run.play({ ...OFF, trash: true });
    expect(run.cogs.did).toEqual([]);
    expect(run.screen.clicks).not.toContain("switch trash");
    expect(work).toEqual(failed("does not show what the Save says", false));
  });

  test("nor is a doubt that comes after some were gone, and no more goes", async () => {
    let points = 0;
    const run = world({
      loses: (click) => click.startsWith("point") && points > 1,
      onClick: (click, cogs) => {
        // The second click is lost, and another page shows: all that are left
        // are proven anew.
        if (click.startsWith("point") && ++points === 2) {
          cogs.page += cogs.page === 1 ? 1 : -1;
        }
      },
      covered: (read) => points > 1 && read === "number buildRate",
    });
    const { work } = await run.play({ ...OFF, trash: true });
    expect(said(run)).toContain("no more is trashed: ");
    expect(points).toBe(2);
    expect(run.kept[0]).toMatchObject({ trashed: 1, failed: ["trash"] });
    expect(run.cogs.did).toHaveLength(1);
    expect(run.cogs.switches.trash).toBe(false);
    expect(work).toEqual(failed("does not show what the Save says", false));
  });

  test("nor are pages that keep turning while trash is on", async () => {
    const run = world({
      loses: (click) => click.startsWith("point"),
      onClick: (click, cogs) => {
        if (click.startsWith("point")) {
          cogs.page += cogs.page === 1 ? 1 : -1;
        }
      },
    });
    const { work } = await run.play({ ...OFF, trash: true });
    expect(run.cogs.did).toEqual([]);
    expect(run.cogs.switches.trash).toBe(false);
    expect(work).toEqual(failed("of the Spare places shows, not", false));
  });

  test("a freeze during the trashing is no doubt, and nothing goes before a newer Save", async () => {
    const TRASH_ONLY = { ...OFF, trash: true };
    let isFrozen = true;
    const run = world({
      onClick: (click) => {
        if (isFrozen && click.startsWith("point")) {
          throw new FrozenFrames("nothing changes");
        }
      },
    });
    const end = await run.play(TRASH_ONLY);
    expect(run.kept[0]).toMatchObject({ ended: "frozen", trashed: 0 });
    expect(end.work).toEqual(failed("nothing changes"));
    expect(run.minutesTo(end)).toBe(1);

    isFrozen = false;
    await run.pass(MINUTE);
    const again = await run.play(TRASH_ONLY);
    expect(again.work).toEqual(failed("Trash: it waits for a Save"));
    expect(run.cogs.did).toEqual([]);

    await run.pass(HOUR);
    run.newSave(savedAt(2));
    expect((await run.play(TRASH_ONLY)).work).toEqual({ kind: "done" });
    expect(kinds(run.cogs.did)).toEqual(["trash"]);
    expect(run.cogs.did).not.toContain("trash all 15");
    expect(run.cogs.switches.trash).toBe(false);
  });

  test("a Save counts for the trashing when it is from more than 10 seconds after the last change", async () => {
    const TRASH_ONLY = { ...OFF, trash: true };
    let isFrozen = true;
    const run = world({
      onClick: (click) => {
        if (isFrozen && click.startsWith("point")) {
          isFrozen = false;
          throw new FrozenFrames("nothing changes");
        }
      },
    });
    await run.play(TRASH_ONLY);
    const edge = run.memory.shownFrom();
    await run.pass(edge - run.deps.now());
    expect(run.deps.now()).toBe(edge);
    run.newSave(savedAt(2));
    expect((await run.play(TRASH_ONLY)).work).toEqual(
      failed("Trash: it waits for a Save")
    );
    expect(run.cogs.did).toEqual([]);

    await run.pass(1);
    expect(run.deps.now()).toBe(edge + 1);
    run.newSave(savedAt(3));
    expect((await run.play(TRASH_ONLY)).work).toEqual({ kind: "done" });
    expect(kinds(run.cogs.did)).toEqual(["trash"]);
  });

  test("the Jewel Cogs of a day that is over do not say that none is left", async () => {
    const taken = Array.from({ length: 701 }, (_, i) =>
      i === 414 ? 5 : i === 311 ? "n" : 0
    );
    const run = world({
      first: savedAt(1, { OptLacc: taken, CogO: sampleSave.data.CogO }),
      waiting: [0, 0, 0, 0],
    });
    expect((await run.playOnly("jewelCogs")).work.kind).toBe("nothingDue");
    await run.pass(24 * HOUR);
    expect((await run.playOnly("jewelCogs")).work).toEqual(
      failed("the daily reset has passed")
    );
    expect(run.screen.clicks).toEqual([]);
  });
});

describe("a Run for some jobs only", () => {
  test("Buildings alone: no Cog moves, nothing is collected, and the next Cycle comes when it would have", async () => {
    const run = world();
    const full = await run.play({ ...OFF, flags: true });
    const next = run.states.at(-1)!.next;
    await run.pass(10 * MINUTE);
    const end = await run.playOnly("buildings");
    expect(end.work).toEqual({ kind: "done" });
    expect(run.screen.did[0]).toStartWith("finish ");
    expect(run.cogs.did).toEqual([]);
    expect(run.kept[0]).toMatchObject({
      asked: ["buildings"],
      jobs: ["buildings"],
    });
    expect(end.nextRunAt).toBe(full.nextRunAt);
    expect(run.states.at(-1)!.next).toEqual(next);
    expect(run.auto.session().lastCycleAt).toBeNull();

    // It then does all the rest.
    await run.pass(50 * MINUTE);
    await run.play();
    expect(run.kept[1]).toMatchObject({
      asked: "all",
      jobs: expect.arrayContaining(["trash", "board", "collect"]),
    });
  });

  test("before the first Cycle, that one comes at once", async () => {
    const run = world();
    expect(run.minutesTo(await run.playOnly("buildings"))).toBe(0);
    expect(run.states.at(-1)!.next).toMatchObject({ jobs: "all" });
  });

  test("nothing due for them sends no input and says why", async () => {
    const run = world();
    const { work } = await run.playOnly("flags");
    expect(work).toEqual({
      kind: "nothingDue",
      why: "Flags: the Flags still fill",
    });
    expect(run.screen.clicks).toEqual([]);
  });

  test("Jewel Cogs alone: no other Cog is taken, though there is room", async () => {
    const run = world();
    const { work } = await run.playOnly("jewelCogs");
    expect(work).toEqual({ kind: "done" });
    expect(kinds(run.cogs.did)).toEqual(["jewel"]);
    expect(run.screen.did).toEqual([]);
    expect(run.kept[0]).toMatchObject({
      jobs: ["collect"],
      collected: { jewel: 1, byMaker: [0, 0, 0, 0], unknown: 0 },
    });
  });

  test("one that fails changes no plan of the Auto either", async () => {
    let isBroken = false;
    const run = world({
      loses: (click) => isBroken && click.startsWith("building "),
    });
    const full = await run.play({ ...OFF, flags: true });
    isBroken = true;
    await run.pass(10 * MINUTE);
    for (let i = 0; i < 2; i++) {
      const end = await run.playOnly("buildings");
      expect(end.work).toEqual(failed("Buildings: "));
      expect(end.nextRunAt).toBe(full.nextRunAt);
      expect(run.states.at(-1)!.next).toMatchObject({ jobs: "all" });
    }
    const other = await run.playOnly("flags");
    expect(other.nextRunAt).toBe(full.nextRunAt);
  });

  test("after a failed job of the Auto, that one's new try comes as planned, once", async () => {
    let isBroken = true;
    const run = world({
      loses: (click) => isBroken && click.startsWith("building "),
    });
    const first = await run.play({ ...OFF, buildings: true });
    expect(run.minutesTo(first)).toBe(5);
    isBroken = false;
    const asked = await run.playOnly("flags");
    expect(asked.nextRunAt).toBe(first.nextRunAt);
    expect(run.states.at(-1)!.next).toMatchObject({
      jobs: ["buildings"],
      why: "failed",
    });
    await run.pass(5 * MINUTE);
    const again = await run.play({ ...OFF, buildings: true });
    expect(run.kept.at(-1)).toMatchObject({
      asked: ["buildings"],
      ended: "done",
    });
    expect(run.minutesTo(again)).toBeGreaterThan(0);
  });

  test("Frozen Frames leave the plans as they were", async () => {
    const run = world();
    const full = await run.play({ ...OFF, flags: true });
    const end = await run.play(ALL_JOBS, "session", ["buildings"], {
      game: {
        ...run.deps.game,
        click: async () => {
          throw new FrozenFrames("nothing changes");
        },
      },
    });
    expect(end.work).toEqual(failed("nothing changes"));
    expect(end.nextRunAt).toBe(full.nextRunAt);
    expect(run.states.at(-1)!.next).toMatchObject({ jobs: "all" });
  });

  test("the first Run of all that fails does not bring the full Cycle at once", async () => {
    const run = world({ loses: (click) => click.startsWith("building ") });
    const end = await run.playOnly("buildings");
    expect(run.minutesTo(end)).toBe(5);
    expect(run.states.at(-1)!.next).toMatchObject({ jobs: "all" });
  });

  test("Jewel Cogs that stay behind are not done", async () => {
    // Not enough wait for a second one.
    const taken = Array.from({ length: 701 }, (_, i) =>
      i === 414 ? 3 : i === 311 ? "n" : 0
    );
    const run = world({
      first: savedAt(1, { OptLacc: taken }),
      waiting: [0, 0, 0, 6],
      jewelCogsLeft: 2,
      refill: 0,
    });
    const { work } = await run.playOnly("jewelCogs");
    expect(kinds(run.cogs.did)).toEqual(["jewel"]);
    expect(work).toEqual(failed("could not be taken now: 1"));
  });

  test("Jewel Cogs that are left and cannot be taken are not nothing due", async () => {
    const tower = JSON.parse(sampleSave.data.Tower as string) as number[];
    const cogO = JSON.parse(sampleSave.data.CogO as string) as string[];
    for (const [data, why] of [
      // What waits at the Ulti maker.
      [{ Tower: JSON.stringify(tower.with(65, 0)) }, "too few Ulti Cogs wait"],
      [
        {
          CogO: JSON.stringify(
            cogO.map((cog, place) =>
              place >= 108 && place < 228 && cog === "Blank" ? "Cog0A00" : cog
            )
          ),
        },
        "no Spare place is free",
      ],
    ] as const) {
      const run = world({ first: savedAt(1, data) });
      expect((await run.playOnly("jewelCogs")).work).toEqual(failed(why));
      expect(run.screen.clicks).toEqual([]);
    }
  });

  test("Flags alone: a full one opens its Cog slot, and nothing else is done", async () => {
    const run = world({ first: fullIn(116), locked: lockedNow(116) });
    const full = await run.play(OFF);
    await run.pass(10 * MINUTE);
    const end = await run.playOnly("flags");
    expect(end.work).toEqual({ kind: "done" });
    expect(end.nextRunAt).toBe(full.nextRunAt);
    expect(run.kept[0]).toMatchObject({ asked: ["flags"], jobs: ["flags"] });
    expect(run.kept[0]!.opened).toHaveLength(1);
    expect(run.screen.did).toEqual([]);
    expect(run.cogs.did).toContain("open 116");
    for (const other of ["trash", "drag", "jewel", "cog"]) {
      expect(kinds(run.cogs.did)).not.toContain(other);
    }
  });

  test("with trash that does not read off nothing is done, and it may be tried again", async () => {
    const run = world({ covered: (read) => read === "switch trash" });
    const { work } = await run.playOnly("buildings", "jewelCogs");
    expect(run.screen.did).toEqual([]);
    expect(run.cogs.did).toEqual([]);
    expect(run.screen.at).toBe("world");
    expect(run.kept[0]).toMatchObject({ failed: ["buildings", "collect"] });
    expect(work).toEqual(failed("Buildings: "));
  });

  test("a full Cycle that is due by then does not come on top of a failure", async () => {
    let isBroken = true;
    const run = world({
      loses: (click) => isBroken && click.startsWith("building "),
    });
    await run.play({ ...OFF, flags: true });
    await run.pass(2 * HOUR);
    expect(run.minutesTo(await run.playOnly("buildings"))).toBe(5);
    expect(run.states.at(-1)!.next).toMatchObject({
      jobs: "all",
      why: "failed",
    });
    isBroken = false;
    await run.pass(5 * MINUTE);
    // Well done, it holds nothing up.
    expect(run.minutesTo(await run.playOnly("buildings"))).toBe(0);
  });

  test("stopped and played again, the full Cycle still keeps its time", async () => {
    let isStopped = false;
    const run = world({
      onClick: () => {
        if (!isStopped) {
          isStopped = true;
          throw new OperationCancelledError();
        }
      },
    });
    const full = await run.play({ ...OFF, flags: true });
    await expect(run.playOnly("buildings")).rejects.toBeInstanceOf(
      OperationCancelledError
    );
    expect((await run.playOnly("buildings")).nextRunAt).toBe(full.nextRunAt);
  });

  test.each(["trash", "board", "dance", null])(
    "%p cannot be asked for, and nothing is done",
    async (job) => {
      const jobs = job === null ? [] : [job];
      const run = world();
      const { work } = await run.playOnly(...jobs);
      expect(work).toEqual(failed("no Run can be asked for", false));
      expect(run.screen.clicks).toEqual([]);
    }
  );
});
