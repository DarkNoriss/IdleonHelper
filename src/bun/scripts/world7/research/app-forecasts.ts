import { join } from "node:path";
import { Utils } from "electrobun/bun";
import { createFirstForecasts, type FirstForecasts } from "./first-forecasts";
import { KEPT_CYCLE_SESSIONS } from "./past-cycles";

let forecasts: FirstForecasts | null = null;

/** The app's kept forecasts, in `<userData>/research/forecasts`. */
export const researchForecasts = (): FirstForecasts =>
  (forecasts ??= createFirstForecasts({
    dir: join(Utils.paths.userData, "research", "forecasts"),
    keep: KEPT_CYCLE_SESSIONS,
  }));
