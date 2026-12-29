// When the Dashboard alerts look, and what they publish (#791, #792, ADR 0113):
// with the real Save holder, a worker by hand and a fake clock.
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { DashboardAlertsState } from "../../shared/dashboard-alerts";
import type { SentAt } from "../../shared/research/alerts";
import { planLensJob } from "../../shared/research/lens-job";
import {
  lookAt,
  type ResearchLook,
  type ResearchLookRequest,
} from "../../shared/research/look";
import { playForward } from "../../shared/research/rules";
import { planShapeJob } from "../../shared/research/shape-job";
import {
  ofFewLenses,
  MULTIPLIER,
  RESEARCH,
} from "../../shared/research/testing/known-account";
import type { LayoutPart } from "../../shared/research/week-plan";
import type { GridShape } from "../../types/research";
import { createSaveHolder } from "../save/save-holder";
import { createAlerts, LOOK_LIMIT_MS } from "./alerts";
import { researchSource } from "./research-source";

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const RESEARCH_SCRIPT = "world7.research.research";

const NOTHING: ResearchLook = {
  character: 2,
  points: null,
  observations: null,
  layout: null,
  outOfReach: [],
  loose: [],
};
const POINTS: ResearchLook = {
  ...NOTHING,
  points: { count: 3, isLeast: false },
};
const layout = (
  gain: number | null,
  order: readonly LayoutPart[] = ["lenses"]
): ResearchLook => ({ ...NOTHING, layout: { gain, order } });

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(START);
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
  const states: DashboardAlertsState[] = [];
  const asked: {
    request: ResearchLookRequest;
    reply: (look: ResearchLook) => Promise<void>;
    fail: () => Promise<void>;
  }[] = [];
  const sent: SentAt = { buy: 0, observations: 0, layout: 0 };
  let opened = 0;
  let n = 0;
  const alerts = createAlerts({
    saves,
    source: researchSource({
      openThread: () => {
        opened++;
        return {
          answer: (request, token) =>
            new Promise((resolve, reject) => {
              token.onCancel(() => reject(new Error("cancelled")));
              asked.push({
                request,
                reply: async (look) => {
                  resolve(look);
                  await settle();
                },
                fail: async () => {
                  reject(new Error("no worker"));
                  await settle();
                },
              });
            }),
          dispose: () => {},
        };
      },
      seen: () => ({ rate: null, additive: null, hidden: null, trip: null }),
      sentAt: () => ({ ...sent }),
    }),
    publish: (state) => states.push(state),
    log: () => {},
  });
  /** A Save written just now. */
  const save = () =>
    saves.put(JSON.stringify({ data: { n: ++n }, lastUpdated: Date.now() }), {
      fromCache: false,
    });
  const now = () => states.at(-1)!;
  return {
    saves,
    states,
    asked,
    sent,
    alerts,
    save,
    now,
    opened: () => opened,
    /** A new Save a minute later, and the answer for it. */
    looked: async (look: ResearchLook) => {
      jest.setSystemTime(Date.now() + MINUTE);
      save();
      await asked.at(-1)!.reply(look);
    },
    ids: () => {
      const state = now();
      return state.kind === "ready" ? state.alerts.map(({ id }) => id) : null;
    },
    text: () => {
      const state = now();
      return state.kind === "ready" ? state.alerts[0]?.text : undefined;
    },
  };
};

describe("a look", () => {
  test("is checking until the first answer, then the alerts with their Save's age", async () => {
    const t = setUp();
    t.alerts.start();
    expect(t.now()).toEqual({ kind: "noSave" });
    t.save();
    expect(t.now()).toEqual({ kind: "checking" });
    await t.asked[0]!.reply(POINTS);
    expect(t.now()).toMatchObject({
      kind: "ready",
      receivedAt: START,
      isUpdating: false,
      alerts: [
        {
          id: "research.points",
          runs: [{ scriptId: RESEARCH_SCRIPT, args: ["buy"] }],
        },
      ],
    });
  });

  test("goes on at each new Save, one at a time, with the last answer on show", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    await t.asked[0]!.reply(POINTS);
    t.save();
    t.save();
    t.save();
    expect(t.asked).toHaveLength(2);
    expect(t.now()).toMatchObject({ isUpdating: true });
    expect(t.ids()).toEqual(["research.points"]);
    await t.asked[1]!.reply(NOTHING);
    expect(t.asked).toHaveLength(3);
    await t.asked[2]!.reply(NOTHING);
    expect(t.now()).toMatchObject({ isUpdating: false, alerts: [] });
    expect(t.asked[2]!.request.text).toContain('"n":4');
  });

  test("that fails says so, and the next Save is another try", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    await t.asked[0]!.fail();
    expect(t.now()).toEqual({ kind: "failed" });
    await t.looked(POINTS);
    expect(t.ids()).toEqual(["research.points"]);
    expect(t.opened()).toBe(2);
  });

  test("that never answers fails after a while, and the next Save is another try", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    jest.advanceTimersByTime(LOOK_LIMIT_MS - 1);
    await settle();
    expect(t.now()).toEqual({ kind: "checking" });
    jest.advanceTimersByTime(1);
    await settle();
    expect(t.now()).toEqual({ kind: "failed" });
    t.save();
    expect(t.opened()).toBe(2);
    await t.asked.at(-1)!.reply(POINTS);
    expect(t.now().kind).toBe("ready");
  });

  test("is over at a sign out", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    t.saves.put(null, { fromCache: false });
    await settle();
    expect(t.now()).toEqual({ kind: "noSave" });
    await t.asked[0]!.reply(POINTS);
    expect(t.now()).toEqual({ kind: "noSave" });
  });

  test("goes by what a Research Run learned, and by no other Run", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    await t.asked[0]!.reply(NOTHING);
    t.alerts.runEnded({ scriptId: "world7.minehead.minehead" });
    expect(t.asked).toHaveLength(1);
    t.alerts.runEnded({ scriptId: RESEARCH_SCRIPT });
    expect(t.asked).toHaveLength(2);
    await t.asked[1]!.reply(POINTS);
    expect(t.ids()).toEqual(["research.points"]);
  });
});

describe("a Save kept from before", () => {
  const ROLLS: ResearchLook = {
    ...NOTHING,
    observations: { rolls: 8, reachable: [26] },
  };
  /** The same text twice: the view says only afterwards that it is live. */
  const text = JSON.stringify({ data: { n: 0 }, lastUpdated: START });
  const setUpKept = () => {
    const t = setUp();
    t.alerts.start();
    t.saves.put(text, { fromCache: true });
    return { ...t, turnLive: () => t.saves.put(text, { fromCache: false }) };
  };

  test("is asked and shown as such, until the server's comes", async () => {
    const t = setUpKept();
    expect(t.asked[0]!.request.isKept).toBe(true);
    await t.asked[0]!.reply(NOTHING);
    expect(t.now()).toMatchObject({ kind: "ready", isKeptSave: true });
    await t.looked(ROLLS);
    expect(t.asked.at(-1)!.request.isKept).toBe(false);
    expect(t.now()).toMatchObject({ isKeptSave: false });
    expect(t.ids()).toEqual(["research.observations"]);
  });

  test("that turns out to be the server's is looked at again", async () => {
    const t = setUpKept();
    await t.asked[0]!.reply(NOTHING);
    t.turnLive();
    expect(t.asked).toHaveLength(2);
    expect(t.asked[1]!.request.isKept).toBe(false);
    await t.asked[1]!.reply(ROLLS);
    expect(t.now()).toMatchObject({ isKeptSave: false, isUpdating: false });
    expect(t.ids()).toEqual(["research.observations"]);
  });

  test("also when that is told while the look is under way", async () => {
    const t = setUpKept();
    t.turnLive();
    await t.asked[0]!.reply(NOTHING);
    expect(t.asked).toHaveLength(2);
    expect(t.asked[1]!.request.isKept).toBe(false);
  });

  test("the server's own is looked at once", async () => {
    const t = setUp();
    t.alerts.start();
    t.save();
    await t.asked[0]!.reply(ROLLS);
    expect(t.asked).toHaveLength(1);
  });
});

describe("after a Run sent input", () => {
  test("its alert waits for a Save written after that, and the others stay", async () => {
    const t = setUp();
    const all: ResearchLook = {
      ...POINTS,
      observations: { rolls: 3, reachable: [26] },
      layout: { gain: 0.05, order: ["lenses", "shapes"] },
    };
    t.alerts.start();
    await t.looked(all);
    expect(t.ids()).toEqual([
      "research.points",
      "research.layout",
      "research.observations",
    ]);
    jest.setSystemTime(Date.now() + MINUTE);
    t.sent.buy = Date.now();
    t.alerts.runEnded({ scriptId: RESEARCH_SCRIPT });
    expect(t.ids()).toEqual(["research.layout", "research.observations"]);
    // The look goes by the old Save, and says that points are left.
    await t.asked.at(-1)!.reply(all);
    expect(t.ids()).toEqual(["research.layout", "research.observations"]);
    // One too soon after the click may be from before it.
    jest.setSystemTime(t.sent.buy + 5000);
    t.save();
    await t.asked.at(-1)!.reply(all);
    expect(t.ids()).not.toContain("research.points");
    await t.looked(all);
    expect(t.ids()).toContain("research.points");
  });

  test("the same game data built again shows nothing new", async () => {
    const t = setUp();
    t.alerts.start();
    await t.looked(POINTS);
    t.sent.buy = Date.now() + 1000;
    jest.setSystemTime(Date.now() + 10 * MINUTE);
    t.saves.put(
      JSON.stringify({
        data: { n: 1 },
        companion: [],
        lastUpdated: Date.now(),
      }),
      { fromCache: false }
    );
    await t.asked.at(-1)!.reply(POINTS);
    expect(t.ids()).toEqual([]);
  });
});

describe("the layout alert", () => {
  test("names the jobs in their order, and the present gain", async () => {
    const t = setUp();
    t.alerts.start();
    for (const [parts, title] of [
      [["lenses"], "Lenses need a move"],
      [["shapes"], "Grid shapes need a move"],
      [["lenses", "shapes"], "Lenses and Grid shapes need a move"],
      [["shapes", "lenses"], "Lenses and Grid shapes need a move"],
      [["lenses", "shapes", "lenses"], "Lenses and Grid shapes need a move"],
    ] as const) {
      await t.looked(layout(0.058, parts));
      expect(t.now()).toMatchObject({
        alerts: [
          {
            id: "research.layout",
            title,
            text: expect.stringContaining(
              "earns 5.8% more Research EXP over the next 7 days (an estimate)"
            ),
            runs: parts.map((part) => ({
              scriptId: RESEARCH_SCRIPT,
              args: [part],
            })),
          },
        ],
      });
    }
  });

  test("comes at 2 %, stands until under 1 %, and says the present gain", async () => {
    const t = setUp();
    t.alerts.start();
    const shown: string[] = [];
    for (const gain of [0.019, 0.0201, 0.018, 0.0101, 0.0099, 0.019, 0.02]) {
      await t.looked(layout(gain));
      shown.push(/earns ([\d.]+)%/.exec(t.text() ?? "")?.[1] ?? "-");
    }
    expect(shown).toEqual(["-", "2.0", "1.8", "1.0", "-", "-", "2.0"]);
  });

  // The gains by day of the known account after it was placed once, planned with
  // the multiplier every plan goes by (modelled, half a day apart from day 0.5).
  test("over 14 days of the known account it is raised once and stands", async () => {
    const t = setUp();
    t.alerts.start();
    const gains = [
      0.16, 0.15, 1.25, 0.95, 1.48, 2.06, 1.85, 1.62, 1.8, 2.02, 2.27, 2.54,
      2.43, 2.28, 2.13, 2.41, 2.29, 2.57, 2.46, 2.77, 2.67, 2.97, 2.89, 2.8,
      2.71, 2.6, 2.48, 2.79,
    ];
    const isUp: boolean[] = [];
    for (const gain of gains) {
      await t.looked(layout(gain / 100));
      isUp.push(t.ids()!.includes("research.layout"));
    }
    // Day 3.
    expect(isUp.indexOf(true)).toBe(5);
    expect(isUp.lastIndexOf(false)).toBe(4);
  });

  test("from nothing earned at all it is raised without a number", async () => {
    const t = setUp();
    t.alerts.start();
    await t.looked(layout(null));
    expect(t.text()).toContain("the present one none");
  });

  test("is not kept over an app start, nor for another character", async () => {
    const t = setUp();
    t.alerts.start();
    await t.looked(layout(0.03));
    await t.looked({ ...layout(0.015), character: 3 });
    expect(t.ids()).toEqual([]);

    const after = setUp();
    after.alerts.start();
    await after.looked(layout(0.015));
    expect(after.ids()).toEqual([]);
    await after.looked(layout(0.02));
    expect(after.ids()).toEqual(["research.layout"]);
  });

  test("with a Lens no Script can move there is a note, and no Run for it", async () => {
    const t = setUp();
    t.alerts.start();
    await t.looked({
      ...NOTHING,
      outOfReach: [{ kind: "kaleidoscope", x: 318, y: 250 }],
    });
    expect(t.now()).toMatchObject({
      alerts: [],
      notes: [{ id: "research.lens-outside" }],
    });
  });

  test("still stands when its Run changed too little, once a Save shows it", async () => {
    const t = setUp();
    t.alerts.start();
    await t.looked(layout(0.03));
    t.sent.layout = Date.now() + 1000;
    t.alerts.runEnded({ scriptId: RESEARCH_SCRIPT });
    await t.asked.at(-1)!.reply(layout(0.001));
    expect(t.ids()).toEqual([]);
    await t.looked(layout(0.015));
    expect(t.ids()).toEqual(["research.layout"]);
  });
});

describe("with the real planner", () => {
  const WHEREABOUTS = {
    currentMap: 300,
    killsLeft: [],
    killsLeftOfAll: [],
    petParkOpen: false,
    owlPerchOpen: false,
    oasisOpen: false,
    equinoxOpen: false,
    holeOpen: false,
    riftOpen: false,
    carriesTeleportBane: false,
    isInForm: false,
  };

  /** The known Research grid with a few Observations and Lenses: a plan is
   *  quick, and one Run of each job is not enough. */
  const game = (seed?: number) => {
    let account = ofFewLenses(seed);
    let shapes: GridShape[] = RESEARCH.shapes.slice(0, 4);
    const lenses = () => {
      const { layout: planned } = planLensJob({
        account,
        lenses: account.lenses.map((lens) => ({ x: 0, y: 0, ...lens })),
        multiplier: 100,
        layout: null,
      });
      account = { ...account, lenses: planned };
    };
    const place = () => {
      const job = planShapeJob({
        job: "shapes",
        account,
        shapes,
        offeredAgain: [],
        multiplier: 100,
        known: MULTIPLIER,
        mayMeasure: false,
        layout: null,
      });
      const last = job.moves.at(-1);
      if (last !== undefined) {
        const { owners } = last.states[job.planned[0] ?? 0]!;
        shapes = shapes.map((shape, i) => ({ ...shape, ...job.places[i]! }));
        account = {
          ...account,
          squares: account.squares.map((square, i) => ({
            ...square,
            shape: owners[i] ?? null,
          })),
        };
      }
    };
    return {
      look: () =>
        lookAt(
          {
            saved: { account, character: 2, clock: null },
            shapesOwned: shapes.length,
            shapePlaces: shapes,
            rollsLeft: 0,
            secondsToReset: null,
            reach: new Map(),
            receivedAt: Date.now(),
          },
          WHEREABOUTS,
          { hidden: null, trip: null },
          Date.now()
        ),
      pass: (hours: number) => {
        const { observations, exp, level } = playForward(
          account,
          MULTIPLIER,
          hours
        ).value.account;
        account = { ...account, observations, exp, level };
      },
      play: (job: unknown) => {
        if (job === "lenses") {
          lenses();
        } else if (job === "shapes") {
          place();
        } else {
          throw new Error(`no layout job: ${String(job)}`);
        }
      },
    };
  };

  test("the next Save after the alert's Runs, each once in order, clears it", async () => {
    const t = setUp();
    const g = game();
    t.alerts.start();
    await t.looked(g.look());
    const state = t.now();
    if (state.kind !== "ready") {
      throw new Error("no answer");
    }
    const jobs = state.alerts.flatMap(({ id, runs }) =>
      id === "research.layout" ? runs.map(({ args: [job] }) => job) : []
    );
    expect(jobs.length).toBeGreaterThan(1);
    t.sent.layout = Date.now();
    for (const job of jobs) {
      g.play(job);
    }
    const after = g.look();
    // Nothing of what it measured is left: not only less than the alert needs.
    expect(after.layout).toBeNull();
    await t.looked(after);
    expect(t.ids()).not.toContain("research.layout");
  });

  test("over the days after its Runs it comes back once, and stands", async () => {
    const t = setUp();
    const g = game(29);
    t.alerts.start();
    await t.looked(g.look());
    const state = t.now();
    const runs =
      state.kind === "ready"
        ? state.alerts.find(({ id }) => id === "research.layout")!.runs
        : [];
    expect(runs.length).toBeGreaterThan(0);
    for (const { args } of runs) {
      g.play(args[0]);
    }
    const isUp: boolean[] = [];
    for (let day = 0; day < 5; day++) {
      await t.looked(g.look());
      isUp.push(t.ids()!.includes("research.layout"));
      g.pass(24);
    }
    // Day 1 gains 1.7 %, the days from 2 on 2.1 % and more.
    expect(isUp).toEqual([false, false, true, true, true]);
  });
});
