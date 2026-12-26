// The Cog board plan on the Construction page (#518): its words and the board
// with its changes, one plan a Save and goal, and a worker of its own with
// nothing in its place (ADR 0014).
import { afterAll, describe, expect, it, spyOn } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AutoMeasure, CogBoardGoal } from "@/shared/construction/goal";
import * as planModule from "@/shared/construction/plan";
import { constructionCogs, layCogs } from "@/shared/construction/rules";
import {
  GEM_SHOP,
  sampleConstruction,
} from "@/shared/construction/testing/sample";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import sampleSave from "../../../../../../docs/game-data/sample-save.json";
import type { LayoutView } from "../../world-7/research/layout-switch";
import { ConstructionPage, ConstructionView } from "./construction-page";
import { readGlance } from "./glance";
import { type BoardPlan, type BoardPlanJob, planBoard } from "./plan-job";
import { createPlanKeeper } from "./plan-keeper";
import { createBoardPlanner } from "./plan-off-thread";
import type { RowKey } from "./rows";
import type { BoardPlanState } from "./use-board-plan";

const SAVE = JSON.stringify({
  ...sampleSave,
  data: { ...sampleSave.data, ...GEM_SHOP },
});
const GLANCE = readGlance(SAVE)!;
/** Far fewer than for a real plan, to keep the gate fast. */
const JOB: BoardPlanJob = { rawJson: SAVE, goal: "auto", steps: 100_000 };
const PLAN = planBoard(JOB);
const STORE = "../../../../store/ui-prefs";
const PAGE = { goal: "auto", onGoal: () => {}, now: 0 } as const;

const page = (
  plan: BoardPlanState,
  opened: RowKey | null = "board",
  viewed?: LayoutView,
  pointed?: number
): string =>
  renderToStaticMarkup(
    createElement(ConstructionView, {
      state: { kind: "ready", glance: GLANCE, rawJson: SAVE, newer: false },
      plan,
      ...PAGE,
      opened,
      viewed,
      pointed,
    })
  );
const planned = (edit: Partial<BoardPlan> = {}): BoardPlanState => ({
  kind: "ready",
  plan: { ...PLAN, ...edit },
});
/** The best plan found is not worth its drags. */
const GOOD = planned({
  drags: [],
  gain: 0,
  after: GLANCE.today,
  layout: GLANCE.today.layout,
  planned: PLAN.now,
});

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");
const tags = (html: string, attribute: string): string[] =>
  html.match(new RegExp(`<\\w+[^>]*\\b${attribute}="[^>]*>`, "g")) ?? [];
/** The views: which is chosen, and which can be. */
const views = (html: string) => {
  const all = tags(html, "data-view");
  const name = (tag: string) => /data-view="(\w+)"/.exec(tag)![1];
  return {
    shown: all.filter((tag) => tag.includes('aria-pressed="true"')).map(name),
    open: all.filter((tag) => !tag.includes("disabled=")).map(name),
  };
};
const rowHead = (html: string, row: RowKey): string => {
  const from = html.indexOf(`data-row="${row}"`);
  return text(html.slice(from, html.indexOf("</button>", from)));
};

describe("while the plan is worked out", () => {
  const html = page({ kind: "planning" });

  it("shows the board as it lies and says that it is planning", () => {
    expect(rowHead(html, "board")).toContain("planning…");
    expect(rowHead(html, "trash")).toContain("Surplus Cogs: planning…");
    expect(text(html)).toContain("with the plan: planning…");
    expect(tags(html, "data-place")).toHaveLength(96 + 24);
    expect(tags(html, "data-changed")).toHaveLength(0);
    expect(views(html)).toEqual({ shown: ["today"], open: ["today"] });
  });

  it("keeps the trash list back", () => {
    expect(text(page({ kind: "planning" }, "trash"))).toContain(
      "the list waits for the plan"
    );
  });

  it("shows the Flags and Buildings as ever", () => {
    const flags = text(page({ kind: "planning" }, "flags"));
    expect(flags).toContain("about 16 months planning…");
    expect(rowHead(html, "buildings")).toContain("3 Full Buildings");
  });
});

describe("a plan", () => {
  const html = page(planned());

  it("gives the drags and the three rates now and with it", () => {
    expect(rowHead(html, "board")).toContain(
      `${PLAN.drags.length} drags lay a better Cog board`
    );
    expect(rowHead(html, "board")).toMatch(
      /build rate x\d\.\d+ · Construction EXP x[\d.]+ · Flaggy rate x\d\.\d+ · [\d.]+% better/
    );
    expect(text(html)).toMatch(
      /build rate, per hour 1038Q \S+ with the plan, x\d/
    );
    expect(text(html)).toMatch(
      /Flaggy rate, per hour 16Q \S+ with the plan, x\d/
    );
  });

  it("says it when the rule for the characters makes the board worse", () => {
    const head = rowHead(page(planned({ gain: -0.2 })), "board");
    expect(head).toContain("the Cog board with every character in its place");
    expect(head).toContain("20% worse for the Cog board goal");
    expect(head).toContain("as the characters go where they belong");
    expect(head).not.toContain("better");
  });

  it("calls no board better that is as good as the present one", () => {
    const head = rowHead(page(planned({ gain: 0 })), "board");
    expect(head).toContain("the Cog board with every character in its place");
    expect(head).toContain("as good as now for the Cog board goal");
    expect(head).not.toContain("better");
  });

  it("counts the character that goes to a better maker", () => {
    expect(text(html)).toContain("1 character to a better maker");
  });

  it("starts on changes, and today and after can be picked", () => {
    expect(views(html)).toEqual({
      shown: ["changes"],
      open: ["today", "changes", "after"],
    });
    const changed = [...PLAN.layout.keys()].filter(
      (place) =>
        (place < 96 || place >= 228) &&
        PLAN.layout[place] !== GLANCE.today.layout[place]
    );
    expect(changed.length).toBeGreaterThan(0);
    expect(tags(html, "data-changed")).toHaveLength(changed.length);
    for (const view of ["today", "after"] as const) {
      expect(tags(page(planned(), "board", view), "data-changed")).toEqual([]);
    }
  });

  it("says of a place what comes and what goes", () => {
    const place = PLAN.layout.findIndex(
      (id, p) => p < 96 && id >= 108 && GLANCE.today.layout[p] !== id
    );
    const words = text(page(planned(), "board", "changes", place));
    expect(words).toMatch(/It comes from page \d, place \d+\. Today there is:/);
    expect(words).toMatch(/It goes to (page|row) \d/);
    expect(text(page(planned(), "board", "after", place))).not.toContain(
      "It comes from"
    );
  });

  it("gives the times to open with it beside today's", () => {
    // Auto lets the Flaggy rate fall here, as the next one is too far away.
    const plan = planBoard({ ...JOB, goal: "flags" });
    const flags = page({ kind: "ready", plan }, "flags");
    const board = layCogs(
      constructionCogs(sampleConstruction(GEM_SHOP)),
      plan.layout
    );
    const months = Math.round(
      GLANCE.locks[0]!.hours! /
        (board.rates().flaggyRate / plan.now.flaggyRate) /
        ((365 / 12) * 24)
    );
    expect(months).toBeLessThan(16);
    expect(text(flags)).toContain(`about 16 months about ${months} months`);
    expect(rowHead(flags, "flags")).toContain(
      `the next opens in about 16 months, with the plan about ${months} months`
    );
  });

  it("takes a Cog it uses off the trash list", () => {
    const [first] = GLANCE.jobs.trash.surplus;
    const listed = (used: number[]) =>
      tags(page(planned({ used }), "trash"), "data-surplus").length;
    expect(first).toBeDefined();
    expect(listed(PLAN.used)).toBe(GLANCE.jobs.trash.surplus.length);
    expect(listed([...PLAN.used, first!])).toBe(
      GLANCE.jobs.trash.surplus.length - 1
    );
  });

  it("says which characters stay for want of a Spare place", () => {
    const at = GLANCE.today.layout.findIndex((id, p) => p >= 96 && id !== -1);
    const name = GLANCE.cogs.cogs[at]!.name.replace("Player_", "");
    expect(text(page(planned({ staying: [at] })))).toContain(
      `${name} stays where it is: no Spare place is known to be free`
    );
    expect(text(html)).not.toContain("to go through");
  });
});

describe("no plan", () => {
  it("below 1% gain: the board is good as it is, and only today shows", () => {
    const html = page(GOOD);
    expect(rowHead(html, "board")).toContain("The Cog board is good as it is");
    expect(views(html)).toEqual({ shown: ["today"], open: ["today"] });
    expect(text(html)).not.toContain("with the plan");
  });

  it.each(["unavailable", "failed"] as const)("%s: says so", (kind) => {
    const html = page({ kind }, "trash");
    expect(rowHead(html, "board")).toContain("planned");
    expect(text(html)).toContain("the list needs the plan");
    expect(tags(html, "data-surplus")).toHaveLength(0);
    expect(html).not.toContain("planning…");
  });
});

describe("the Cog board goal", () => {
  it("is chosen at the board", () => {
    const goals = tags(page(planned()), "data-goal");
    expect(goals.map((tag) => /data-goal="(\w+)"/.exec(tag)![1])).toEqual([
      "auto",
      "flags",
      "build",
      "exp",
    ]);
    expect(goals.filter((tag) => tag.includes('pressed="true"'))).toHaveLength(
      1
    );
  });

  const AUTO = { constructionExp: 1, buildRate: 4 };
  const said = (
    flaggyRate: number,
    measured: AutoMeasure | null,
    goal: CogBoardGoal = "auto"
  ) => {
    const plan = { weights: { ...AUTO, flaggyRate }, measured };
    return [planned(plan), planned({ ...plan, drags: [] })].map((state) => {
      const html = renderToStaticMarkup(
        createElement(ConstructionView, {
          state: { kind: "ready", glance: GLANCE, rawJson: SAVE, newer: false },
          plan: state,
          ...PAGE,
          goal,
          opened: "board",
        })
      );
      return /data-weights="">([^<]*)</.exec(html)?.[1] ?? null;
    });
  };
  const next = (days: number): AutoMeasure => ({
    next: { slot: 115, days },
    flaggyRate: 1,
  });
  /** The same with a plan to lay and with none. */
  const both = (words: string | null) => [words, words];

  it("Auto names its weights and the days they hang on", () => {
    expect(said(0.05, next(428.3))).toEqual(
      both(
        "Flaggy rate 0.05, EXP 1, build rate 4: even on a Cog board with the Flaggy rate counted fully, the next Cog slot would be 429 days away, more than 365."
      )
    );
    expect(said(0.05, next(365.2))[0]).toContain("366 days away");
    expect(said(1, next(299.5))).toEqual(
      both(
        "Flaggy rate 1, EXP 1, build rate 4: the next Cog slot opens in 300 days, within 365."
      )
    );
    expect(said(0, null)).toEqual(
      both(
        "Flaggy rate 0, EXP 1, build rate 4: no Cog slot is left for a Flag to open."
      )
    );
    expect(said(0.05, { next: null, flaggyRate: 1 })[0]).toContain(
      "no Flag fills a Cog slot that is still to open"
    );
  });

  it("says no weights for another goal, or before the plan is there", () => {
    expect(said(4, null, "flags")).toEqual(both(null));
    expect(page({ kind: "planning" })).not.toContain("data-weights");
  });

  it("is kept over a restart", async () => {
    const kept = new Map<string, string>();
    const own = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => kept.get(key) ?? null,
          setItem: (key: string, value: string) => void kept.set(key, value),
          removeItem: (key: string) => void kept.delete(key),
        },
      },
    });
    /** The store as a newly started app has it. */
    const start = async (run: number) => {
      const path = `${STORE}?run=${run}`;
      const { useUiPrefsStore }: typeof import("@/store/ui-prefs") =
        await import(path);
      return useUiPrefsStore.getState();
    };
    try {
      const first = await start(1);
      expect(first.constructionAuto.goal).toBe("auto");
      expect(first.constructionAuto.hunt).toBe(true);
      first.setConstructionAuto({ goal: "exp" });
      const second = await start(2);
      expect(second.constructionAuto.goal).toBe("exp");
      const { switches } = second.constructionAuto;
      second.setConstructionAuto({
        switches: { ...switches, trash: false },
        hunt: false,
      });
      expect((await start(3)).constructionAuto).toEqual({
        goal: "exp",
        switches: { ...switches, trash: false },
        hunt: false,
      });
    } finally {
      if (own) {
        Object.defineProperty(globalThis, "window", own);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    }
  });
});

describe("one plan a Save and goal", () => {
  /** Planners that answer when told to. */
  const fake = () => {
    const asked: string[] = [];
    const answers: ((plan: BoardPlan) => void)[] = [];
    let stopped = 0;
    const keeper = createPlanKeeper(() => {
      let live = true;
      return {
        ask: ({ rawJson, goal }) => {
          asked.push(`${rawJson} ${goal}`);
          return new Promise((resolve) => {
            answers.push((plan) => live && resolve(plan));
          });
        },
        dispose: () => {
          live = false;
          stopped++;
        },
      };
    });
    return { asked, answers, keeper, stopped: () => stopped };
  };

  it("is made once, also when it is asked for again on its way", async () => {
    const { asked, answers, keeper } = fake();
    const first = keeper.work("a", "auto");
    const again = keeper.work("a", "auto");
    answers[0]!(PLAN);
    expect(await again).toBe(await first);
    expect(await keeper.work("a", "auto")).toBe(await first);
    expect(keeper.held()).toBe(await first);
    expect(asked).toEqual(["a auto"]);
  });

  it("is made again for another goal or Save, and kept by goal", async () => {
    const { asked, answers, keeper } = fake();
    const first = keeper.work("a", "auto");
    answers[0]!(PLAN);
    await first;
    const second = keeper.work("a", "exp");
    answers[1]!(PLAN);
    await second;
    await keeper.work("a", "auto");
    expect(asked).toEqual(["a auto", "a exp"]);
    void keeper.work("b", "auto");
    expect(asked).toEqual(["a auto", "a exp", "b auto"]);
  });

  it("stops the one nobody waits for, which then never shows", async () => {
    const { answers, keeper, stopped } = fake();
    let shown = 0;
    void keeper.work("a", "auto").then(() => shown++);
    const wanted = keeper.work("a", "build");
    expect(stopped()).toBe(1);
    answers[0]!(PLAN);
    answers[1]!(PLAN);
    expect((await wanted).goal).toBe("build");
    expect(keeper.held()?.goal).toBe("build");
    expect(shown).toBe(0);
  });

  it("tries again after no worker could be had, but not after a failure", async () => {
    let asked = 0;
    const refusing = (error: Error) => {
      asked = 0;
      return createPlanKeeper(() => ({
        ask: () => {
          asked++;
          return Promise.reject(error);
        },
        dispose: () => {},
      }));
    };
    const none = refusing(new WorkerUnavailableError("none"));
    expect((await none.work("a", "auto")).settled).toEqual({
      kind: "unavailable",
    });
    await none.work("a", "auto");
    expect(asked).toBe(2);

    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      const failing = refusing(new Error("broken"));
      expect((await failing.work("a", "auto")).settled).toEqual({
        kind: "failed",
      });
      await failing.work("a", "auto");
      expect(asked).toBe(1);
    } finally {
      log.mockRestore();
    }
  });
});

describe("the plan's own thread", () => {
  const planner = createBoardPlanner();
  afterAll(() => planner.dispose());

  it("gives the same plan as in place, and plans nothing here or in a render", async () => {
    const spy = spyOn(planModule, "planCogs");
    try {
      const answer = planner.ask(JOB);
      renderToStaticMarkup(
        createElement(ConstructionPage, { rawJson: SAVE, ...PAGE })
      );
      page({ kind: "planning" });
      page(planned());
      expect(await answer).toEqual(PLAN);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses where no worker can start, and plans nothing here", async () => {
    const { Worker } = globalThis;
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const spy = spyOn(planModule, "planCogs");
    globalThis.Worker = class {
      constructor() {
        throw new Error("no workers here");
      }
    } as unknown as typeof Worker;
    try {
      await expect(createBoardPlanner().ask(JOB)).rejects.toBeInstanceOf(
        WorkerUnavailableError
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.Worker = Worker;
      spy.mockRestore();
      warn.mockRestore();
    }
  });
});
