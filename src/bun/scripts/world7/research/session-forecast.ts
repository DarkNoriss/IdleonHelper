// The first 30-day forecast of a Research session (#421), worked out from
// Research Auto's first plan while the Run goes on.

import { errorMessage } from "../../../../shared/error-message";
import type {
  ForecastInput,
  ResearchForecast,
} from "../../../../shared/research/forecast";
import type {
  PlanAnswer,
  PlanJobInput,
} from "../../../../shared/research/plan";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import type { FirstForecasts } from "./first-forecasts";

export const firstForecastOf = ({
  sessionId,
  store,
  ask,
  onKept,
  log,
}: {
  sessionId: string;
  store: FirstForecasts;
  ask: (input: ForecastInput) => Promise<ResearchForecast>;
  onKept: (forecast: ResearchForecast) => void;
  log: (level: "warn", msg: string) => void;
}) => {
  let coming: Promise<void> | null = null;

  const work = async (
    { account, multiplier, additiveMeasured, leftToPlayer }: PlanJobInput,
    { shapes }: PlanAnswer,
    savedAt: number | null
  ): Promise<void> => {
    try {
      if (store.read(sessionId) !== null) {
        return;
      }
      const forecast = await ask({
        account,
        multiplier,
        additiveMeasured,
        squares: shapes.squares,
        lensesStay: leftToPlayer?.lenses ?? false,
      });
      store.keep(sessionId, { ...forecast, savedAt });
      onKept(forecast);
    } catch (error) {
      // Only what #422 compares with is lost: the next plan tries again.
      if (!(error instanceof OperationCancelledError)) {
        log("warn", `no 30-day forecast was kept: ${errorMessage(error)}`);
      }
    }
  };

  return {
    /** Told each plan; a session's first one is forecast. */
    onPlan: (
      input: PlanJobInput,
      answer: PlanAnswer,
      savedAt: number | null
    ): void => {
      coming ??= work(input, answer, savedAt);
    },
    /** Resolves once nothing is on its way; it never rejects. */
    settled: async (): Promise<void> => {
      await coming;
    },
  };
};
