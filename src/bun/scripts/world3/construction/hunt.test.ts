import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { parseConstructionSave } from "../../../../parsers/construction-save";
import { highestLevels } from "../../../../shared/construction/buildings";
import type { ConstructionCycleSummary } from "../../../../shared/construction/cycle-summary";
import {
  ALL_JOBS,
  CONSTRUCTION_JOBS,
} from "../../../../shared/construction/due";
import {
  constructionCogs,
  EMPTY,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import type { ConstructionSettings } from "../../../../shared/construction/settings";
import { GEM_SHOP } from "../../../../shared/construction/testing/sample";
import { trashable } from "../../../../shared/construction/trash-list";
import type { DueListState } from "../../../../shared/due-list";
import type { RawJson } from "../../../../types/raw-json";
import type {
  ConstructionHuntState,
  QueueItem,
  QueueSnapshot,
  ScriptMap,
} from "../../../../types/scripts";
import { createDueList } from "../../../due-list/due-list";
import { type DueRow, summaryLine } from "../../../due-list/entry";
import { stateWith } from "../../../due-list/testing/facts";
import type { RawEntry } from "../../../due-list/work-out";
import type { Game } from "../../../game/game";
import { openGameRun } from "../../../game/game-run";
import { createQueueEngine, type QueueEngineDeps } from "../../../queue/engine";
import { createSaveHolder } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import type {
  AutoResult,
  ExitCleanup,
  ScriptDescriptor,
} from "../../define-script";
import { runConstructionAuto } from "./auto";
import { afterJob, lookJob, orderJob } from "./auto-look";
import { createAutoMemory } from "./auto-memory";
import { createCogMemory } from "./cog-memory";
import { type HuntResult, runCogHunt } from "./hunt";
import type { HuntLook } from "./hunt-look";
import { createHuntMemory, isHuntQueued } from "./hunt-memory";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";

const MINUTE = 60_000;
const SETTINGS: ConstructionSettings = {
  goal: "auto",
  switches: ALL_JOBS,
  hunt: true,
};
/** A weak Ulti Cog: the next Save shows it as Surplus. */
const NEW_COG = { name: "Cog3A00", numbers: { a: 13_000 } };

const HUNT_ITEM: Pick<QueueItem, "scriptId" | "args"> = {
  scriptId: "world3.construction.construction",
  args: ["hunt", SETTINGS],
};

type Data = Record<string, unknown>;

const optLacc = (jewelCogsTaken: number): number[] =>
  Array.from({ length: 701 }, (_, i) =>
    i === 414 ? jewelCogsTaken : i === 311 ? ("n" as never) : 0
  );
const savedAt = (played: number, data: Data = {}): RawJson =>
  ({
    ...sampleSave,
    data: {
      ...sampleSave.data,
      ...GEM_SHOP,
      OptLacc: optLacc(4),
      PlayedOn: played,
      ...data,
    },
  }) as unknown as RawJson;

type SimOptions = Partial<CogsOptions> & {
  prints?: NonNullable<CogsOptions["laid"]>["prints"];
};

/** The hunt over many Saves: each new one has the Cogs where they lie in the
 *  simulated game then, on one clock. */
const world = ({
  beforeLook = async () => {},
  edit = (look) => look,
  isGoodBoard = false,
  sim = {},
}: {
  /** No plan gains anything, so the plan uses only what lies on the board. */
  isGoodBoard?: boolean;
  /** While the hunt plans, and Construction Auto too. */
  beforeLook?: (of: "hunt" | "auto") => Promise<void>;
  edit?: (look: HuntLook) => HuntLook;
  sim?: SimOptions;
} = {}) => {
  let played = 1;
  let raw = savedAt(played);
  let offset = 0;
  const start = (jewelCogsLeft: number) => {
    const saved = parseConstructionSave(raw)!;
    const { prints, ...others } = sim;
    return createCogsSim({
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
      jewelCogsLeft,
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
        highest: highestLevels(saved).map(({ atLeast }) => atLeast),
        trimmed: 1,
      },
      ...others,
    });
  };
  let run = start(1);
  const now = () => offset + run.deps.now();
  let receivedAt = now();

  const states: ConstructionHuntState[] = [];
  const hunt = createHuntMemory((state) => states.push(state));
  const auto = createAutoMemory();
  auto.isNewSave(1);
  const memory = createCogMemory();
  const kept: ConstructionCycleSummary[] = [];
  const cleanups = new Set<ExitCleanup>();
  const common = () => ({
    ...run.deps,
    now,
    save: {
      latest: () =>
        ({
          save: raw,
          receivedAt,
          lastUpdated: receivedAt,
          fromCache: false,
        }) as never,
      waitForNewer: () => {
        throw new Error("it waited for a Save");
      },
    },
    auto,
    memory,
    trimmed: { count: () => null, saw: () => {} },
    order: async (request: Parameters<typeof orderJob>[0]) => orderJob(request),
    after: async (request: Parameters<typeof afterJob>[0]) => afterJob(request),
    untouched: () => null,
    keepUntouched: () => {},
    publish: () => {},
    onExit: (cleanup: ExitCleanup) => {
      cleanups.add(cleanup);
      return () => cleanups.delete(cleanup);
    },
    rest: run.deps.wait,
    keep: (summary: ConstructionCycleSummary) => kept.push(summary),
  });

  return {
    hunt,
    memory,
    kept,
    states,
    cleanups,
    now,
    get sim() {
      return run;
    },
    did: () => run.cogs.did,
    play: (
      settings: ConstructionSettings = SETTINGS,
      { isByHand = false, isQueued = true, sessionId = "hunt" } = {}
    ) =>
      runCogHunt({
        ...common(),
        hunt,
        sessionId,
        settings,
        isByHand,
        isQueued,
        look: async (request) => {
          await beforeLook("hunt");
          const look = lookJob({
            ...request,
            ask: "look",
            now: null,
            steps: 400,
          });
          const account = constructionCogs(request.save);
          let { plan } = look;
          if (plan === null || "failed" in plan) {
            throw new Error("no plan");
          }
          if (isGoodBoard) {
            plan = {
              ...plan,
              drags: [],
              gain: 0,
              trashable: trashable(request.save, account, []),
            };
          }
          const places = plan.trashable.filter(
            (place) => !account.cogs[account.layout[place]!]!.small
          );
          // The other goals' plans have a test of their own.
          return edit({
            ...look,
            plan,
            lists: (["auto", "flags"] as const).map((goal) => ({
              goal,
              places,
            })),
          });
        },
      }),
    playAuto: (
      settings: ConstructionSettings,
      {
        isHunting = false,
        jobs,
        queue = () => (isHunting ? [HUNT_ITEM] : []),
      }: {
        isHunting?: boolean;
        jobs?: string[];
        queue?: () => readonly Pick<QueueItem, "scriptId" | "args">[];
      } = {}
    ) =>
      runConstructionAuto({
        ...common(),
        sessionId: "auto",
        settings,
        jobs,
        look: async (request) => {
          await beforeLook("auto");
          return lookJob({ ...request, steps: 400 });
        },
        isHunting: () => hunt.isOn(queue()),
        whileCogsMove: hunt.whileCogsMove,
      }),
    pass: (ms: number) => run.deps.wait(ms),
    /** The game writes a Save, 5 minutes on, and the app gets it. */
    newSave: async (): Promise<void> => {
      await run.deps.wait(5 * MINUTE);
      const data = (raw as unknown as { data: Data }).data;
      const names = JSON.parse(data.CogO as string) as string[];
      const numbers = JSON.parse(data.CogM as string) as Data;
      const { layout } = run.laid!.board;
      const nextNames = names.map((_, place) => {
        const id = layout[place]!;
        return id === EMPTY ? "Blank" : names[id]!;
      });
      const nextNumbers: Data = {};
      for (const [place] of names.entries()) {
        const id = layout[place]!;
        if (id !== EMPTY && numbers[id] !== undefined) {
          nextNumbers[place] = numbers[id];
        }
      }
      for (const [spare, seen] of run.cogs.spares.entries()) {
        const place = SPARE_FROM + spare;
        if (seen !== "empty" && layout[place] === EMPTY) {
          nextNames[place] = NEW_COG.name;
          nextNumbers[place] = NEW_COG.numbers;
        }
      }
      const { jewelCogsLeft } = run.cogs;
      const at = now();
      played++;
      raw = savedAt(played, {
        CogO: JSON.stringify(nextNames),
        CogM: JSON.stringify(nextNumbers),
        OptLacc: optLacc(5 - jewelCogsLeft),
      });
      run = start(jewelCogsLeft);
      offset = at - run.deps.now();
      receivedAt = now();
    },
  };
};
type World = ReturnType<typeof world>;

const kinds = (did: readonly string[]): string[] => [
  ...new Set(did.map((one) => one.split(" ")[0]!)),
];
const trashedOf = (did: readonly string[]): number[] =>
  did
    .filter((one) => one.startsWith("trash "))
    .map((one) => Number(one.slice(6)));
const clicksOn = ({ sim }: World, name: string): number =>
  sim.screen.clicks.filter((click) => click === name).length;
/** A hunt that is some rounds old. */
const begun = (
  run: World,
  counts: Parameters<World["hunt"]["count"]>[0] = {}
): void => {
  run.hunt.begin("hunt", run.now());
  run.hunt.count({
    startedAt: run.now(),
    rounds: 1,
    withoutGain: 0,
    collectedLast: 40,
    hasCollected: true,
    closing: null,
    ...counts,
  });
};

describe("a round", () => {
  test("that collected is remembered for the end of the hunt", async () => {
    const run = world();
    expect(run.hunt.counts().hasCollected).toBe(false);
    await run.play();
    expect(run.hunt.counts().hasCollected).toBe(true);
  });

  test("trashes, lays and collects in this order, on one opening", async () => {
    const run = world();
    const end = await run.play();
    expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);
    expect(clicksOn(run, "construction")).toBe(1);
    expect(run.sim.screen.at).toBe("world");
    expect(run.sim.cogs.switches.trash).toBe(false);
    expect(end.work.kind).toBe("moreToday");
    expect(end.nextRunAt! - run.now()).toBe(MINUTE);
    expect(run.kept).toHaveLength(1);
    expect(run.kept[0]).toMatchObject({
      ended: "done",
      jobs: ["trash", "board", "collect"],
      hunt: { round: 1, withoutGain: 0, closing: null },
      trashed: trashedOf(run.did()).length,
      freeSpares: 8,
    });
    expect(run.states.at(-1)).toMatchObject({ running: null, rounds: 1 });
  });

  test("without a newer Save it sends no input and comes back", async () => {
    const run = world();
    await run.play();
    const clicks = run.sim.screen.clicks.length;
    await run.pass(MINUTE);
    const end = await run.play();
    expect(run.sim.screen.clicks).toHaveLength(clicks);
    expect(end.work.kind).toBe("moreToday");
    expect(end.nextRunAt! - run.now()).toBe(MINUTE);
    expect(run.kept).toHaveLength(1);
  });

  test("the next one trashes only what the new Save shows", async () => {
    const run = world({ isGoodBoard: true });
    await run.play();
    const collected = run
      .did()
      .filter((one) => /^(jewel|cog)/.test(one))
      .map((one) => SPARE_FROM + Number(one.split(" ").at(-1)));
    // Nothing that came after the trashing went in the same round.
    const lastTrash = run.did().findLastIndex((one) => one.startsWith("trash"));
    const firstNew = run.did().findIndex((one) => /^(jewel|cog)/.test(one));
    expect(lastTrash).toBeLessThan(firstNew);

    await run.newSave();
    await run.play();
    const gone = trashedOf(run.did());
    expect(gone.some((place) => collected.includes(place))).toBe(true);
    expect(run.states.at(-1)).toMatchObject({ rounds: 2, withoutGain: 1 });
  });

  test("trash reads off before the first drag, page turn and collect click", async () => {
    const seen: string[] = [];
    const run = world({
      sim: {
        onClick: (click, cogs) => {
          if (/^(page|collect|shelf|display)/.test(click)) {
            seen.push(click);
            expect(cogs.switches.trash).toBe(false);
          }
        },
      },
    });
    await run.play();
    expect(seen.some((click) => click.startsWith("page"))).toBe(true);
    expect(seen.some((click) => click.startsWith("collect"))).toBe(true);
    expect(run.did()).not.toContain("dragged with trash on");
    expect(run.did().join()).not.toContain("trash all");
    expect(run.sim.logs.join("\n")).toContain("trash reads off");
  });
});

describe("the end", () => {
  test.each([
    ["noGain", { withoutGain: 4, hasNewCogs: true }],
    ["time", { startedAt: -61 * MINUTE }],
    ["nothingCollected", { collectedLast: 0 }],
  ] as const)("%s: a closing Run collects nothing", async (reason, counts) => {
    const run = world({ isGoodBoard: true });
    begun(run, {
      ...counts,
      ...("startedAt" in counts && {
        startedAt: run.now() + counts.startedAt,
      }),
    });
    const end = await run.play();
    expect(end).toEqual({ work: { kind: "done" } });
    expect(kinds(run.did())).toEqual(["trash"]);
    expect(run.kept[0]!.hunt).toMatchObject({ closing: reason });
    expect(run.states.at(-1)).toMatchObject({
      closing: reason,
      ended: { kind: "done" },
    });
    expect(run.sim.cogs.switches.trash).toBe(false);
    expect(run.sim.screen.at).toBe("world");
    expect(run.states.at(-1)!.ended).not.toBeNull();
  });

  test("little room: with nothing to do either, it ends with no input", async () => {
    const run = world({
      isGoodBoard: true,
      edit: (look) => ({
        ...look,
        lists: [{ goal: "auto", places: [] }],
        due: {
          ...look.due,
          collect: {
            ...look.due.collect,
            free: { atLeast: 17, atMost: 17 },
          },
        },
      }),
    });
    const end = await run.play();
    expect(run.sim.screen.clicks).toEqual([]);
    expect(end.nextRunAt).toBeUndefined();
    expect(end.work).toEqual({
      kind: "nothingDue",
      why: expect.stringContaining("Spare places"),
    });
  });

  test("a closing Run that laid the board is followed by one that only trashes", async () => {
    const run = world();
    begun(run, { collectedLast: 0, hasCollected: false });
    const first = await run.play();
    expect(kinds(run.did())).toEqual(["trash", "drag"]);
    expect(first.work.kind).toBe("moreToday");
    expect(first.nextRunAt).toBeDefined();

    await run.newSave();
    const second = await run.play();
    expect(kinds(run.did()).filter((kind) => kind !== "trash")).toEqual([]);
    // This one never collected, so its end says nothing of that.
    expect(second).toEqual({
      work: { kind: "done" },
      jobs: ["trash", "board"],
    });
  });

  test("no newer Save for 10 minutes after it: the places were not cleaned", async () => {
    const run = world();
    begun(run, { collectedLast: 0 });
    await run.play();
    const clicks = run.sim.screen.clicks.length;
    await run.pass(9 * MINUTE);
    expect((await run.play()).work.kind).toBe("moreToday");
    await run.pass(MINUTE);
    const end = await run.play();
    expect(end).toEqual({
      work: {
        kind: "failed",
        why: expect.stringContaining("no newer Save"),
        mayTryAgain: false,
      },
    });
    expect(run.states.at(-1)!.ended).toMatchObject({ kind: "notCleaned" });
    expect(run.sim.screen.clicks).toHaveLength(clicks);
  });

  test("no Surplus Cog is left after it but a Small cog", async () => {
    const looks: HuntLook[] = [];
    const run = world({
      isGoodBoard: true,
      edit: (look) => {
        looks.push(look);
        return look;
      },
    });
    await run.play();
    await run.newSave();
    begun(run, { collectedLast: 0 });
    expect((await run.play()).work).toEqual({ kind: "done" });
    await run.newSave();
    begun(run, { collectedLast: 0 });
    await run.play();
    expect(looks.at(-1)!.lists[0]!.places).toEqual([]);
  });
});

describe("a doubt ends it for the day", () => {
  const isDoubt = (why: string): HuntResult => ({
    work: {
      kind: "failed",
      why: expect.stringContaining(why),
      mayTryAgain: false,
    },
  });

  test("lists that differ between two goals: trash is never switched on", async () => {
    const run = world({
      edit: (look) => ({
        ...look,
        lists: [
          look.lists[0]!,
          { goal: "flags", places: look.lists[0]!.places.slice(1) },
        ],
      }),
    });
    const end = await run.play();
    expect(end).toEqual(isDoubt("not every Cog board goal"));
    expect(run.sim.screen.clicks).toEqual([]);
    expect(run.states.at(-1)!.ended).toMatchObject({ kind: "doubt" });
  });

  test("a plan that failed", async () => {
    const run = world({
      edit: (look) => ({ ...look, plan: { failed: "no memory" }, lists: [] }),
    });
    expect(await run.play()).toEqual(isDoubt("no memory"));
    expect(run.sim.screen.clicks).toEqual([]);
  });

  test("a Cog that does not show what the Save says: nothing is trashed", async () => {
    const run = world({
      sim: { covered: (read) => read === "number buildRate" },
    });
    expect(await run.play()).toEqual(isDoubt("does not show"));
    expect(run.did()).toEqual([]);
    expect(run.sim.screen.at).toBe("world");
  });

  test("totals that are off: nothing is dragged or collected after it", async () => {
    const run = world({ sim: { prints: (_, value) => value * 1.5 } });
    expect(await run.play()).toEqual(isDoubt("the totals"));
    expect(kinds(run.did())).toEqual(["trash"]);
    expect(run.kept[0]!.off.length).toBeGreaterThan(0);
    expect(run.sim.cogs.switches.trash).toBe(false);
    expect(run.sim.screen.at).toBe("world");
  });

  test("trash that does not read off", async () => {
    const run = world({ sim: { covered: (read) => read === "switch trash" } });
    expect((await run.play()).work).toMatchObject({
      kind: "failed",
      mayTryAgain: false,
    });
    expect(run.did()).toEqual([]);
  });
});

describe("what it needs", () => {
  test("a switch that is off is named, and nothing is done", async () => {
    const run = world();
    const end = await run.play({
      ...SETTINGS,
      switches: { ...ALL_JOBS, trash: false },
    });
    expect(end).toEqual({
      work: { kind: "nothingDue", why: expect.stringContaining("Trash") },
      jobs: [],
    });
    expect(run.sim.screen.clicks).toEqual([]);
    expect(run.states.at(-1)!.ended).not.toBeNull();
  });

  test("its own switch, unless the player started it", async () => {
    const settings = { ...SETTINGS, hunt: false };
    const run = world();
    expect((await run.play(settings)).work.kind).toBe("nothingDue");
    expect(run.sim.screen.clicks).toEqual([]);
    const byHand = await run.play(settings, {
      isByHand: true,
      sessionId: "by hand",
    });
    expect(byHand.work.kind).toBe("moreToday");
    expect(run.did().length).toBeGreaterThan(0);
  });

  test("a hunt started later takes the place of one that still waits", async () => {
    const run = world();
    begun(run);
    run.hunt.begin("later", run.now());
    expect(await run.play()).toMatchObject({ work: { kind: "nothingDue" } });
    expect(run.sim.screen.clicks).toEqual([]);
    expect(run.states.at(-1)!.sessionId).toBe("later");
  });
});

describe("a stop and a freeze", () => {
  test.each(["switch trash", "point", "display", "collect"])(
    "a stop at %s leaves trash off",
    async (at) => {
      let isStopped = false;
      const run = world({
        sim: {
          onClick: (click, cogs) => {
            if (
              click.startsWith(at) &&
              (at !== "switch trash" || !cogs.switches.trash)
            ) {
              isStopped = true;
              throw new OperationCancelledError();
            }
          },
        },
      });
      const stopped = run.play();
      await expect(stopped).rejects.toBeInstanceOf(OperationCancelledError);
      expect(isStopped).toBe(true);
      // What the end of a Run does.
      for (const cleanup of run.cleanups) {
        await cleanup(run.sim.deps.game);
      }
      expect(run.sim.cogs.switches.trash && run.sim.screen.at !== "world").toBe(
        false
      );
      expect(run.kept[0]).toMatchObject({ ended: "stopped" });
      expect(run.states.at(-1)).toMatchObject({ running: null, nextAt: null });
    }
  );

  test("Frozen Frames: it starts over by a new Save with the counts kept", async () => {
    let isFrozen = true;
    const run = world({
      isGoodBoard: true,
      sim: {
        onClick: (click) => {
          if (isFrozen && click.startsWith("collect")) {
            throw new FrozenFrames("a test");
          }
        },
      },
    });
    begun(run, { withoutGain: 2, hasNewCogs: true });
    const end = await run.play();
    expect(end.work).toEqual({
      kind: "moreToday",
      why: expect.stringContaining("Frozen Frames"),
    });
    expect(end.nextRunAt).toBeDefined();
    expect(run.kept[0]).toMatchObject({ ended: "frozen" });

    isFrozen = false;
    await run.newSave();
    await run.play();
    expect(run.states.at(-1)).toMatchObject({ withoutGain: 3, closing: null });
    expect(kinds(run.did())).toContain("cog");
  });
});

/** Which jobs still show as due once this Run of Construction Auto has ended;
 *  each of them was before it. */
const dueAfter = async (
  result: AutoResult,
  jobs?: readonly string[]
): Promise<string[]> => {
  const scriptId = "world3.construction.construction";
  const table = CONSTRUCTION_JOBS.map((job): DueRow => ({
    id: job,
    kind: "short",
    step: null,
    name: job,
    script: { id: scriptId, jobs: [job] },
    due: () => null,
    spends: "nothing",
    startsOn: false,
    page: "dashboard",
    summary: summaryLine(job, "done"),
  }));
  const raw = CONSTRUCTION_JOBS.map((job): RawEntry => ({
    id: job,
    told: {
      parts: [{ label: job, does: [job], state: "due", why: "a test" }],
      next: [],
    },
    error: null,
    lacksPlan: null,
  }));
  const states: DueListState[] = [];
  const saves = createSaveHolder();
  const list = createDueList({
    saves,
    openThread: () => ({
      answer: (async () => raw) as never,
      dispose: () => {},
    }),
    state: stateWith,
    autos: () => ({}),
    lastDoneAt: () => ({}),
    publish: (state) => states.push(state),
    log: () => {},
    table,
  });
  const due = (): string[] => {
    const state = states.at(-1)!;
    return state.kind === "ready"
      ? state.entries.filter((one) => one.state === "due").map(({ id }) => id)
      : [];
  };
  list.start();
  saves.put(JSON.stringify({ data: {}, lastUpdated: Date.now() }), {
    fromCache: false,
  });
  await Bun.sleep(0);
  expect(due()).toEqual([...CONSTRUCTION_JOBS]);
  list.runEnded({
    scriptId,
    args: ["auto"],
    jobs,
    startedAt: Date.now(),
    end: { how: "completed", result },
  });
  const left = due();
  list.stop();
  return left;
};

describe("Construction Auto beside it", () => {
  test("a hunt is on for as long as its item is in the Queue", () => {
    const scriptId = "world3.construction.construction" as const;
    const auto = { scriptId, args: ["auto"] };
    expect(isHuntQueued([auto, { scriptId, args: ["hunt", {}] }])).toBe(true);
    // Its item was taken out between two Runs.
    expect(isHuntQueued([auto])).toBe(false);
    expect(
      isHuntQueued([{ scriptId: "world7.research.research", args: ["hunt"] }])
    ).toBe(false);
  });

  test("its Run leaves trash, board and collecting due on the Due list", async () => {
    const run = world();
    const settings = { ...SETTINGS, hunt: false };
    const done = await run.playAuto(settings, { isHunting: true });
    expect(done.work).toEqual({ kind: "done" });
    expect(await dueAfter(done)).toEqual(["trash", "board", "collect"]);

    // One that finds nothing to do.
    const switches = { ...ALL_JOBS, buildings: false };
    const idle = await run.playAuto(
      { ...settings, switches },
      { isHunting: true }
    );
    expect(idle.work.kind).toBe("nothingDue");
    expect(await dueAfter(idle)).toEqual(["trash", "board", "collect"]);

    // Asked for the Jewel Cogs alone, it takes none.
    const jobs = ["jewelCogs"];
    const asked = await run.playAuto(settings, { isHunting: true, jobs });
    expect(await dueAfter(asked, jobs)).toEqual([...CONSTRUCTION_JOBS]);
    expect(run.did()).toEqual([]);
  });

  const byAuto = { ...SETTINGS, hunt: false };

  test("a hunt Run that is in no Queue holds it off just as well", async () => {
    let beside: AutoResult | null = null;
    const run: World = world({
      beforeLook: async (of) => {
        if (of === "hunt") {
          beside = await run.playAuto(byAuto);
          expect(run.did()).toEqual([]);
        }
      },
    });
    await run.play();
    expect(beside).toMatchObject({ jobs: ["buildings", "flags"] });
    expect(run.kept[0]!.jobs).toEqual(["buildings"]);
    // The hunt's own Run went on after it.
    expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);
    expect(run.hunt.isOn([])).toBe(false);
  });

  test("one that begins while it plans holds it off too", async () => {
    let leave = (): void => {};
    const run: World = world({
      beforeLook: async () => {
        leave = run.hunt.claim("hunt")!;
      },
    });
    const end = await run.playAuto(byAuto);
    leave();
    expect(end.jobs).toEqual(["buildings", "flags"]);
    expect(run.did()).toEqual([]);
  });

  test("a hunt Run that is cancelled, fails or throws holds nothing off after it", async () => {
    let error = new OperationCancelledError() as Error;
    const run: World = world({
      beforeLook: async () => {
        expect(run.hunt.isOn([])).toBe(true);
        throw error;
      },
    });
    await expect(run.play()).rejects.toBe(error);
    expect(run.hunt.isOn([])).toBe(false);
    error = new Error("no memory");
    expect((await run.play()).work.kind).toBe("failed");
    expect(run.hunt.isOn([])).toBe(false);
    run.hunt.begin = () => {
      throw error;
    };
    await expect(run.play()).rejects.toBe(error);
    expect(run.hunt.isOn([])).toBe(false);
  });

  test.each(["switch trash", "collect"])(
    "a hunt waits a minute while Construction Auto is at %s",
    async (at) => {
      const begins: Promise<HuntResult>[] = [];
      let begunAt = 0;
      const run: World = world({
        sim: {
          onClick: (click) => {
            if (begins.length === 0 && click.startsWith(at)) {
              const clicks = run.sim.screen.clicks.length;
              begunAt = run.now();
              begins.push(
                run.play(),
                run.play(SETTINGS, { isQueued: false, sessionId: "ad hoc" })
              );
              expect(run.sim.screen.clicks).toHaveLength(clicks);
            }
          },
        },
      });
      const auto = await run.playAuto(byAuto);
      const [waits, refused] = await Promise.all(begins);
      expect(waits).toEqual({
        nextRunAt: begunAt + MINUTE,
        work: {
          kind: "moreToday",
          why: expect.stringContaining("another Run"),
        },
        jobs: [],
      });
      // One that is in no Queue cannot come back, and leaves the other be.
      expect(refused).toEqual({
        work: {
          kind: "failed",
          why: expect.stringContaining("another Run"),
          mayTryAgain: true,
        },
        jobs: [],
      });
      expect(run.states.at(-1)).toMatchObject({ sessionId: "hunt", rounds: 0 });
      expect(auto.work).toEqual({ kind: "done" });
      expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);

      await run.newSave();
      expect((await run.play()).work.kind).toBe("moreToday");
      expect(run.did().length).toBeGreaterThan(0);
    }
  );

  test("a hunt that is closing still cleans up after the other Run", async () => {
    const run = world({ isGoodBoard: true });
    const counts = { rounds: 3, withoutGain: 5 };
    begun(run, {
      ...counts,
      closing: { reason: "noGain", since: run.now(), isLaid: false },
    });
    const leave = run.hunt.claim("other")!;
    for (let minute = 0; minute < 12; minute++) {
      expect((await run.play()).work.kind).toBe("moreToday");
      await run.pass(MINUTE);
    }
    expect(run.hunt.counts()).toMatchObject(counts);
    expect(run.sim.screen.clicks).toEqual([]);
    leave();
    const end = await run.play();
    expect(end.work).toEqual({ kind: "done" });
    expect(kinds(run.did())).toEqual(["trash"]);
  });

  test("a hunt does not wait for the other Run for ever", async () => {
    const early = world();
    early.hunt.claim("other");
    expect((await early.play()).work.kind).toBe("moreToday");
    await early.pass(60 * MINUTE);
    const never = await early.play();
    expect(never.nextRunAt).toBeUndefined();
    expect(never.work).toMatchObject({ kind: "failed", mayTryAgain: true });

    // One that had begun closes first, and has ten minutes more.
    const late = world();
    begun(late);
    late.hunt.claim("other");
    await late.pass(60 * MINUTE);
    expect((await late.play()).work.kind).toBe("moreToday");
    expect(late.hunt.counts().closing).toMatchObject({ reason: "time" });
    await late.pass(10 * MINUTE);
    expect((await late.play()).work).toMatchObject({
      kind: "failed",
      mayTryAgain: false,
    });
    expect(late.states.at(-1)!.ended).toMatchObject({ kind: "notCleaned" });
    expect(late.sim.screen.clicks).toEqual([]);
  });

  test("a hunt in the Queue leaves an ad-hoc one that plays as it is", async () => {
    let waits: HuntResult | null = null;
    let isAsked = false;
    const run: World = world({
      beforeLook: async () => {
        // Once, or it would never end if the second one were let in.
        if (isAsked) {
          return;
        }
        isAsked = true;
        waits = await run.play(SETTINGS, { sessionId: "queued" });
      },
    });
    const end = await run.play(SETTINGS, {
      isQueued: false,
      sessionId: "ad hoc",
    });
    expect(waits).toMatchObject({ work: { kind: "moreToday" }, jobs: [] });
    expect(end.work.kind).toBe("moreToday");
    expect(new Set(run.states.map(({ sessionId }) => sessionId))).toEqual(
      new Set(["ad hoc"])
    );
  });

  test("Construction Auto moves no Cog while a one-use mode does", async () => {
    const run = world();
    const leave = run.hunt.claim("other")!;
    const end = await run.playAuto(byAuto);
    expect(run.did()).toEqual([]);
    expect(run.kept[0]!.jobs).toEqual(["buildings"]);
    expect(end.work).toEqual({
      kind: "failed",
      why: expect.stringContaining("another Run"),
      mayTryAgain: true,
    });
    leave();
  });

  test("each of the three jobs keeps others from moving Cogs", async () => {
    const run = world();
    const { whileCogsMove } = run.hunt;
    let times = 0;
    run.hunt.whileCogsMove = (work) => {
      times++;
      return whileCogsMove(work);
    };
    await run.playAuto(byAuto);
    expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);
    expect(times).toBe(3);
  });

  test("a Run that breaks off while it moves Cogs keeps nobody off after it", async () => {
    for (const error of [new OperationCancelledError(), new Error("broken")]) {
      const movers = new Set<string | null>();
      const run: World = world({
        sim: {
          onClick: (click) => {
            if (click.startsWith("switch trash")) {
              movers.add(run.hunt.mover());
              throw error;
            }
          },
        },
      });
      await run.playAuto(byAuto).catch((thrown: unknown) => {
        expect(thrown).toBe(error);
      });
      expect([...movers]).toEqual(["other"]);
      expect(run.hunt.mover()).toBeNull();
    }
  });

  test("without a hunt its whole Run covers all of them", async () => {
    const run = world();
    const end = await run.playAuto({ ...SETTINGS, hunt: false });
    expect(end).not.toHaveProperty("jobs");
    expect(end.work).toEqual({ kind: "done" });
    expect(await dueAfter(end)).toEqual([]);
  });

  test("with the hunt switched on it fills with Ulti Cogs, but not while a hunt is in the Queue", async () => {
    const run = world();
    expect(SETTINGS.hunt).toBe(true);
    // The Jewel Cogs are the hunt's then too, which takes them first.
    await run.playAuto(SETTINGS, { isHunting: true });
    expect(run.kept[0]!.jobs).toEqual(["buildings"]);
    expect(run.did()).toEqual([]);

    await run.pass(5 * 60 * MINUTE);
    await run.playAuto(SETTINGS);
    expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);
  });
});

describe("the × on a hunt in the app's own Queue engine", () => {
  const SCRIPT_ID: keyof ScriptMap = "world3.construction.construction";

  /** The real engine with the hunt as its Script; every snapshot is kept. */
  const huntQueue = (play: ScriptDescriptor["run"]) => {
    const snapshots: QueueSnapshot[] = [];
    const ended =
      Promise.withResolvers<
        Parameters<NonNullable<QueueEngineDeps["onRunEnded"]>>[0]["end"]
      >();
    const engine = createQueueEngine({
      openRun: (run, options) =>
        openGameRun(
          { create: () => ({}) as Game, cancel: () => {} },
          run,
          options
        ),
      openProbeRun: () => {
        throw new Error("no Probes in this test");
      },
      emit: (snapshot) => snapshots.push(snapshot),
      addNotice: () => {},
      isBlocked: () => false,
      onRunEnded: ({ end }) => ended.resolve(end),
      transcript: { begin: () => {}, end: () => {} },
    });
    engine.registerScripts([
      { id: SCRIPT_ID, name: "construction", recurring: false, run: play },
    ]);
    return {
      engine,
      snapshots,
      ended: ended.promise,
      /** The Queue as the app was last told of it. */
      queue: () => snapshots.at(-1)!.queue,
      enqueue: () =>
        engine.enqueue(SCRIPT_ID, ["hunt", SETTINGS, "byHand"]).itemId,
    };
  };

  /** A wait that fails by itself, so that a broken guard cannot hang it. */
  const within = async <T>(what: string, promise: Promise<T>): Promise<T> => {
    const late = Promise.withResolvers<never>();
    const timer = setTimeout(
      () => late.reject(new Error(`waited too long: ${what}`)),
      8000
    );
    try {
      return await Promise.race([promise, late.promise]);
    } finally {
      clearTimeout(timer);
    }
  };

  test("a hunt that waits for its next Run is off at once", () => {
    const { hunt } = world();
    const q = huntQueue(async () => undefined);
    q.engine.pause();
    const itemId = q.enqueue();
    expect(isHuntQueued(q.queue())).toBe(true);
    expect(hunt.isOn(q.queue())).toBe(true);

    const before = q.snapshots.length;
    q.engine.remove(itemId);
    const after = q.snapshots.slice(before);
    expect(after.length).toBeGreaterThan(0);
    expect(after.some(({ queue }) => isHuntQueued(queue))).toBe(false);
    expect(hunt.isOn(q.queue())).toBe(false);
  });

  test("a hunt Run that goes on keeps Construction Auto off the Cogs until it has ended", async () => {
    const planning = Promise.withResolvers<void>();
    const goOn = Promise.withResolvers<void>();
    let throwIfCancelled = (): void => {};
    const run: World = world({
      beforeLook: async (of) => {
        if (of === "hunt") {
          planning.resolve();
          await goOn.promise;
          throwIfCancelled();
        }
      },
    });
    const q = huntQueue(({ token }) => {
      throwIfCancelled = token.throwIfCancelled;
      return run.play(SETTINGS, { isByHand: true });
    });
    try {
      const itemId = q.enqueue();
      await within("the hunt plans", planning.promise);
      expect(isHuntQueued(q.queue())).toBe(true);
      expect(run.hunt.mover()).toBe("hunt");

      const before = q.snapshots.length;
      q.engine.remove(itemId);
      const after = q.snapshots.slice(before);
      expect(after.length).toBeGreaterThan(0);
      expect(after.some(({ queue }) => isHuntQueued(queue))).toBe(false);

      // It is cancelled, but has not ended: the Cogs are still its.
      expect(throwIfCancelled).toThrow(OperationCancelledError);
      expect(run.hunt.isOn(q.queue())).toBe(true);
      const beside = await within(
        "Construction Auto beside it",
        run.playAuto(SETTINGS, { queue: q.queue })
      );
      expect(beside.jobs).toEqual(["buildings", "flags"]);
      let isMoved = false;
      const isDone = await run.hunt.whileCogsMove(async () => {
        isMoved = true;
      });
      expect([isDone, isMoved]).toEqual([false, false]);
      expect(run.did()).toEqual([]);

      goOn.resolve();
      expect(await within("the hunt Run ends", q.ended)).toEqual({
        how: "cancelled",
        runsAgain: false,
      });
      expect(run.hunt.mover()).toBeNull();
      expect(run.hunt.isOn(q.queue())).toBe(false);

      await run.pass(5 * 60 * MINUTE);
      await within(
        "Construction Auto after it",
        run.playAuto(SETTINGS, { queue: q.queue })
      );
      expect(kinds(run.did())).toEqual(["trash", "drag", "jewel", "cog"]);
    } finally {
      goOn.resolve();
      q.engine.stopAll();
    }
  });
});
