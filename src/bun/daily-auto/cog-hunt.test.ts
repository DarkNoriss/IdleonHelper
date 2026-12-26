// The Daily Auto beside a Cog hunt (#676, #668), by the app's own Due list and
// table on the Sample Save: a hunt is a Queue item that comes back for each of
// its rounds, and the Auto's Runs beside it do only Buildings and Flags. The
// Script is made up; what its Runs answer is as the real one has it.
import { beforeEach, describe, expect, jest, test } from "bun:test";
import type { DailyAutoState } from "../../shared/daily-auto";
import type { DueListState } from "../../shared/due-list";
import type { ScriptMap } from "../../types/scripts";
import { createDueList } from "../due-list/due-list";
import type { DueListThread } from "../due-list/due-list-thread";
import type { DueRow } from "../due-list/entry";
import { DUE_TABLE } from "../due-list/table";
import {
  CONSTRUCTION,
  RECEIVED,
  saveText,
  stateWith,
  TO_RESET,
} from "../due-list/testing/facts";
import {
  type DueRequest,
  makePlan,
  workOutDueList,
} from "../due-list/work-out";
import type { Game } from "../game/game";
import { openGameRun } from "../game/game-run";
import { createQueueEngine } from "../queue/engine";
import { onNewGameClock } from "../queue/new-game-clock";
import { takeOwnerMark } from "../queue/owner-mark";
import { secondsToResetOf } from "../save/game-clock";
import { createSaveHolder } from "../save/save-holder";
import {
  type AutoResult,
  defineScript,
  isAutoMode,
} from "../scripts/define-script";
import { delay } from "../utils/cancellation-token";
import { createDailyAuto } from "./daily-auto";
import {
  advance,
  dataFile,
  keepApp,
  MINUTE,
  useDataFolder,
} from "./testing/app";

useDataFolder();
beforeEach(() => {
  jest.setSystemTime(RECEIVED);
});

const ROUNDS = 6;
const ID = CONSTRUCTION as keyof ScriptMap;

/** The rows of Construction. Its plan takes 10 seconds, so none is made. */
const TABLE: readonly DueRow[] = DUE_TABLE.filter(
  ({ script }) => script.id === ID
).map((row) =>
  row.plan === undefined
    ? row
    : { ...row, plan: { ...row.plan, make: () => "failed" } }
);

const startBesideHunt = async (on: readonly string[]) => {
  const ran: string[] = [];
  const states: DailyAutoState[] = [];
  let list: DueListState = { kind: "noSave" };
  let roundsLeft = ROUNDS;
  const mark = takeOwnerMark(dataFile(""));
  const saves = createSaveHolder();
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
    emit: () => {
      dueList.queueChanged();
      daily.queueChanged();
    },
    addNotice: () => {},
    isBlocked: () => false,
    isHeld: (item) => daily.isHeld(item),
    onRunEnded: (run) => dueList.runEnded(run),
    transcript: { begin: () => {}, end: () => {} },
  });
  const hasHunt = (): boolean =>
    engine.get().queue.some(({ args: [mode] }) => mode === "hunt");
  const daily = createDailyAuto({
    steps: TABLE.filter((row) => row.kind === "step"),
    shorts: TABLE.filter((row) => row.kind === "short"),
    queue: engine,
    argsOf: () => ["auto"],
    onBorrowedKept: () => {},
    file: dataFile("daily-auto.json"),
    mark,
    publish: (state) => states.push(state),
    log: () => {},
  });
  const dueList = createDueList({
    saves,
    openThread: () => ({
      answer: (async (request: DueRequest) =>
        request.ask === "list"
          ? workOutDueList(request, TABLE)
          : makePlan(request, TABLE)) as unknown as DueListThread["answer"],
      dispose: () => {},
    }),
    state: () => stateWith(),
    // As `autosNow` of the app's Queue has it.
    autos: () => {
      const { queue } = engine.get();
      return {
        [ID]: {
          isOn: queue.some(engine.isAuto),
          args: ["auto"],
          otherModes: queue.flatMap(({ args: [mode] }) =>
            typeof mode === "string" && !isAutoMode([mode]) ? [mode] : []
          ),
        },
      };
    },
    lastDoneAt: () => ({}),
    publish: (state) => {
      list = state;
      daily.listCame(state);
    },
    log: () => {},
    table: TABLE,
  });
  engine.registerScripts([
    defineScript<unknown[], unknown>({
      id: ID,
      name: "Construction",
      isAuto: isAutoMode,
      run: async ({ args: [mode], jobs, token }) => {
        ran.push(jobs === undefined ? String(mode) : `auto[${jobs.join()}]`);
        await delay(1000, token);
        if (mode === "hunt") {
          roundsLeft--;
          return roundsLeft > 0
            ? {
                nextRunAt: Date.now() + MINUTE,
                work: { kind: "moreToday", why: "a round is over" },
              }
            : { work: { kind: "done" } };
        }
        return {
          nextRunAt: Date.now() + 60 * MINUTE,
          work: { kind: "done" },
          ...(jobs !== undefined
            ? { jobs }
            : hasHunt() && { jobs: ["buildings", "flags"] }),
        } satisfies AutoResult;
      },
    }),
  ]);
  daily.bringBack();
  onNewGameClock(saves, (save, clock) =>
    daily.saveCame({ clock, resetAt: clock + secondsToResetOf(save)! })
  );
  dueList.start();
  keepApp({
    crash: () => {
      dueList.stop();
      daily.stop();
      engine.stopAll();
      if (mark.isOwner) {
        mark.release();
      }
    },
  });
  /** The game writes one now; Buildings are due by it. */
  const save = (): void => {
    const passed = Math.round((Date.now() - RECEIVED) / 1000);
    const text = saveText({
      TimeAway: JSON.stringify({
        GlobalTime: RECEIVED / 1000 - 7 * 3600 + passed,
        ShopRestock: TO_RESET - passed,
      }),
    });
    saves.put(
      JSON.stringify({ ...JSON.parse(text), lastUpdated: Date.now() }),
      { fromCache: false }
    );
  };
  save();
  await advance(5000);
  engine.enqueue(ID, ["hunt"]);
  const auto = engine.enqueue(ID, ["auto"]).itemId;
  // Its own look is over, and the next one is in an hour.
  await advance(5000);
  ran.splice(0);
  for (const id of on) {
    daily.setSwitch(id, true);
  }
  daily.setOn(true);
  await advance(MINUTE);
  save();
  await advance(1000);
  return {
    ran,
    engine,
    auto,
    save,
    hasHunt,
    dueOf: (id: string) =>
      list.kind === "ready" && list.entries.find((one) => one.id === id)?.state,
    step: () => states.at(-1)!.steps[0]!,
    short: (id: string) => states.at(-1)!.shorts.find((one) => one.id === id)!,
  };
};

const rounds = (count: number): string[] => Array(count).fill("hunt");

describe("beside a Cog hunt", () => {
  test("no visit goes between two of its rounds, though the list has the entry due", async () => {
    const app = await startBesideHunt(["buildings"]);
    expect(app.hasHunt()).toBe(true);
    expect(app.dueOf("buildings")).toBe("due");
    expect(app.short("buildings").why).toContain("what else of its Script");
    await advance(10 * MINUTE);
    expect(app.hasHunt()).toBe(false);
    expect(app.ran).toEqual([...rounds(ROUNDS - 1), "auto[buildings]"]);
  });

  test("the step is asked once and not taken for done; the rest of it comes after the hunt", async () => {
    const app = await startBesideHunt(["construction"]);
    // Asked for between two rounds: Buildings are due.
    expect(app.ran).toEqual(["hunt", "auto"]);
    expect(app.step().state).toBe("waiting");
    while (app.hasHunt()) {
      app.save();
      await advance(1000);
    }
    await advance(5000);
    expect(app.ran).toEqual(["hunt", "auto", ...rounds(ROUNDS - 2), "auto"]);
    expect(app.step().state).toBe("done");
  });
});
