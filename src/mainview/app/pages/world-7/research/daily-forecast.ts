// One forecast per daily plan (#421), kept while the app runs. The page plans
// anew for every Save, every few minutes; a daily plan is only due after 24
// hours, or when the Save shows something new to plan with (#372).
import type {
  ForecastInput,
  ResearchForecast,
} from "@/shared/research/forecast";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { ResearchGlance } from "./glance";

/** What makes a daily plan another one. Where the Lenses and Grid shapes lie
 *  is not in it: carrying the plan out does not make a new one. */
export type DailyPlan = {
  /** When the Save it started from was written, by the game's clock, ms. */
  savedAt: number | null;
  /** All the rest, as one text. */
  owned: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const dailyPlanOf = (
  { saved, savedAt, shapePlaces }: ResearchGlance,
  /** The Research multiplier was measured, which every gain rests on. */
  measured: boolean
): DailyPlan | null => {
  if (saved === null) {
    return null;
  }
  const { character, account } = saved;
  const { level, squares, lenses, observations } = account;
  return {
    savedAt,
    owned: JSON.stringify([
      character,
      level,
      measured,
      squares.map((square) => square.level),
      lenses.map(({ kind }) => kind).sort(),
      observations.map(({ found }) => found),
      shapePlaces.length,
    ]),
  };
};

/** Whether the daily plan made at `made` still stands at `now`. An older Save
 *  than its own is another account's, or an old copy. */
export const stands = (made: DailyPlan, now: DailyPlan): boolean => {
  const age = (now.savedAt ?? 0) - (made.savedAt ?? 0);
  return made.owned === now.owned && age >= 0 && age < DAY_MS;
};

export type ReadyForecast = {
  readonly kind: "ready";
  readonly forecast: ResearchForecast;
  /** When the Save it starts from was written, by the game's clock, ms. */
  readonly savedAt: number | null;
};

export type SettledForecast =
  | ReadyForecast
  /** No worker can work it out. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "failed" };

/** A forecast with the daily plan it was worked out for. */
export type HeldForecast = {
  readonly plan: DailyPlan;
  readonly settled: SettledForecast;
};

export type ForecastKeeper = {
  /** The last one worked out. */
  readonly held: () => HeldForecast | null;
  /** That of the daily plan that stands, worked out from `input` unless it is
   *  already, or is on its way. */
  readonly work: (
    plan: DailyPlan,
    input: () => ForecastInput
  ) => Promise<HeldForecast>;
};

export const createForecastKeeper = (
  ask: (input: ForecastInput) => Promise<ResearchForecast>
): ForecastKeeper => {
  let held: HeldForecast | null = null;
  let last: { plan: DailyPlan; coming: Promise<HeldForecast> } | null = null;

  const settle = async (
    plan: DailyPlan,
    input: ForecastInput
  ): Promise<SettledForecast> => {
    try {
      const forecast = await ask(input);
      return { kind: "ready", forecast, savedAt: plan.savedAt };
    } catch (error) {
      if (error instanceof WorkerUnavailableError) {
        return { kind: "unavailable" };
      }
      console.error("Failed to forecast Research:", error);
      return { kind: "failed" };
    }
  };

  return {
    held: () => held,
    work: (plan, input) => {
      if (last === null || !stands(last.plan, plan)) {
        const coming = settle(plan, input()).then((settled) => {
          held = { plan, settled };
          return held;
        });
        last = { plan, coming };
      }
      return last.coming;
    },
  };
};
