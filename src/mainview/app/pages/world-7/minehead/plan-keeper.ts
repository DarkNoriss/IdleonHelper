// The Minehead page's plan, made part by part while the app runs: the buys
// first, as much of the rest rests on them, and what takes longest last.
import { type BuyPlan, type BuyPlanInput } from "@/shared/minehead/buy-plan";
import { afterBuys, type LaterBuy } from "@/shared/minehead/buys-ahead";
import type { MineheadDoublerRanking } from "@/shared/minehead/doubler-ranking";
import { type GameKit, gameKit } from "@/shared/minehead/game";
import type { HandTable } from "@/shared/minehead/hand-table";
import type { ChanceToWin } from "@/shared/minehead/play-rule";
import { baseDamageWith } from "@/shared/minehead/rules";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { MineheadPlanner } from "./plan-off-thread";

/** How many buys after those of today. */
const LATER = 8;

/** What a plan is made from. */
export type PlanAsk = {
  input: BuyPlanInput;
  /** The next Opponent's. */
  hp: number;
  /** As the game shows it with these upgrades; null while it is not measured. */
  baseDamage: number | null;
};

export type Part<Answer> =
  | { readonly kind: "ready"; readonly answer: Answer }
  | { readonly kind: "planning" }
  /** It needs the base damage. */
  | { readonly kind: "notMeasured" }
  /** No worker can work it out. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed" };

/** All of them of one game. */
export type Chances = {
  now: ChanceToWin;
  /** With the plan's buys, as are those that follow. */
  after: ChanceToWin;
  /** With one Depth Charge fewer; null when there is but one. */
  oneFewer: ChanceToWin | null;
};

export type MineheadPlan = {
  readonly ask: PlanAsk;
  readonly buys: Part<BuyPlan>;
  readonly chance: Part<Chances>;
  readonly later: Part<LaterBuy[]>;
  /** With the plan's buys, as the ranking. */
  readonly hand: Part<HandTable>;
  readonly doublers: Part<MineheadDoublerRanking>;
};

/** Whether a plan was made from this Save, or from another in which nothing
 *  but the Mine Currency differs. */
export const isPlanOf = (
  { ask }: MineheadPlan,
  now: PlanAsk
): "this" | "older" | "other" => {
  if (JSON.stringify(ask) === JSON.stringify(now)) {
    return "this";
  }
  return basis(ask) === basis(now) ? "older" : "other";
};

/** What must be the same for an older plan to stand until the new one is there. */
const basis = ({ input, ...rest }: PlanAsk): string =>
  JSON.stringify({
    ...rest,
    ...input,
    mineCurrency: 0,
    currencyPerHour: 0,
  });

export type PlanKeeper = {
  /** The one to show, whole or in part; null before the first. The same object
   *  until something in it changes. */
  readonly plan: () => MineheadPlan | null;
  /** Sees to a plan for this, unless it is there already or on its way. */
  readonly want: (ask: PlanAsk) => void;
  /** Told each time `plan` changes. */
  readonly subscribe: (listener: () => void) => () => void;
};

const NOT_MEASURED = { kind: "notMeasured" } as const;

/** Every part alike, but for those that need a base damage there is not. */
const every = (
  ask: PlanAsk,
  kind: "planning" | "unavailable" | "failed"
): MineheadPlan => {
  const part = { kind };
  const withBase = ask.baseDamage === null ? NOT_MEASURED : part;
  return {
    ask,
    buys: part,
    chance: withBase,
    later: part,
    hand: withBase,
    doublers: part,
  };
};

const isUnavailable = (error: unknown): boolean =>
  error instanceof WorkerUnavailableError;

const settle = async <Answer>(
  find: () => Promise<Answer | null>
): Promise<Part<Answer>> => {
  try {
    const found = await find();
    if (found === null) {
      throw new Error("the Save does not hold all it needs");
    }
    return { kind: "ready", answer: found };
  } catch (error) {
    if (isUnavailable(error)) {
      return { kind: "unavailable" };
    }
    console.error("Failed to plan Minehead:", error);
    return { kind: "failed" };
  }
};

/** The plan before anything of it is there. */
export const planningFor = (ask: PlanAsk): MineheadPlan =>
  every(ask, "planning");

export const createPlanKeeper = (start: () => MineheadPlanner): PlanKeeper => {
  let planner: MineheadPlanner | null = null;
  let shown: MineheadPlan | null = null;
  /** The plan being made; its answers count only while it is this one. */
  let making: MineheadPlan | null = null;
  let next: PlanAsk | null = null;
  const listeners = new Set<() => void>();

  const show = (plan: MineheadPlan): void => {
    shown = plan;
    for (const listener of listeners) {
      listener();
    }
  };

  const stop = (): void => {
    planner?.dispose();
    planner = null;
    making = null;
  };

  const make = async (ask: PlanAsk): Promise<void> => {
    let plan = planningFor(ask);
    making = plan;
    // An older plan stands until the new buys are there
    if (shown === null || isPlanOf(shown, ask) === "other" || !isReady(shown)) {
      show(plan);
    }
    /** false when another plan is made by now. */
    const put = (parts: Partial<MineheadPlan>): boolean => {
      if (making !== plan) {
        return false;
      }
      plan = { ...plan, ...parts };
      making = plan;
      show(plan);
      return true;
    };
    /** Then the Save that came meanwhile, if any. */
    const end = (): void => {
      making = null;
      const { ask: _, ...made } = plan;
      if (Object.values(made).some(({ kind }) => kind === "unavailable")) {
        // The next one asked for tries a new worker
        stop();
      }
      if (next !== null) {
        const then = next;
        next = null;
        void make(then);
      }
    };

    planner ??= start();
    const { ask: answer } = planner;
    const { input, hp, baseDamage } = ask;
    const buys = await settle(() => answer({ job: "buys", input }));
    if (buys.kind !== "ready") {
      const kind = buys.kind === "unavailable" ? "unavailable" : "failed";
      if (put(every(ask, kind))) {
        end();
      }
      return;
    }
    if (!put({ buys })) {
      return;
    }
    const after = afterBuys(input, buys.answer);
    const kit = gameKit(after.account, after.outside)!;
    const chanceOf = (of: GameKit, base: number) =>
      answer({ job: "chance", kit: of, hp: hp / base });
    const base =
      baseDamage === null
        ? null
        : {
            now: baseDamage,
            after: baseDamageWith(baseDamage, input.account, after.account)!,
          };
    const parts: (() => Promise<Partial<MineheadPlan> | null>)[] = [
      async () =>
        base && {
          chance: await settle<Chances>(async () => ({
            now: await chanceOf(
              gameKit(input.account, input.outside)!,
              base.now
            ),
            after: await chanceOf(kit, base.after),
            oneFewer:
              kit.depthCharges > 1
                ? await chanceOf(
                    { ...kit, depthCharges: kit.depthCharges - 1 },
                    base.after
                  )
                : null,
          })),
        },
      async () => ({
        later: await settle(() =>
          answer({ job: "later", input: after, buys: LATER })
        ),
      }),
      async () =>
        base && {
          hand: await settle(() =>
            answer({ job: "hand", kit, hp: hp / base.after })
          ),
        },
      async () => ({
        doublers: await settle(() => answer({ job: "doublers", input: after })),
      }),
    ];
    for (const part of parts) {
      // One after another, so that a plan that is given up asks no more
      const made = await part();
      if (made !== null && !put(made)) {
        return;
      }
    }
    end();
  };

  return {
    plan: () => shown,
    want: (ask) => {
      if (making !== null) {
        const same = isPlanOf(making, ask);
        if (same !== "other") {
          next = same === "this" ? null : ask;
          return;
        }
        stop();
      } else if (
        shown !== null &&
        isPlanOf(shown, ask) === "this" &&
        planner !== null
      ) {
        return;
      }
      next = null;
      void make(ask);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
};

const isReady = ({ buys }: MineheadPlan): boolean => buys.kind === "ready";
