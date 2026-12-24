// The 30-day forecast, kept off the render (ADR 0014): the plan shows first,
// and the forecast is asked for once it is there.
import { useEffect, useState } from "react";
import { outsideOf } from "@/shared/research/additive-part";
import type { OutsideMultiplier } from "@/shared/research/rules";
import {
  createForecastKeeper,
  dailyPlanOf,
  type ForecastKeeper,
  type HeldForecast,
  type SettledForecast,
  stands,
} from "./daily-forecast";
import { createForecaster } from "./forecast-off-thread";
import type { ResearchGlance } from "./glance";
import type { LensPlanState } from "./use-lens-plan";

export type ForecastState =
  | SettledForecast
  /** Nothing to forecast: there is no plan. */
  | { readonly kind: "none" }
  /** On its way, or waiting for the plan it starts from. */
  | { readonly kind: "working" };

let shared: ForecastKeeper | null = null;

/** The app's one keeper; its worker starts with the first forecast. */
const pageKeeper = (): ForecastKeeper =>
  (shared ??= createForecastKeeper(createForecaster().ask));

export const useForecast = (
  glance: ResearchGlance | null,
  /** The Research multiplier two Saves gave. */
  measured: number | null,
  /** The multiplier outside a plan, as a Run measured it. */
  known: OutsideMultiplier | null,
  plan: LensPlanState,
  /** Whether the Lenses are the player's to move (#420). */
  lensesStay: boolean
): ForecastState => {
  // The last one is shown at once on coming back to the page.
  const [held, setHeld] = useState<HeldForecast | null>(
    () => shared?.held() ?? null
  );

  useEffect(() => {
    const daily = glance && dailyPlanOf(glance, lensesStay);
    const account = glance?.saved?.account;
    if (!daily || !account || plan.kind !== "ready") {
      return;
    }
    let live = true;
    void pageKeeper()
      .work(daily, () => {
        const { outside, measured: additiveMeasured } = outsideOf(
          account,
          measured,
          known
        );
        return {
          account,
          multiplier: outside,
          additiveMeasured,
          squares: plan.answer.shapes.squares,
          lensesStay,
        };
      })
      .then((worked) => {
        if (live) {
          setHeld(worked);
        }
      });
    return () => {
      live = false;
    };
  }, [glance, measured, known, plan, lensesStay]);

  const daily = glance && dailyPlanOf(glance, lensesStay);
  if (!daily) {
    return { kind: "none" };
  }
  if (held !== null && stands(held.plan, daily)) {
    return held.settled;
  }
  return plan.kind === "none" || plan.kind === "failed"
    ? { kind: "none" }
    : { kind: "working" };
};
