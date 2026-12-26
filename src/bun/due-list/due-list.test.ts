// When the Due list looks, and what it publishes (#674, ADR 0092): with the
// real Save holder, made-up rows, a worker by hand and a fake clock.
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { DueListState } from "../../shared/due-list";
import type { RunEnd } from "../queue/run-asks";
import { createSaveHolder } from "../save/save-holder";
import type { WorkEnd } from "../scripts/define-script";
import { createDueList } from "./due-list";
import type { DueListThread } from "./due-list-thread";
import { type AutoFacts, type DueRow, summaryLine, type Told } from "./entry";
import { stateWith } from "./testing/facts";
import type { DueRequest, MadePlan, RawEntry } from "./work-out";

const MINUTE = 60_000;
const SCRIPT = "world3.construction.construction";
const DONE: RunEnd = { how: "completed", result: { work: { kind: "done" } } };

const row: DueRow = {
  id: "made-up",
  kind: "short",
  step: null,
  name: "Made up",
  script: { id: SCRIPT, jobs: ["flags"] },
  due: () => null,
  spends: "nothing",
  startsOn: false,
  page: "dashboard",
  summary: summaryLine("Made up", "done"),
};
const told = (given: Partial<Told["parts"][number]> = {}): Told => ({
  parts: [{ label: "F", does: ["flags"], state: "due", why: "full", ...given }],
  next: [],
});
const answer = (
  what: Told = told(),
  lacksPlan: string | null = null
): RawEntry[] => [{ id: row.id, told: what, error: null, lacksPlan }];

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(1_800_000_000_000);
});
afterEach(() => {
  jest.useRealTimers();
});

/** Lets the promises that are ready run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
};

const setUp = () => {
  const saves = createSaveHolder();
  const states: DueListState[] = [];
  const asked: {
    request: DueRequest;
    reply: (value: RawEntry[] | MadePlan) => Promise<void>;
    fail: () => Promise<void>;
  }[] = [];
  const threads = { opened: 0, disposed: 0 };
  let autos: Record<string, AutoFacts> = {};
  const list = createDueList({
    saves,
    openThread: () => {
      threads.opened += 1;
      const answerBy = (
        request: DueRequest,
        token: { onCancel: (listener: () => void) => void }
      ) =>
        new Promise((resolve, reject) => {
          token.onCancel(() => reject(new Error("cancelled")));
          asked.push({
            request,
            reply: async (value) => {
              resolve(value);
              await settle();
            },
            fail: async () => {
              reject(new Error("no worker"));
              await settle();
            },
          });
        });
      return {
        answer: answerBy as DueListThread["answer"],
        dispose: () => {
          threads.disposed += 1;
        },
      };
    },
    state: stateWith,
    autos: () => autos,
    lastDoneAt: () => ({}),
    publish: (state) => states.push(state),
    log: () => {},
    table: [row],
  });
  /** A Save written just now. */
  const save = (n: number, fromCache = false) =>
    saves.put(JSON.stringify({ data: { n }, lastUpdated: Date.now() }), {
      fromCache,
    });
  const shown = () => {
    const state = states.at(-1)!;
    return state.kind === "ready" ? state.entries[0]!.state : state.kind;
  };
  return {
    saves,
    states,
    asked,
    threads,
    list,
    save,
    shown,
    runEnds: (end: RunEnd = DONE, args: unknown[] = ["auto"]) =>
      list.runEnded({
        scriptId: SCRIPT,
        args,
        startedAt: Date.now() - 1000,
        end,
      }),
    setAutos: (next: Record<string, AutoFacts>) => {
      autos = next;
      list.queueChanged();
    },
  };
};

/** One that has looked at its first Save. */
const looked = async (raw = answer()) => {
  const t = setUp();
  t.list.start();
  t.save(1);
  await t.asked[0]!.reply(raw);
  return t;
};

describe("a look", () => {
  test("starts with the first Save, and says so until the answer is there", async () => {
    const t = setUp();
    t.list.start();
    expect(t.asked).toEqual([]);
    t.save(1);
    expect(t.shown()).toBe("reading");
    expect(t.asked.map(({ request }) => request.ask)).toEqual(["list"]);
    await t.asked[0]!.reply(answer());
    expect(t.states.at(-1)).toMatchObject({
      kind: "ready",
      receivedAt: Date.now(),
      isKeptSave: false,
      isUpdating: false,
    });
    expect(t.shown()).toBe("due");
  });

  test("comes at each new Save, one at a time", async () => {
    const t = await looked();
    t.save(2);
    t.save(3);
    t.save(4);
    expect(t.asked.length).toBe(2);
    expect(t.states.at(-1)).toMatchObject({ isUpdating: true });
    await t.asked[1]!.reply(answer());
    expect(t.asked.length).toBe(3);
    expect(t.asked[2]!.request.text).toBe(t.saves.text()!);
    await t.asked[2]!.reply(answer());
    expect(t.asked.length).toBe(3);
  });

  test("comes when something is predicted to come due", async () => {
    const at = Date.now() + 20 * MINUTE;
    const next = [{ at, what: "x", atMost: false, byRate: false }];
    const quiet = { ...told({ state: "not due" }), next };
    const t = await looked(answer(quiet));
    jest.advanceTimersByTime(20 * MINUTE - 1);
    expect(t.asked.length).toBe(1);
    jest.advanceTimersByTime(1);
    expect(t.asked.length).toBe(2);
    expect(t.asked[1]!.request.now).toBe(at);
  });

  test("comes when a setting of an Auto changes, not at every change of the Queue", async () => {
    const t = await looked();
    t.setAutos({});
    expect(t.asked.length).toBe(1);
    t.setAutos({ [SCRIPT]: { isOn: true, args: ["auto"], otherModes: [] } });
    expect(t.asked.length).toBe(2);
    await t.asked[1]!.reply(answer());
    // A Cog hunt was put on the Queue.
    t.setAutos({
      [SCRIPT]: { isOn: true, args: ["auto"], otherModes: ["hunt"] },
    });
    expect(t.asked.length).toBe(3);
  });

  test("that fails leaves nothing to go by, and is made again on a new worker", async () => {
    const t = await looked();
    t.save(2);
    await t.asked[1]!.fail();
    expect(t.shown()).toBe("failed");
    expect(t.threads).toEqual({ opened: 1, disposed: 1 });
    jest.advanceTimersByTime(5 * MINUTE);
    expect(t.threads.opened).toBe(2);
    await t.asked[2]!.reply(answer());
    expect(t.shown()).toBe("due");
  });
});

describe("the end of a Run", () => {
  test("takes what it did off the list at once, and looks again", async () => {
    const t = await looked();
    t.runEnds();
    // Before any answer of the worker.
    expect(t.shown()).toBe("not due");
    expect(t.asked.length).toBe(2);
    await t.asked[1]!.reply(answer());
    expect(t.shown()).toBe("not due");
  });

  test("and a Save from before it does not bring it back", async () => {
    const t = await looked();
    t.runEnds();
    await t.asked[1]!.reply(answer());
    // It was on its way when the Run ended.
    jest.advanceTimersByTime(3000);
    t.save(2);
    await t.asked[2]!.reply(answer());
    expect(t.shown()).toBe("not due");
    jest.advanceTimersByTime(MINUTE);
    t.save(3);
    // Until that one is looked at, the list is by the Save before.
    expect(t.shown()).toBe("not due");
    await t.asked.at(-1)!.reply(answer());
    expect(t.shown()).toBe("due");
  });

  test("nor does the same game data, sent once more for another reason", async () => {
    const t = await looked();
    t.runEnds();
    await t.asked[1]!.reply(answer());
    jest.advanceTimersByTime(5 * MINUTE);
    t.save(1);
    await t.asked.at(-1)!.reply(answer());
    expect(t.shown()).toBe("not due");
  });

  test("counts for the jobs that the Auto itself came back for only", async () => {
    const back = (jobs: string[]): RunEnd => ({
      how: "completed",
      result: { work: { kind: "done" }, jobs },
    });
    const t = await looked();
    t.runEnds(back(["board"]));
    expect(t.shown()).toBe("due");
    expect(t.asked[1]!.request.lastDoneAt).toEqual({});
    t.runEnds(back(["flags"]));
    expect(t.shown()).toBe("not due");
  });

  test("of a Cog hunt counts for the jobs it names, and is no Auto's day", async () => {
    const t = await looked(answer(told({ does: ["collect"] })));
    const hunt = (jobs?: string[]) =>
      t.runEnds(
        { how: "completed", result: { work: { kind: "done" }, jobs } },
        ["hunt", {}]
      );
    hunt(["trash", "board"]);
    expect(t.shown()).toBe("due");
    hunt();
    expect(t.shown()).toBe("not due");
    await t.asked[1]!.reply(answer());
    expect(t.asked[2]!.request.lastDoneAt).toEqual({});
  });

  test("counts for the jobs the Run says it did, not for all it was asked for", async () => {
    const t = await looked(answer(told({ does: ["jewelCogs", "collect"] })));
    t.list.runEnded({
      scriptId: SCRIPT,
      args: ["auto"],
      jobs: ["jewelCogs"],
      startedAt: Date.now(),
      end: { how: "completed", result: { work: { kind: "done" }, jobs: [] } },
    });
    expect(t.shown()).toBe("due");
  });

  test("changes nothing when the Run did nothing for want of the character", async () => {
    const t = await looked();
    t.runEnds({
      how: "completed",
      result: { work: { kind: "away", why: "another Auto has it" } },
    });
    expect(t.shown()).toBe("due");
    expect(t.asked[1]!.request.lastDoneAt).toEqual({});
  });

  test("that says a text with done counts as one that says none", async () => {
    const after = async (work: WorkEnd) => {
      const t = await looked();
      t.runEnds({ how: "completed", result: { work } });
      await t.asked[1]!.reply(answer());
      return {
        states: t.states,
        lastDoneAt: t.asked[1]!.request.lastDoneAt,
        shown: t.shown(),
      };
    };
    const without = await after({ kind: "done" });
    expect(without.shown).toBe("not due");
    expect(
      await after({ kind: "done", text: "failed, more today: 2 not reached" })
    ).toEqual(without);
  });

  test("of a whole Run that did its work is remembered, for the day in which it started", async () => {
    const t = await looked();
    t.runEnds();
    expect(t.asked[1]!.request.lastDoneAt).toEqual({
      [SCRIPT]: Date.now() - 1000,
    });
    const other = await looked();
    other.runEnds({ how: "cancelled", runsAgain: true });
    other.list.runEnded({
      scriptId: SCRIPT,
      args: ["auto"],
      jobs: ["flags"],
      startedAt: Date.now(),
      end: DONE,
    });
    expect(other.asked[1]!.request.lastDoneAt).toEqual({});
  });
});

describe("a plan", () => {
  const waiting = told({ state: "not known", waitsForPlan: true });

  test("is made apart from the looks, once, and then the list is worked out with it", async () => {
    const t = await looked(answer(waiting, "key"));
    expect(t.asked[1]!.request).toMatchObject({
      ask: "plan",
      entryId: "made-up",
    });
    expect(t.threads.opened).toBe(2);
    // A look does not wait behind it.
    t.runEnds({ how: "failed", error: "x" }, ["trash"]);
    await t.asked[2]!.reply(answer(waiting, "key"));
    expect(t.asked.length).toBe(3);
    await t.asked[1]!.reply({ key: "key", answer: "made" });
    expect(t.asked[3]!.request).toMatchObject({
      ask: "list",
      plans: { "made-up": { key: "key", answer: "made" } },
    });
    // Its worker holds much, and goes.
    expect(t.threads.disposed).toBe(1);
    await t.asked[3]!.reply(answer());
    expect(t.asked.length).toBe(4);
  });

  test("keeps the list updating until it is there", async () => {
    const t = await looked(
      answer(told({ state: "not known", waitsForPlan: true }), "key")
    );
    expect(t.states.at(-1)).toMatchObject({ isUpdating: true });
    expect(
      t.states.filter((state) => state.kind === "ready" && !state.isUpdating)
    ).toEqual([]);
    await t.asked[1]!.reply({ key: "key", answer: 1 });
    await t.asked[2]!.reply(answer());
    expect(t.states.at(-1)).toMatchObject({ isUpdating: false });
  });

  test("of an older Save does not count", async () => {
    const t = await looked(answer(waiting, "key"));
    t.save(2);
    await t.asked[1]!.reply({ key: "key", answer: "made" });
    await t.asked[2]!.reply(answer(waiting, "key"));
    expect(t.asked[3]!.request).toMatchObject({ ask: "list", plans: {} });
  });

  test("that cannot be made is not asked for again", async () => {
    const t = await looked(answer(waiting, "key"));
    await t.asked[1]!.fail();
    expect(t.asked[2]!.request).toMatchObject({
      plans: { "made-up": { key: "key", answer: "failed" } },
    });
    await t.asked[2]!.reply(answer(told({ state: "not known" })));
    expect(t.asked.length).toBe(3);
  });
});

test("game data that comes once more is as old as it was", async () => {
  const t = await looked();
  const first = Date.now();
  jest.advanceTimersByTime(10 * 60 * MINUTE);
  t.save(1);
  expect(t.asked.at(-1)!.request.receivedAt).toBe(first);
});

test("a sign-out empties the list, and an answer under way is dropped", async () => {
  const t = await looked();
  t.save(2);
  t.saves.put(null, { fromCache: false });
  await settle();
  expect(t.shown()).toBe("noSave");
  await t.asked[1]!.reply(answer());
  expect(t.shown()).toBe("noSave");
  t.save(3);
  expect(t.shown()).toBe("reading");
});

test("a Save kept from before the app start says so until the server's comes", async () => {
  const t = setUp();
  t.list.start();
  t.save(1, true);
  await t.asked[0]!.reply(answer());
  expect(t.states.at(-1)).toMatchObject({ isKeptSave: true });
  t.saves.put(t.saves.text(), { fromCache: false });
  expect(t.states.at(-1)).toMatchObject({ isKeptSave: false });
});

test("nothing is asked after the stop", async () => {
  const t = await looked();
  t.list.stop();
  t.save(2);
  jest.advanceTimersByTime(24 * 60 * MINUTE);
  expect(t.asked.length).toBe(1);
  expect(t.threads.disposed).toBe(1);
});
