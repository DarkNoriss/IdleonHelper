import type { ResearchJob } from "./due";

/** What the button of each Research job says: on its page, and in an alert that
 *  names the job. */
export const JOB_LABELS: Readonly<Record<ResearchJob, string>> = {
  observations: "use all rolls: a roll cannot be taken back",
  buy: "buy the Grid squares: a point cannot be taken back",
  lenses: "place the Lenses once",
  shapes: "place the Grid shapes once",
};
