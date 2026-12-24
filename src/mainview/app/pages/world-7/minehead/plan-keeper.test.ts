// The Minehead page's plan (#565): its parts one by one, the buys first, one
// plan at a time, and never an old one as if it were new.
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import type { BuyPlan } from "@/shared/minehead/buy-plan";
import type { MineheadRequest } from "@/shared/minehead/planning";
import { UPGRADE } from "@/shared/minehead/tables";
import { SAMPLE } from "@/shared/minehead/testing/sample-account";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import {
  createPlanKeeper,
  isPlanOf,
  type MineheadPlan,
  type PlanAsk,
} from "./plan-keeper";

const ASK: PlanAsk = { input: SAMPLE, hp: 2_822_824, baseDamage: null };
/** The next Save: more Mine Currency and nothing else. */
const richer: PlanAsk = {
  ...ASK,
  input: { ...SAMPLE, mineCurrency: SAMPLE.mineCurrency! + 500 },
};
const bought: PlanAsk = {
  ...ASK,
  input: {
    ...SAMPLE,
    account: {
      ...SAMPLE.account,
      upgradeLevels: SAMPLE.account.upgradeLevels.with(UPGRADE.numbas, 7),
    },
  },
};
const PLAN: BuyPlan = {
  buys: [
    {
      upgrade: UPGRADE.gridExpansion,
      level: 6,
      cost: 83_000,
      why: { kind: "strength", gain: 0.5 },
    },
  ],
  savingFor: null,
  strength: { before: 287, after: 430 },
  left: 6_000_000,
};

type Asked = {
  request: MineheadRequest;
  answer: (value: unknown) => void;
  fail: (error: Error) => void;
};

/** A keeper whose planner answers when the test says so. */
const fake = () => {
  const asked: Asked[] = [];
  let stopped = 0;
  const keeper = createPlanKeeper(() => ({
    ask: (request) =>
      new Promise((answer, fail) => {
        asked.push({ request, answer: answer as never, fail });
      }),
    dispose: () => void stopped++,
  }));
  /** Answers the request that waits, and lets the keeper take it. */
  const answer = async (value: unknown) => {
    asked.at(-1)!.answer(value);
    await Bun.sleep(0);
  };
  const fail = async (error: Error) => {
    asked.at(-1)!.fail(error);
    await Bun.sleep(0);
  };
  return {
    keeper,
    answer,
    fail,
    jobs: () => asked.map(({ request }) => request.job),
    last: () => asked.at(-1)!.request,
    stopped: () => stopped,
  };
};
const kinds = ({ buys, later, chance, hand, doublers }: MineheadPlan) => [
  buys.kind,
  later.kind,
  chance.kind,
  hand.kind,
  doublers.kind,
];
const without = (kind: string) => [
  kind,
  kind,
  "notMeasured",
  "notMeasured",
  kind,
];
const DOUBLERS = { places: [], currencyRanked: false };

describe("a plan", () => {
  it("comes part by part, the buys first and the Doublers last", async () => {
    const { keeper, answer, jobs, last } = fake();
    let told = 0;
    keeper.subscribe(() => told++);
    keeper.want(ASK);
    expect(kinds(keeper.plan()!)).toEqual([
      "planning",
      "planning",
      "notMeasured",
      "notMeasured",
      "planning",
    ]);
    await answer(PLAN);
    expect(keeper.plan()!.buys).toEqual({ kind: "ready", answer: PLAN });
    expect(keeper.plan()!.later.kind).toBe("planning");
    // From the account that the list leads to
    expect(last()).toMatchObject({
      job: "later",
      buys: 8,
      input: { mineCurrency: 6_000_000 },
    });
    await answer([]);
    await answer(DOUBLERS);
    expect(jobs()).toEqual(["buys", "later", "doublers"]);
    expect(kinds(keeper.plan()!)).toEqual([
      "ready",
      "ready",
      "notMeasured",
      "notMeasured",
      "ready",
    ]);
    expect(told).toBe(4);
  });

  it("has the chance and the table once base damage is measured", async () => {
    const { keeper, answer, jobs } = fake();
    keeper.want({ ...ASK, baseDamage: 5870 });
    await answer(PLAN);
    const chance = { chance: 0.03 };
    // As it is, with the list bought, and with one Depth Charge fewer
    await answer(chance);
    await answer({ chance: 0.9 });
    await answer({ chance: 0.99 });
    expect(keeper.plan()!.chance).toEqual({
      kind: "ready",
      answer: {
        now: chance,
        after: { chance: 0.9 },
        oneFewer: { chance: 0.99 },
      },
    } as never);
    await answer([]);
    await answer({ rows: [] });
    await answer(DOUBLERS);
    expect(jobs()).toEqual([
      "buys",
      "chance",
      "chance",
      "chance",
      "later",
      "hand",
      "doublers",
    ]);
    expect(kinds(keeper.plan()!)).toEqual(Array(5).fill("ready"));
  });

  it("is not made twice for the same Save", async () => {
    const { keeper, answer, jobs } = fake();
    keeper.want(ASK);
    keeper.want({ ...ASK });
    await answer(PLAN);
    await answer([]);
    await answer(DOUBLERS);
    keeper.want({ ...ASK });
    expect(jobs()).toHaveLength(3);
  });
});

describe("a new Save", () => {
  it("with only more Mine Currency lets the plan finish and then plans again", async () => {
    const { keeper, answer, jobs, stopped } = fake();
    keeper.want(ASK);
    await answer(PLAN);
    keeper.want(richer);
    expect(stopped()).toBe(0);
    await answer([]);
    await answer(DOUBLERS);
    // The new one is on its way: the old one stands, and is known as old
    expect(jobs().at(-1)).toBe("buys");
    expect(keeper.plan()!.buys.kind).toBe("ready");
    expect(isPlanOf(keeper.plan()!, ASK)).toBe("this");
    expect(isPlanOf(keeper.plan()!, richer)).toBe("older");
    await answer({ ...PLAN, left: 6_000_500 });
    expect(isPlanOf(keeper.plan()!, richer)).toBe("this");
    expect(keeper.plan()!.later.kind).toBe("planning");
  });

  it("with an upgrade bought drops the plan and stops the one being made", async () => {
    const { keeper, answer, stopped } = fake();
    keeper.want(ASK);
    await answer(PLAN);
    expect(isPlanOf(keeper.plan()!, bought)).toBe("other");
    keeper.want(bought);
    expect(stopped()).toBe(1);
    expect(keeper.plan()!.buys.kind).toBe("planning");
    expect(isPlanOf(keeper.plan()!, bought)).toBe("this");
  });

  it("never gets the late answer of a plan that was stopped", async () => {
    const pending: ((value: unknown) => void)[] = [];
    const keeper = createPlanKeeper(() => ({
      ask: () => new Promise((answer) => pending.push(answer as never)),
      dispose: () => {},
    }));
    keeper.want(ASK);
    keeper.want(bought);
    pending[0]!(PLAN);
    await Bun.sleep(0);
    expect(keeper.plan()!.buys.kind).toBe("planning");
  });
});

describe("a plan that cannot be had", () => {
  let log: { mockRestore: () => void } | null = null;
  afterEach(() => log?.mockRestore());

  it("is unavailable without a worker, and tried again when asked again", async () => {
    const { keeper, fail, jobs } = fake();
    keeper.want(ASK);
    await fail(new WorkerUnavailableError("none"));
    expect(kinds(keeper.plan()!)).toEqual(without("unavailable"));
    keeper.want(ASK);
    expect(jobs()).toEqual(["buys", "buys"]);
  });

  it("tries a new worker for the next Save when one died after the buys", async () => {
    const { keeper, answer, fail, jobs, stopped } = fake();
    keeper.want(ASK);
    await answer(PLAN);
    await fail(new WorkerUnavailableError("died"));
    await fail(new WorkerUnavailableError("died"));
    expect(keeper.plan()!.buys.kind).toBe("ready");
    expect(keeper.plan()!.doublers.kind).toBe("unavailable");
    expect(stopped()).toBe(1);
    keeper.want(richer);
    expect(jobs().at(-1)).toBe("buys");
  });

  it("fails in one part only, when the buys are there", async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    const { keeper, answer, fail } = fake();
    keeper.want(ASK);
    await answer(PLAN);
    await fail(new Error("broken"));
    await answer(DOUBLERS);
    expect(kinds(keeper.plan()!)).toEqual([
      "ready",
      "failed",
      "notMeasured",
      "notMeasured",
      "ready",
    ]);
  });

  it("has nothing to go on when the buys failed", async () => {
    log = spyOn(console, "error").mockImplementation(() => {});
    const { keeper, answer, jobs } = fake();
    keeper.want(ASK);
    await answer(null);
    expect(kinds(keeper.plan()!)).toEqual(without("failed"));
    keeper.want(ASK);
    expect(jobs()).toEqual(["buys"]);
    keeper.want(richer);
    expect(jobs()).toEqual(["buys", "buys"]);
  });
});
