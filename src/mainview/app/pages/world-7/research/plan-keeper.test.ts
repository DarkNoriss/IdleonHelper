// The Research page's plan (#660): made once for what the planners read, and
// anew when any of that changes.
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import type { PlanAnswer } from "@/shared/research/plan";
import { KNOWN, RESEARCH } from "@/shared/research/testing/known-account";
import { createPlanKeeper, type PlanAsk, planStateFor } from "./plan-keeper";

const ANSWER = {} as PlanAnswer;
/** As a newer Save gives it: equal, and never the same object. */
const ask = (change: Partial<PlanAsk> = {}): PlanAsk =>
  structuredClone({
    account: KNOWN,
    shapes: RESEARCH.shapes,
    hiddenPoints: null,
    ...change,
  });

/** A keeper whose planner answers when the test says so. */
const fake = () => {
  const asked: {
    signal: AbortSignal;
    answer: (answer: PlanAnswer) => void;
    fail: (error: Error) => void;
  }[] = [];
  const keeper = createPlanKeeper(
    (_, signal) =>
      new Promise((answer, fail) => {
        asked.push({ signal, answer, fail });
        signal.addEventListener("abort", () => fail(signal.reason));
      })
  );
  return {
    keeper,
    asked,
    /** What the page shows for a Save. */
    shown: (of: PlanAsk) => planStateFor(keeper.last(), of).kind,
    land: async (answer = ANSWER) => {
      asked.at(-1)!.answer(answer);
      await Bun.sleep(0);
    },
    fail: async () => {
      asked.at(-1)!.fail(new Error("broken"));
      await Bun.sleep(0);
    },
  };
};

describe("a newer Save with the same input", () => {
  it("shows the plan that is there, and none is made", async () => {
    const t = fake();
    t.keeper.want(ask());
    expect(t.shown(ask())).toBe("planning");
    await t.land();
    t.keeper.want(ask());
    expect(t.asked).toHaveLength(1);
    expect(t.shown(ask())).toBe("ready");
  });

  it("lets the plan on its way go on", async () => {
    const t = fake();
    t.keeper.want(ask());
    t.keeper.want(ask());
    expect(t.asked).toHaveLength(1);
    expect(t.asked[0]!.signal.aborted).toBe(false);
    await t.land();
    expect(t.shown(ask())).toBe("ready");
  });

  it("is another try when the plan failed, and only then", async () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    const t = fake();
    const [first, next] = [ask(), ask()];
    t.keeper.want(first);
    await t.fail();
    expect(t.shown(first)).toBe("failed");
    t.keeper.want(first);
    expect(t.asked).toHaveLength(1);
    expect(t.shown(next)).toBe("planning");
    t.keeper.want(next);
    expect(t.asked).toHaveLength(2);
    await t.land();
    expect(t.shown(next)).toBe("ready");
    log.mockRestore();
  });
});

describe("another input", () => {
  const observations = KNOWN.observations.with(3, {
    ...KNOWN.observations[3]!,
    insightExp: 1,
  });
  it.each([
    ["EXP", { account: { ...KNOWN, exp: KNOWN.exp + 1 } }],
    ["Insight", { account: { ...KNOWN, observations } }],
    ["Research Points on screen", { hiddenPoints: 3 }],
    ["places of the Grid shapes", { shapes: RESEARCH.shapes.slice(1) }],
  ])("(%s) ends the plan of the one before", async (_, change) => {
    const t = fake();
    t.keeper.want(ask());
    await t.land();
    t.keeper.want(ask(change));
    expect(t.shown(ask(change))).toBe("planning");
    t.keeper.want(ask());
    expect(t.asked[1]!.signal.aborted).toBe(true);
    await Bun.sleep(0);
    // That of the first is still the last one made.
    expect(t.asked).toHaveLength(2);
    expect(t.shown(ask())).toBe("ready");
  });
});

describe("leaving the page", () => {
  let log: { mockRestore: () => void } | null = null;
  afterEach(() => log?.mockRestore());

  it("ends a plan on its way, says nothing of it, and keeps the last", async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    const t = fake();
    t.keeper.want(ask());
    t.keeper.want(null);
    expect(t.asked[0]!.signal.aborted).toBe(true);
    await Bun.sleep(0);
    expect(console.error).not.toHaveBeenCalled();
    t.keeper.want(ask());
    await t.land();
    t.keeper.want(null);
    expect(t.shown(ask())).toBe("ready");
  });
});
